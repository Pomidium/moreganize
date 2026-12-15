// Run: node --test src/connectionState.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ProviderError, modelFor, PRESETS, radiusProblem, type Settings } from "./providers.ts";
import { UsageLimitError } from "./limits.ts";
import { keySig, savedModelCheck } from "./setup.ts";
import {
  catalogText,
  classifyCatalogError,
  classifyTestError,
  guideTestStatus,
  IDLE_CATALOG,
  isConnectionBusy,
  isTesting,
  settingsTestStatus,
  tierMark,
} from "./connectionState.ts";

const base: Settings = {
  provider: "radius",
  baseUrl: PRESETS.radius.baseUrl,
  key: "rk-test-key",
  model: PRESETS.radius.model,
  googleClientId: "",
};

test("savedModelCheck validates strong and fast tiers and rejects stale or empty checks", () => {
  const withFast: Settings = { ...base, fastModel: "claude-haiku-5-5", fastThinking: "low" };
  const strongOk = { sig: keySig(modelFor(withFast, "strong")), ok: true, note: "" };
  const fastOk = { sig: keySig(modelFor(withFast, "fast")), ok: true, note: "" };
  const fastBad = { sig: keySig(modelFor(withFast, "fast")), ok: false, note: "It answered 403: denied" };

  assert.equal(savedModelCheck(withFast, strongOk, "strong").status, "verified");
  assert.equal(savedModelCheck(withFast, fastOk, "fast").status, "verified");
  assert.equal(savedModelCheck(withFast, fastBad, "fast").status, "refused");

  // Stale checks after changing key, model, baseUrl, or thinking level
  assert.equal(savedModelCheck({ ...withFast, key: "rk-other" }, strongOk, "strong").status, "untested");
  assert.equal(savedModelCheck({ ...withFast, model: "other-model" }, strongOk, "strong").status, "untested");
  assert.equal(savedModelCheck({ ...withFast, thinking: "high" }, strongOk, "strong").status, "untested");
  assert.equal(savedModelCheck({ ...withFast, fastThinking: "medium" }, fastOk, "fast").status, "untested");
  assert.equal(savedModelCheck({ ...withFast, fastModel: "" }, fastOk, "fast").status, "untested");
  assert.equal(savedModelCheck({ ...withFast, key: "" }, strongOk, "strong").status, "untested");
  assert.equal(savedModelCheck(withFast, null, "strong").status, "untested");
});

test("tierMark combines live test state with saved checks, including stale/failed checks", () => {
  const okCheck = { sig: keySig(modelFor(base, "strong")), ok: true, note: "" };
  const refusedCheck = { sig: keySig(modelFor(base, "strong")), ok: false, note: "It answered 401: invalid" };

  assert.equal(tierMark(base, "strong", okCheck), "done");
  assert.equal(tierMark(base, "strong", refusedCheck), "trouble");
  // Stale failed check does not stay trouble after model changes
  assert.equal(tierMark({ ...base, model: "new-model" }, "strong", refusedCheck), "todo");
  // Live retry/refusal overrides a previously verified check
  assert.equal(tierMark(base, "strong", okCheck, { status: "retry", message: "timeout" }), "trouble");
  assert.equal(tierMark(base, "strong", okCheck, { status: "refused", message: "denied" }), "trouble");
  // Pending falls back to saved check
  assert.equal(tierMark(base, "strong", okCheck, { status: "pending" }), "done");
  assert.equal(tierMark(base, "strong", null, { status: "pending" }), "todo");
  // Live success counts as done even if check was not persisted
  assert.equal(tierMark(base, "strong", null, { status: "success", reply: "ready" }), "done");
});

test("classifyCatalogError distinguishes refusal, manual fallback and retryable errors", () => {
  assert.deepEqual(classifyCatalogError("radius", new ProviderError('catalog', radiusProblem(401), 401)), {
    status: "refused",
    message: radiusProblem(401),
  });
  assert.deepEqual(classifyCatalogError("radius", new ProviderError('catalog', radiusProblem(429), 429)), {
    status: "retry",
    message: radiusProblem(429),
  });
  assert.deepEqual(classifyCatalogError("radius", new TypeError("Failed to fetch")), {
    status: "retry",
    message: "Couldn’t reach Radius. Check your connection and try again.",
  });

  assert.equal(classifyCatalogError("openai", new ProviderError('catalog', 'translated message', 401)).status, "refused");
  assert.equal(classifyCatalogError("openai", Error("Model list unavailable")).status, "manual");
  assert.equal(classifyCatalogError("anthropic", Error("No model IDs returned")).status, "manual");
});

