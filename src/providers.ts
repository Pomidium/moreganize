// Talking to the user's AI provider. One neutral shape in, one out; an adapter per wire format.
import { parseCode, unseal } from "./sources/reader.ts";
import { answerAddress, newId } from "./sources/grokbot.ts";

export type Settings = { provider: "radius" | "openai" | "anthropic" | "grokbot"; baseUrl: string; key: string; model: string; googleClientId: string;
  googleWay?: "script" | "cloud" | "reader" | "off"; googleScript?: string; googleSecret?: string; googleReader?: string; googleBot?: boolean }; // googleBot: the reader's code came from the moreganize bot in Grok Bot, not the reader on a Mac; how Google is reached: the user's own Apps Script, a Google Cloud client ID, or not at all
export type Request = (url: string, init?: RequestInit) => Promise<Response>;

export type Tool = { name: string; description: string; parameters: object };
export type Call = { id: string; name: string; args: Record<string, unknown> };
export type Msg =
  | { role: "user"; text: string; image?: { data: string; mime: string } } // image: base64, no prefix
  | { role: "assistant"; text: string; calls: Call[]; raw?: unknown }
  | { role: "tool"; id: string; name: string; text: string };
export type Reply = { text: string; calls: Call[]; raw?: unknown };
export type Ask = { system: string; tools: Tool[]; messages: Msg[]; maxTokens?: number };

export const PRESETS: Record<Settings["provider"], { baseUrl: string; model: string; label: string }> = {
  radius: { baseUrl: "https://radius.pi.dev/v1", model: "claude-haiku-5-5", label: "Radius" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "", label: "OpenAI-compatible (OpenAI, Gemini, OpenRouter, local)" },
  anthropic: { baseUrl: "https://api.anthropic.com/v1", model: "", label: "Anthropic" },
  grokbot: { baseUrl: "", model: "moreganize", label: "The moreganize bot in Grok Bot" }, // the address and key are its webhook's
};

/** An AI that answers at once and can be shown pictures: any provider with a key, but not the bot (each of its answers is a run of minutes, and it gets words only). */
export const quick = (s: Settings) => !!s.key && s.provider !== "grokbot";

export async function complete(ask: Ask, s: Settings, request: Request, pace = 4000): Promise<Reply> {
  if (!s.key) throw new Error("No API key yet: add one in Settings.");
  if (s.provider === "grokbot") return grokbot(ask, s, request, pace);
  const base = s.baseUrl.replace(/\/+$/, "");
  if (s.provider === "radius") return radius(ask, s, base, request);
  if (s.provider === "anthropic") return anthropic(ask, s, base, request);
  return openai(ask, s, base, request);
}

async function fail(r: Response): Promise<never> {
  const body = (await r.text()).slice(0, 300);
  throw new Error(`The AI provider answered ${r.status}: ${body}`);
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
    body: JSON.stringify({ model: s.model, context: { messages }, options: { maxTokens: ask.maxTokens ?? 1500 } }),
  });
  if (!r.ok) await fail(r);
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
    body: JSON.stringify({ model: s.model, messages, max_tokens: ask.maxTokens ?? 1500,
      tools: ask.tools.length ? ask.tools.map((t) => ({ type: "function", function: t })) : undefined }),
  });
  if (!r.ok) await fail(r);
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
      if (m.text) push("assistant", { type: "text", text: m.text });
      for (const c of m.calls) push("assistant", { type: "tool_use", id: c.id, name: c.name, input: c.args });
    } else push("user", { type: "tool_result", tool_use_id: m.id, content: m.text });
  }
  const r = await request(base + "/messages", {
    method: "POST",
    headers: { "x-api-key": s.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true", "content-type": "application/json" },
    body: JSON.stringify({ model: s.model, system: ask.system, messages, max_tokens: ask.maxTokens ?? 1500,
      tools: ask.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }),
  });
  if (!r.ok) await fail(r);
  const blocks: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[] = (await r.json()).content ?? [];
  return {
    text: blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
    calls: blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id!, name: b.name!, args: b.input ?? {} })),
  };
}

// ---- The moreganize bot in Grok Bot: asked through its webhook; its reply is left sealed beside what it reads ----
// The webhook only says the bot has started. The reply comes the way the bot's daily reading does: sealed with the
// key in the code the user pasted under Google, in a file named for this one question.
export const BOT_WAIT = 240_000;
/** The first thing the Bot reads in a request: what to do and the very command to run, so a run spends nothing on recalling how. */
export const botDo = (id: string) => `Answer now, from this request and what you remember; do not browse, look nothing up, and say nothing in chat. Follow "system", read "messages", then write {"text": "…", "calls": [{"name": "a name from tools", "args": {…}}]} ("calls" is [] when you only answer) to ~/moreganize/reply.json and run: node ~/moreganize/grokbot.mjs answer ${id} ~/moreganize/reply.json  Your limits hold: read only, no schoolwork.`;
async function grokbot(ask: Ask, s: Settings, request: Request, pace: number): Promise<Reply> {
  const code = s.googleReader ?? "", c = parseCode(code);
  if (!c || !s.googleBot || s.googleWay !== "reader") throw new Error("The moreganize bot leaves its replies where it leaves your Classroom and mail: connect it first, under Google → Grok Bot.");
  if (!/^https:\/\//.test(s.baseUrl)) throw new Error("The moreganize bot's webhook address is missing: paste it in Settings, under Address.");
  if (ask.messages.some((m) => m.role === "user" && m.image)) throw new Error("The moreganize bot cannot be sent pictures from the app, so it cannot read handwriting.");
  const id = newId();
  const r = await request(s.baseUrl, { method: "POST", headers: { authorization: "Bearer " + s.key, "content-type": "application/json" },
    body: JSON.stringify({ moreganize: { do: botDo(id), id, system: ask.system, tools: ask.tools, messages: ask.messages.map((m) => (m.role === "assistant" ? { role: m.role, text: m.text, calls: m.calls } : m)) } }) });
  if (!r.ok) await fail(r);
  for (let n = 1, waited = 0; waited < BOT_WAIT; n++) {
    await new Promise((done) => setTimeout(done, pace)); waited += pace;
    const a = await request(answerAddress(code, id, n));
    if (a.status === 404) continue; // not left yet
    if (!a.ok) throw new Error(`The moreganize bot's reply could not be fetched (${a.status}).`);
    const got = await unseal(c.key, await a.text()) as unknown as { id?: string; text?: string; calls?: Call[] };
    if (got.id !== id) throw new Error("The moreganize bot left a reply to another question.");
    return { text: String(got.text ?? ""), calls: Array.isArray(got.calls) ? got.calls : [] };
  }
  throw new Error("The moreganize bot did not reply in four minutes. Its chat in Grok Bot shows what it is doing; a run may be waiting for your approval there.");
}
