import { effortBudget, useFast, REQUEST } from "../kernel/policy.generated.ts";
// Talking to the user's AI provider. One neutral shape in, one out; an adapter per wire format.
export const thinkingLabels = { minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
export type Thinking = keyof typeof thinkingLabels;
export const thinkingLevels = (provider: Settings["provider"]) =>
  (Object.keys(thinkingLabels) as Thinking[]).filter(level => !(provider === "openai" && level === "max") && !(provider === "anthropic" && level === "minimal"));
export type Tier = "strong" | "fast";
export const tierFor = (job:number, override:Tier = "strong", available = true):Tier =>
  useFast(job, override === "fast", available) ? "fast" : "strong";
export type Settings = { dailyCalls?:number;autoFileAI?:boolean;scanAI?:boolean; fastModel?: string; fastThinking?: Thinking; thinking?: Thinking; provider: "radius" | "openai" | "anthropic"; baseUrl: string; key: string; model: string; googleClientId: string;
  googleWay?: "composio" | "script" | "cloud" | "reader" | "off"; googleScript?: string; googleSecret?: string; googleReader?: string; composioCode?: string };
export type Request = (url: string, init?: RequestInit) => Promise<Response>;

export type Tool = { name: string; description: string; parameters: object };
export type Call = { id: string; name: string; args: Record<string, unknown> };
export type Msg =
  | { role: "user"; text: string; image?: { data: string; mime: string } } // image: base64, no prefix
  | { role: "assistant"; text: string; calls: Call[]; raw?: unknown }
  | { role: "tool"; id: string; name: string; text: string };
export type Reply = { text: string; calls: Call[]; raw?: unknown };
export type Ask = { tier?: Tier; system: string; tools: Tool[]; messages: Msg[]; maxTokens?: number };

export const PRESETS: Record<Settings["provider"], { baseUrl: string; model: string; label: string }> = {
  radius: { baseUrl: "https://radius.pi.dev/v1", model: "claude-haiku-5-5", label: "Radius" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "", label: "OpenAI-compatible (OpenAI, Gemini, OpenRouter, local)" },
  anthropic: { baseUrl: "https://api.anthropic.com/v1", model: "", label: "Anthropic" },
};

/** Optional, explicitly requested provider list. Manual IDs also work on providers without a catalog. */
export async function modelList(s: Settings, request: Request): Promise<string[]> {
  const headers: Record<string,string> = s.provider === "anthropic"
    ? { "x-api-key":s.key, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true" }
    : { authorization:"Bearer " + s.key };
  const r = await request(s.baseUrl.replace(/\/+$/,"") + "/models",{headers,redirect:"error",signal:AbortSignal.timeout(12000)});
  if (r.status===401) throw Error("Key refused");
  if (!r.ok) throw Error("Model list unavailable");
  const json = await r.json();
  const list: unknown = json.data ?? json.models ?? json;
  const ids = new Set<string>();
  if (Array.isArray(list)) for (const item of list) {
    const id = typeof item === "string" ? item : item?.id;
    if (typeof id === "string" && id.trim()) ids.add(id.trim());
  }
  if (!ids.size) throw Error("No model IDs returned");
  return [...ids].sort();
}

// Keep the existing model as Strong. Blank Fast preserves the original single-model setup.
export function modelFor(s: Settings, tier: Tier = "strong"): Settings {
  const fast = s.fastModel?.trim();
  if (fast && tierFor(REQUEST,tier,!!fast) === "fast") return { ...s, model: fast, thinking: s.fastThinking };
  return s;
}

export async function complete(ask: Ask, settings: Settings, request: Request): Promise<Reply> {
  const s = modelFor(settings,ask.tier);
  if (!s.key) throw new Error("No API key yet: add one in Settings.");
  if (!s.model) throw new Error("Choose a Strong model in Settings first.");
  const base = s.baseUrl.replace(/\/+$/, "");
  if (s.provider === "radius") return radius(ask, s, base, request);
  if (s.provider === "anthropic") return anthropic(ask, s, base, request);
  return openai(ask, s, base, request);
}

// Reasoning tokens share the output limit. Even a short tool reply needs room to think.
function tokenLimit(ask: Ask, s: Settings) {
  const level = s.thinking ? Object.keys(thinkingLabels).indexOf(s.thinking) + 1 : 0;
  return (ask.maxTokens ?? 1500) + effortBudget(level);
}

async function fail(r: Response, s: Settings): Promise<never> {
  const body = (await r.text()).slice(0, 300);
  const hint = s.thinking && [400,422].includes(r.status) ? " If this model doesn't support thinking levels, choose Model default in Settings." : "";
  throw new Error(`The AI provider answered ${r.status}: ${body}${hint}`);
}

// ---- Radius (pi-messages): POST {model, context, options}, answer is a stream of events ----
async function radius(ask: Ask, s: Settings, base: string, request: Request): Promise<Reply> {
  const t = Date.now();
  const messages: unknown[] = [{ role: "system", content: ask.system, toolsAdded: ask.tools, timestamp: t }];
  for (const m of ask.messages) {
    if (m.role === "user") {
      messages.push({ role: "user", timestamp: t, content: m.image
        ? [{ type: "text", text: m.text }, { type: "image", data: m.image.data, mimeType: m.image.mime }] : m.text });
    } else if (m.role === "assistant") {
      messages.push(m.raw ?? { role: "assistant", content: [{ type: "text", text: m.text }], api: "pi-messages", provider: "radius", model: s.model, stopReason: "stop", timestamp: t,
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } }); // an earlier exchange, retold
    } else {
      messages.push({ role: "toolResult", toolCallId: m.id, toolName: m.name, content: [{ type: "text", text: m.text }], isError: false, timestamp: t });
    }
  }
  const r = await request(base + "/messages", {
    method: "POST",
    headers: { authorization: "Bearer " + s.key, accept: "text/event-stream", "content-type": "application/json" },
    body: JSON.stringify({ model: s.model, context: { messages }, options: { maxTokens: tokenLimit(ask, s), reasoning: s.thinking } }),
  });
  if (!r.ok) await fail(r, s);
  return readRadius(await r.text(), s.model);
}

export function readRadius(stream: string, model: string): Reply {
  const content: Record<string, unknown>[] = [];
  let usage: unknown, stopReason = "stop";
  for (const chunk of stream.replace(/\r\n/g, "\n").split("\n\n")) {
    const line = chunk.split("\n").find((l) => l.startsWith("data:"));
    const data = line?.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    const e = JSON.parse(data);
    const i = e.contentIndex as number;
    if (e.type === "text_end") content[i] = { type: "text", text: e.content, textSignature: e.contentSignature };
    else if (e.type === "thinking_end") content[i] = { type: "thinking", thinking: e.content, thinkingSignature: e.contentSignature, redacted: e.redacted };
    else if (e.type === "toolcall_end") content[i] = e.toolCall;
    else if (e.type === "done") { usage = e.usage; stopReason = e.reason; }
    else if (e.type === "error") throw new Error("The AI provider failed: " + (e.errorMessage ?? e.reason ?? "unknown"));
  }
  const parts = content.filter(Boolean);
  return {
    text: parts.filter((p) => p.type === "text").map((p) => p.text as string).join("\n").trim(),
    calls: parts.filter((p) => p.type === "toolCall").map((p) => ({ id: p.id as string, name: p.name as string, args: (p.arguments ?? {}) as Record<string, unknown> })),
    raw: { role: "assistant", content: parts, api: "pi-messages", provider: "radius", model, usage, stopReason, timestamp: Date.now() },
  };
}

// ---- OpenAI-compatible chat completions ----
async function openai(ask: Ask, s: Settings, base: string, request: Request): Promise<Reply> {
  const messages: unknown[] = [{ role: "system", content: ask.system }];
  for (const m of ask.messages) {
    if (m.role === "user") {
      messages.push({ role: "user", content: m.image
        ? [{ type: "text", text: m.text }, { type: "image_url", image_url: { url: `data:${m.image.mime};base64,${m.image.data}` } }] : m.text });
    } else if (m.role === "assistant") {
      messages.push({ role: "assistant", content: m.text || null,
        tool_calls: m.calls.length ? m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) : undefined });
    } else messages.push({ role: "tool", tool_call_id: m.id, content: m.text });
  }
  const r = await request(base + "/chat/completions", {
    method: "POST",
    headers: { authorization: "Bearer " + s.key, "content-type": "application/json" },
    body: JSON.stringify({ model: s.model, messages,
      ...(s.thinking ? { reasoning_effort: s.thinking, max_completion_tokens: tokenLimit(ask,s) } : { max_tokens: tokenLimit(ask,s) }),
      tools: ask.tools.length ? ask.tools.map((t) => ({ type: "function", function: t })) : undefined }),
  });
  if (!r.ok) await fail(r, s);
  const msg = (await r.json()).choices?.[0]?.message ?? {};
  const calls: Call[] = (msg.tool_calls ?? []).map((c: { id: string; function: { name: string; arguments: string } }) => {
    let args = {}; try { args = JSON.parse(c.function.arguments || "{}"); } catch { /* left empty */ }
    return { id: c.id, name: c.function.name, args };
  });
  return { text: typeof msg.content === "string" ? msg.content.trim() : "", calls };
}

