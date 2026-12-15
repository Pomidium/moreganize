// Device-local preferences: never synced because they hold API keys and connection secrets.
import { PRESETS, type Settings } from "./providers.ts";
import { migrate } from "./sources/composio.ts";

const SETTINGS_KEY = "mg.settings";

const DEFAULTS: Settings = {
  provider: "radius",
  baseUrl: PRESETS.radius.baseUrl,
  key: "",
  model: PRESETS.radius.model,
  googleClientId: "",
};

export function settings(): Settings {
  try {
    return migrate({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") });
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

export const modelHost = (): string => hostOf(settings().baseUrl);
