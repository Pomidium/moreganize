// Every request the app makes goes through here. (A test fails if `fetch(` appears anywhere else in src.)
import { classify, gate, type Effect } from "../kernel/rules.ts";

export class Refused extends Error {
  effect: Effect;
  constructor(effect: Effect, what: string) {
    super(`moreganize does not do this: ${what} (${effect === "work" ? "that is your work to do" : "it would reach someone else or somewhere unknown"})`);
    this.effect = effect;
  }
}

/** `modelHost` is the host of the AI provider the user chose; `tapped` is set only by a tap handler. */
export async function request(modelHost: string, url: string, init: RequestInit = {}, script = ""): Promise<Response> {
  const method = init.method ?? "GET";
  const effect = classify(method, url, modelHost, script);
  if (gate(effect, false) !== "allow") throw new Refused(effect, method + " " + url.split("?")[0]);
  return fetch(url, init);
}

/** Handing in: the app only opens the assignment's own page, and only from the user's tap. Pressing Turn in is theirs. */
export function handoff(tapped: boolean, link: string): boolean {
  let host = "";
  try { host = new URL(link).host; } catch { return false; }
  if (host !== "classroom.google.com" || gate("handoff", tapped) !== "allow") return false;
  window.open(link, "_blank", "noopener");
  return true;
}
