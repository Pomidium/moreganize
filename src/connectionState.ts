import { UsageLimitError } from "./limits.ts";
import { ProviderError, radiusProblem, type Settings, type Tier } from "./providers.ts";
import { savedModelCheck, type KeyCheck, type Mark, type SavedCheck } from "./setup.ts";

export type CatalogState =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "ready" }
  | { status: "refused"; message: string }
  | { status: "manual"; message: string }
  | { status: "retry"; message: string };

export type TestState =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "success"; reply: string }
  | { status: "refused"; message: string }
  | { status: "retry"; message: string };

export type TierTests = Partial<Record<Tier, TestState>>;

export const IDLE_CATALOG: CatalogState = { status: "idle" };

export function isTesting(tests: TierTests): boolean {
  return tests.strong?.status === "pending" || tests.fast?.status === "pending";
}

export function isConnectionBusy(catalog: CatalogState, tests: TierTests): boolean {
  return catalog.status === "pending" || isTesting(tests);
}

export function isTestFailure(state?: TestState): state is Extract<TestState, { status: "refused" | "retry" }> {
  return state?.status === "refused" || state?.status === "retry";
}

export function classifyCatalogError(provider: Settings["provider"], error: unknown): CatalogState {
  if (error instanceof ProviderError && error.status === 401) {
    return { status: 'refused', message: provider === 'radius' ? error.detail : 'Key not accepted. Check the provider and paste the key again.' };
  }
  if (provider === 'radius') {
    return { status: 'retry', message: error instanceof ProviderError ? error.detail : 'Couldn’t reach Radius. Check your connection and try again.' };
  }
  return { status: 'manual', message: 'No model list available. Enter the model name yourself and test it.' };
}

export function classifyTestError(provider: Settings['provider'], error: unknown): TestState {
  const status = error instanceof ProviderError && error.refused ? 'refused' : 'retry';
  if (provider !== 'radius') return { status, message: error instanceof Error ? error.message : String(error) };
  if (error instanceof UsageLimitError) return { status, message: error.message };
  if (error instanceof ProviderError) {
    if (error.kind !== 'stream') return { status, message: error.detail };
    // Stream failures may have no HTTP status. Interpret upstream text only here.
    const msg = error.detail;
    if (/billing|insufficient (credit|balance)|payment required|\b402\b/i.test(msg)) return { status: "refused", message: radiusProblem(402) };
    if (/rate limit|\b429\b/i.test(msg)) return { status: "retry", message: radiusProblem(429) };
    if (/forbidden|permission denied|\b403\b/i.test(msg)) return { status: "refused", message: radiusProblem(403) };
    return { status: "retry", message: "Radius could not run this model. Try another from the list or check your Radius account." };
  }
  if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")) {
    return { status: "retry", message: "Couldn’t reach Radius. Check your connection and retry." };
  }
  return { status: "retry", message: "Radius could not finish this request. Reload the available models and test another one." };
}

/** Combine live test state with the persisted key check for a single model tier. */
export function tierMark(s: Settings, tier: Tier, saved: KeyCheck | null, live?: TestState): Mark {
  if (isTestFailure(live)) return "trouble";
  const check = savedModelCheck(s, saved, tier);
  if (check.status === "verified") return "done";
  if (check.status === "refused") return "trouble";
  if (live?.status === "success") {
    const model = tier === "fast" ? s.fastModel?.trim() : s.model.trim();
    if (s.key && model) return "done";
  }
  return "todo";
}

export function catalogText(catalog: CatalogState): string {
  if (catalog.status === "pending") return "Loading…";
  if (catalog.status === "refused" || catalog.status === "manual" || catalog.status === "retry") return catalog.message;
  return "";
}

export function settingsTestStatus(saved: SavedCheck, live?: TestState): string {
  if (live?.status === "pending") return "Asking…";
  if (live?.status === "success") return "Reply: " + live.reply;
  if (isTestFailure(live)) return live.message;
  if (saved.status === "verified") return "Connected";
  if (saved.status === "refused") return saved.check.note;
  return "";
}

export function guideTestStatus(provider: Settings["provider"], mark: Mark, live?: TestState): string {
  if (live?.status === "pending") return "Testing…";
  if (isTestFailure(live)) {
    return provider === "radius" ? live.message : "No reply. Check your key, model and internet connection.";
  }
  if (mark === "done") return "✓ Answered successfully";
  if (mark === "trouble") return "Not accepted. Check the key and model.";
  return "Not tested yet";
}