test("classifyTestError separates provider refusals from retryable failures", () => {
  assert.deepEqual(classifyTestError("radius", new ProviderError('response', radiusProblem(403), 403)), {
    status: "refused",
    message: radiusProblem(403),
  });
  assert.deepEqual(classifyTestError("radius", new ProviderError('response', radiusProblem(429), 429)), {
    status: "retry",
    message: radiusProblem(429),
  });
  assert.deepEqual(classifyTestError("radius", new ProviderError("stream", "insufficient credit")), {
    status: "refused",
    message: radiusProblem(402),
  });
  assert.deepEqual(classifyTestError("radius", new ProviderError("stream", "rate limit exceeded")), {
    status: "retry",
    message: radiusProblem(429),
  });
  assert.deepEqual(classifyTestError("radius", new ProviderError("stream", "permission denied")), {
    status: "refused",
    message: radiusProblem(403),
  });
  assert.deepEqual(classifyTestError("radius", new TypeError("network down")), {
    status: "retry",
    message: "Couldn’t reach Radius. Check your connection and retry.",
  });

  const openaiRefused = classifyTestError("openai", new ProviderError("response", "bad key", 401));
  assert.equal(openaiRefused.status, "refused");
  assert.match(openaiRefused.message, /401/);

  const openaiRetry = classifyTestError("openai", new ProviderError("response", "overloaded", 503));
  assert.equal(openaiRetry.status, "retry");
});

test("busy helpers and UI status formatting preserve expected labels", () => {
  assert.equal(isConnectionBusy(IDLE_CATALOG, {}), false);
  assert.equal(isConnectionBusy({ status: "pending" }, {}), true);
  assert.equal(isTesting({ strong: { status: "pending" } }), true);
  assert.equal(isConnectionBusy(IDLE_CATALOG, { fast: { status: "pending" } }), true);

  assert.equal(catalogText(IDLE_CATALOG), "");
  assert.equal(catalogText({ status: "pending" }), "Loading…");
  assert.equal(catalogText({ status: "ready" }), "");
  assert.equal(catalogText({ status: "refused", message: "Key not accepted." }), "Key not accepted.");

  const verified = savedModelCheck(base, { sig: keySig(base), ok: true, note: "" }, "strong");
  const refused = savedModelCheck(base, { sig: keySig(base), ok: false, note: "It answered 401: bad" }, "strong");
  const untested = savedModelCheck(base, null, "strong");

  assert.equal(settingsTestStatus(untested, { status: "pending" }), "Asking…");
  assert.equal(settingsTestStatus(verified, { status: "success", reply: "ready" }), "Reply: ready");
  assert.equal(settingsTestStatus(verified), "Connected");
  assert.equal(settingsTestStatus(refused), "It answered 401: bad");
  assert.equal(settingsTestStatus(untested), "");

  assert.equal(guideTestStatus("radius", "todo", { status: "pending" }), "Testing…");
  assert.equal(guideTestStatus("radius", "trouble", { status: "refused", message: radiusProblem(403) }), radiusProblem(403));
  assert.equal(
    guideTestStatus("openai", "trouble", { status: "refused", message: "The AI provider answered 401: bad" }),
    "No reply. Check your key, model and internet connection.",
  );
  assert.equal(guideTestStatus("openai", "done"), "✓ Answered successfully");
  assert.equal(guideTestStatus("openai", "trouble"), "Not accepted. Check the key and model.");
  assert.equal(guideTestStatus("openai", "todo"), "Not tested yet");
});

test('local limits, empty answers and timeouts are retryable, not key refusals', () => {
  for (const failure of [new UsageLimitError('Budget exhausted'), new ProviderError('notice', 'Empty reply')]) {
    assert.deepEqual(classifyTestError('radius', failure), {status:'retry', message:failure.message});
  }
  const timeout = new DOMException('Timeout', 'TimeoutError');
  assert.equal(classifyTestError('radius', timeout).status, 'retry');
});
