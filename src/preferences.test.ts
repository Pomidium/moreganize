import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { modelHost, saveSettings, settings } from "./preferences.ts";
import { createRequest, keyCheck, tried } from "./providerAccess.ts";
import { ProviderError, modelFor, PRESETS, type Settings } from "./providers.ts";
import { keySig } from "./setup.ts";

function installFakeStorage() {
  const map = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true });
  return map;
}

let storage: Map<string, string>;
beforeEach(() => {
  storage = installFakeStorage();
});

test("settings defaults use PRESETS.radius, recover from corrupt JSON, and migrate retired googleBot", () => {
  const initial = settings();
  assert.equal(initial.provider, "radius");
  assert.equal(initial.baseUrl, PRESETS.radius.baseUrl);
  assert.equal(initial.model, PRESETS.radius.model);
  assert.equal(modelHost(), new URL(PRESETS.radius.baseUrl).host);

  storage.set("mg.settings", "{not valid json");
  assert.equal(settings().baseUrl, PRESETS.radius.baseUrl);

  storage.set(
    "mg.settings",
    JSON.stringify({ googleBot: true, googleWay: "reader", googleReader: "mg1.old" }),
  );
  const migrated = settings();
  assert.equal(migrated.googleWay, "composio");
  assert.equal(migrated.googleReader, undefined);
  assert.equal("googleBot" in migrated, false);
});

test("saveSettings round-trips through mg.settings and modelHost handles invalid URLs", () => {
  const custom: Settings = {
    provider: "openai",
    baseUrl: "https://api.example.test/v1",
    key: "sk-test",
    model: "gpt-test",
    googleClientId: "",
  };
  saveSettings(custom);
  assert.deepEqual(settings(), custom);
  assert.equal(modelHost(), "api.example.test");

  saveSettings({ ...custom, baseUrl: "not-a-url" });
  assert.equal(modelHost(), "");
});

test("tried persists strong and fast key proofs under existing keys and ignores transient errors", async () => {
  const base: Settings = {
    provider: "radius",
    baseUrl: PRESETS.radius.baseUrl,
    key: "k-secret",
    model: "strong-model",
    fastModel: "fast-model",
    googleClientId: "",
  };

  assert.equal(keyCheck("strong"), null);
  assert.equal(keyCheck("fast"), null);

  await tried(base, Promise.resolve("ok"), "strong");
  assert.deepEqual(keyCheck("strong"), {
    sig: keySig(modelFor(base, "strong")),
    ok: true,
    note: "",
  });
  assert.equal(storage.has("mg.key.check"), true);
  assert.equal(storage.has("mg.fast.check"), false);

  await tried(base, Promise.resolve("ok-fast"), "fast");
  assert.deepEqual(keyCheck("fast"), {
    sig: keySig(modelFor(base, "fast")),
    ok: true,
    note: "",
  });
  assert.equal(storage.has("mg.fast.check"), true);

  // Without fastModel, a fast request records against strong tier.
  const singleModel = { ...base, fastModel: "" };
  await assert.rejects(
    tried(
      singleModel,
      Promise.reject(new ProviderError('response', '{"error":{"message":"Bad  key\\nhere"}}', 401)),
      "fast",
    ),
    /401/,
  );
  assert.deepEqual(keyCheck("strong"), {
    sig: keySig(modelFor(singleModel, "strong")),
    ok: false,
    note: "It answered 401: Bad key here",
  });

  // 429, 408, 500, and network errors must not overwrite the saved check.
  for (const failure of [
    new ProviderError('response', 'rate limited', 429),
    new ProviderError('response', 'timeout', 408),
    new ProviderError('response', 'server error', 500),
    new TypeError('Failed to fetch'),
    new Error('The AI provider answered 401: this is not a genuine refusal'),
  ]) {
    await assert.rejects(tried(base, Promise.reject(failure), "fast"));
  }
  assert.equal(keyCheck("fast")?.ok, true);
});

test("createRequest reserves AI POST calls, hardens init, and aborts if provider changes mid-reservation", async () => {
  let current: Settings = {
    provider: "radius",
    baseUrl: PRESETS.radius.baseUrl,
    key: "k1",
    model: PRESETS.radius.model,
    googleClientId: "",
    googleWay: "script",
    googleScript: "https://script.google.com/macros/s/abc/exec",
  };
  let reserved = 0;
  let captured: { host: string; url: string; init?: RequestInit; target: string } | undefined;

  const req = createRequest({
    getSettings: () => current,
    reserve: async () => {
      reserved++;
    },
    send: async (host, url, init, target = "") => {
      captured = { host, url, init, target };
      return new Response("ok");
    },
  });

  await req("https://radius.pi.dev/v1/messages", { method: "POST", body: "{}" });
  assert.equal(reserved, 1);
  assert.equal(captured?.host, "radius.pi.dev");
  assert.equal(captured?.target, "https://script.google.com/macros/s/abc/exec");
  assert.equal(captured?.init?.redirect, "error");
  assert.equal(captured?.init?.credentials, "omit");
  assert.ok(captured?.init?.signal);

  // GET requests do not consume daily AI call quota.
  await req("https://radius.pi.dev/v1/config", { method: "GET" });
  assert.equal(reserved, 1);

  // Changing provider key while reserve is pending throws and does not send.
  let sentAfterChange = false;
  const raceReq = createRequest({
    getSettings: () => current,
    reserve: async () => {
      current = { ...current, key: "k2" };
    },
    send: async () => {
      sentAfterChange = true;
      return new Response("ok");
    },
  });

  await assert.rejects(
    raceReq("https://radius.pi.dev/v1/messages", { method: "POST" }),
    /Provider changed\. Try again\./,
  );
  assert.equal(sentAfterChange, false);
});

test('provider change during Astra route lookup cannot send a stale key or consume a reservation',async()=>{
  const req=createRequest({getSettings:()=>({provider:'radius',baseUrl:PRESETS.radius.baseUrl,key:'new',model:'gpt-6.3-astra',googleClientId:''}),reserve:async()=>assert.fail('no reservation'),send:async()=>assert.fail('no request')});
  await assert.rejects(req(PRESETS.radius.baseUrl+'/messages',{method:'POST',headers:{authorization:'Bearer previous'}}),/Provider changed/);
});
