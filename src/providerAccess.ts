// Outbound request gating and provider key-proof persistence.
import { request as gated } from "./gate.ts";
import { reserveCall } from "./limits.ts";
import { hostOf, settings } from "./preferences.ts";
import { ProviderError, modelFor, type Settings, type Tier } from "./providers.ts";
import { keySig, type KeyCheck } from "./setup.ts";
import { pairing, selectedWay } from "./sources/composio.ts";
import { address } from "./sources/reader.ts";

export type RequestDeps = {
  getSettings?: () => Settings;
  reserve?: (s: Settings) => Promise<void>;
  send?: typeof gated;
};

export function createRequest(deps: RequestDeps = {}) {
  const getSettings = deps.getSettings ?? settings;
  const reserve = deps.reserve ?? reserveCall;
  const send = deps.send ?? gated;

  return async (url: string, init?: RequestInit): Promise<Response> => {
    const s = getSettings();
    const mode = selectedWay(s);
    const target =
      mode === "composio"
        ? pairing(s.composioCode)?.url
        : mode === "reader"
          ? address(s.googleReader ?? "")
          : s.googleScript;
    const host = hostOf(s.baseUrl);

    if (init?.method === "POST" && new URL(url).host === host) {
      // A route lookup may have been in flight when the user changed keys.
      const authorization=new Headers(init.headers).get('authorization');
      if(authorization?.startsWith('Bearer ') && authorization!==`Bearer ${s.key}`)throw Error('Provider changed. Try again.');
      await reserve(s);
      const current = getSettings();
      if (current.baseUrl !== s.baseUrl || current.key !== s.key) {
        throw Error("Provider changed. Try again.");
      }
      init = {
        ...init,
        redirect: "error",
        credentials: "omit",
        signal: init.signal ?? AbortSignal.timeout(90000),
      };
    }

    return send(host, url, init, target ?? "");
  };
}

/** The app's way out: every module asks through this. */
export const request = createRequest();

// What the AI provider last said to the key, for the setup checklist. An answer ticks it; a refusal (the provider's own
// 4xx, not a busy or broken provider, and not a lost network) marks it. Kept with the settings asked with, never the key.
const checkName = (tier: Tier) => (tier === "fast" ? "mg.fast.check" : "mg.key.check");

export const keyCheck = (tier: Tier = "strong"): KeyCheck | null => {
  try {
    return JSON.parse(localStorage.getItem(checkName(tier)) ?? "null");
  } catch {
    return null;
  }
};

export async function tried<T>(s: Settings, asking: Promise<T>, requested: Tier = "strong"): Promise<T> {
  const tier: Tier = requested === "fast" && s.fastModel ? "fast" : "strong";
  const keep = (ok: boolean, note: string) => {
    const was = keyCheck(tier);
    const sig = keySig(modelFor(s, tier));
    if (!was || was.sig !== sig || was.ok !== ok || was.note !== note) {
      localStorage.setItem(checkName(tier), JSON.stringify({ sig, ok, note }));
    }
  };

  try {
    const result = await asking;
    keep(true, "");
    return result;
  } catch (error) {
    if (error instanceof ProviderError && error.kind === 'response' && error.refused) {
      let why = error.detail;
      try {
        const parsed = JSON.parse(why);
        why =
          parsed.error?.message ??
          parsed.message ??
          (typeof parsed.error === "string" ? parsed.error : why);
      } catch {
        /* not JSON: said as it came */
      }
      keep(false, `It answered ${error.status}: ${String(why).replace(/\s+/g, " ").slice(0, 140)}`);
    }
    throw error;
  }
}