// ---- Anthropic messages ----
async function anthropic(ask: Ask, s: Settings, base: string, request: Request): Promise<Reply> {
  const messages: { role: string; content: unknown[] }[] = [];
  const push = (role: string, block: unknown) => {
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content.push(block); else messages.push({ role, content: [block] });
  };
  for (const m of ask.messages) {
    if (m.role === "user") {
      if (m.image) push("user", { type: "image", source: { type: "base64", media_type: m.image.mime, data: m.image.data } });
      push("user", { type: "text", text: m.text });
    } else if (m.role === "assistant") {
      // Signed thinking blocks must accompany tool calls on the next turn.
      if (Array.isArray(m.raw)) { messages.push({ role: "assistant", content: m.raw }); continue; }
      if (m.text) push("assistant", { type: "text", text: m.text });
      for (const c of m.calls) push("assistant", { type: "tool_use", id: c.id, name: c.name, input: c.args });
    } else push("user", { type: "tool_result", tool_use_id: m.id, content: m.text });
  }
  const r = await request(base + "/messages", {
    method: "POST",
    headers: { "x-api-key": s.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true", "content-type": "application/json" },
    body: JSON.stringify({ model: s.model, system: ask.system, messages, max_tokens: tokenLimit(ask,s),
      ...(s.thinking ? { thinking: { type: "adaptive" }, output_config: { effort: s.thinking } } : {}),
      tools: ask.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }),
  });
  if (!r.ok) await fail(r, s);
  const blocks: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[] = (await r.json()).content ?? [];
  return {
    raw: blocks,
    text: blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
    calls: blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id!, name: b.name!, args: b.input ?? {} })),
  };
}
