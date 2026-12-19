import { effortBudget, useFast, REQUEST } from "../kernel/policy.generated.ts";
// Talking to the user's AI provider. One neutral shape in, one out; an adapter per wire format.
export const thinkingLabels = { minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
export type Thinking = keyof typeof thinkingLabels;
// Radius /v1/config: these Astra models map both off and minimal to null.
export const astra = (provider:Settings['provider'],model:string) => provider==='radius' && /^gpt-6(?:\.[23])?-astra$/.test(model);

/** A catalog entry isn't a route. Never infer ChatGPT sign-in from the key
 * or model ID. A lookup sends only the model ID and Radius authorization. */
type Route = {id:string; enabled:boolean; configured:boolean; explicitRoutingOnly?:boolean};
const validRoute=(p:Partial<Route>|null):p is Route=>!!p && typeof p.id==='string' && !!p.id &&
  typeof p.enabled==='boolean' && typeof p.configured==='boolean' &&
  (p.explicitRoutingOnly===undefined || typeof p.explicitRoutingOnly==='boolean');
async function astraRoute(s:Settings, request:Request){
  const unknown={subscription:false,note:'Provider check unavailable.'};
  try {
    const response=await request(`${PRESETS.radius.baseUrl}/providers?model=${encodeURIComponent(s.model)}`,{
      headers:{authorization:'Bearer '+s.key},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4000),
    });
    if(!response.ok)return unknown;
    const data=await response.json();
    if(data?.model!==s.model || !Array.isArray(data.providers) || !data.providers.every(validRoute))return unknown;
    const routes:Route[]=data.providers.filter((p:Route)=>p.enabled && p.configured && !p.explicitRoutingOnly);
    if(!routes.length)return {subscription:false,note:'No enabled provider is configured for automatic routing in Radius.'};
    if(routes.length!==1)return {subscription:false,note:'Radius lists multiple routes; the upstream is not confirmed.'};
    const id=routes[0].id;
    const name=id==='openai-subscription'?'ChatGPT sign-in':id==='openai'?'OpenAI':id==='openrouter'?'OpenRouter':'another provider';
    return {subscription:id==='openai-subscription',note:`Radius lists ${name} as the only automatic route.`};
  }catch{return unknown;}
}
export const thinkingLevels = (provider: Settings["provider"], model='') =>
  (Object.keys(thinkingLabels) as Thinking[]).filter(level => !(provider === "openai" && level === "max") && !((provider === "anthropic" || astra(provider,model)) && level === "minimal"));
export type Tier = "strong" | "fast";
export const tierFor = (job:number, override:Tier = "strong", available = true):Tier =>
  useFast(job, override === "fast", available) ? "fast" : "strong";
export type Settings = { dailyCalls?:number;autoFileAI?:boolean;recallAI?:boolean;scanAI?:boolean; fastModel?: string; fastThinking?: Thinking; thinking?: Thinking; provider: "radius" | "openai" | "anthropic"; baseUrl: string; key: string; model: string; googleClientId: string;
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

// Explicit paired-model shortcuts. Radius's account default still comes from /config.
export const MODEL_PAIRS = {
  radius: ["claude-sonnet-5-5", PRESETS.radius.model],
  openai: ["gpt-4.1", "gpt-4.1-mini"],
  anthropic: ["claude-sonnet-4-5", "claude-haiku-4-5"],
} as const;

/** Keep machine-readable failure reasons separate from labels and response bodies. */
export class ProviderError extends Error {
  readonly kind: 'catalog' | 'response' | 'stream' | 'notice';
  readonly status: number;
  readonly detail: string;

  constructor(kind: ProviderError['kind'], detail: string, status = 0) {
    super(kind === 'response' ? `The AI provider answered ${status}: ${detail}` :
      kind === 'stream' ? `The AI provider failed: ${detail}` : detail);
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }

  get refused() {
    return this.status >= 400 && this.status < 500 && this.status !== 408 && this.status !== 429;
  }
}

// Only show actionable, local descriptions. Provider errors can echo user input.
export function radiusProblem(status:number){
  switch(status){
    case 400:case 422:return `Radius rejected the request (HTTP ${status}). Radius did not specify a recognized cause.`;
    case 401:return 'Key not accepted. Paste a current Radius API key, not a password or a Composio code.';
    case 402:return 'Radius requires credit. Check billing for your Radius account.';
    case 403:return 'Radius denied access. Check that your key has Gateway access and the model is allowed.';
    case 404:return 'Radius could not find that model. Reload the list and choose a listed model.';
    case 429:return 'Radius is limiting requests. Wait a moment, then retry.';
    default:return 'Radius is unavailable right now. Try again later.';
  }
}

/** Optional, explicitly requested provider list. Manual IDs also work on providers without a catalog. */
export async function modelList(s: Settings, request: Request): Promise<string[]> {
  const headers: Record<string,string> = s.provider === "anthropic"
    ? { "x-api-key":s.key, "anthropic-version":"2023-06-01", "anthropic-dangerous-direct-browser-access":"true" }
    : { authorization:"Bearer " + s.key };
  const base=s.baseUrl.replace(/\/+$/,"");
  const radius=s.provider==='radius' && base===PRESETS.radius.baseUrl;
  const get=(path:string)=>request(base+path,{headers,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  let r=await get(radius?'/config':'/models');
  if(radius && r.status===404)r=await get('/models');
  if (!r.ok) {
    // Radius documents 400 as an invalid bearer on catalog requests.
    const status = radius && r.status === 400 ? 401 : r.status;
    const detail = radius ? radiusProblem(status) : status === 401 ? 'Key refused' : 'Model list unavailable';
    throw new ProviderError('catalog', detail, status);
  }
  const json = await r.json();
  const list: unknown = json.data ?? json.models ?? json;
  const ids = new Set<string>();
  if (Array.isArray(list)) for (const item of list) {
    if(radius && (item?.enabled===false || (item?.type && item.type!=='chat')))continue;
    const id = typeof item === "string" ? item : item?.id;
    if (typeof id === "string" && id.trim()) ids.add(id.trim());
  }
  if (!ids.size) throw new ProviderError('catalog',radius?'Radius returned no enabled chat models. Check your organization’s model permissions.':'No model IDs returned');
  if(radius && ids.has(json.defaultModel))return [json.defaultModel,...[...ids].filter(id=>id!==json.defaultModel).sort()];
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

// Never persist or display raw gateway diagnostics: they can echo a prompt or key.
async function radiusFailure(r: Response, s: Settings): Promise<string> {
  if (r.status !== 400 && r.status !== 422) return radiusProblem(r.status);
  // Some routes return plain text or put the upstream cause in details.
  // Classify in memory only; never include provider-controlled text in the result.
  const text=(await r.text()).slice(0,16384);
  let error;
  try { const body=JSON.parse(text); error=body?.error ?? body; } catch { error=text; }
  const description = [error?.code, error?.message, error?.param, error?.type, JSON.stringify(error?.details),
    typeof error === 'string' ? error : undefined].filter(v => typeof v === 'string').join(' ').replace(/[_-]/g, ' ');
  const rejected = `Radius rejected the request (HTTP ${r.status}).`;
  if (/insufficient (credits?|funds)|billing|payment required/i.test(description)) return radiusProblem(402);
  if (/invalid (api key|bearer|token)|unauthorized/i.test(description)) return radiusProblem(401);
  if (/permission denied|forbidden|missing scope/i.test(description)) return radiusProblem(403);
  // Identify the rejected parameter before matching incidental words in an
  // upstream error (e.g. "max_output_tokens unsupported on reasoning model").
  const unsupported=/unsupported|not supported|does not support|not allowed|unrecognized|unknown parameter/i.test(description);
  if(unsupported && /max ?(output |completion )?tokens/i.test(description))
    return `${rejected} The upstream does not accept an output-token limit. This is not a request for more tokens.`;
  if(/instructions (are |is )?required|missing (required )?instructions/i.test(description))
    return `${rejected} The upstream requires instructions with the prompt.`;
  if(/subscription|chatgpt (plan|account)/i.test(description) && /not (available|supported|included)|upgrade|access denied/i.test(description))
    return `${rejected} The upstream reports a ChatGPT plan restriction for this model.`;
  if(/data policy|privacy policy|zero data retention|no endpoints found/i.test(description))
    return `${rejected} The upstream found no eligible endpoint. Check model routing and data policies in Radius.`;
  if(unsupported && /temperature|top p|sampling/i.test(description))
    return `${rejected} The upstream rejected a sampling parameter that Moreganize does not set. Check Radius routing rules.`;
  if (/reasoning|thinking (level|budget)/i.test(description) && astra(s.provider,s.model) && s.thinking==='low')
    return `${rejected} Radius reported a reasoning problem at Astra’s lowest supported level.`;
  if (/reasoning|thinking (level|budget)/i.test(description)) return s.thinking
    ? `${rejected} This model rejected the thinking level. In Settings, set Thinking level to Model default.`
    : `${rejected} Radius reported a reasoning problem even at the default setting. Try another model.`;
  if (/max ?tokens|output (limit|tokens)|context (length|window)/i.test(description))
    return `${rejected} Radius reported a token limit. Try a different model.`;
  if (/model (not found|not available|is unavailable|is not|disabled)|unknown model|invalid model|no (available )?(providers?|routes?)/i.test(description))
    return `${rejected} The selected model is unavailable. Choose another model from the list.`;
  if (/system ?prompt|messages?|tools?|invalid (payload|request body)|schema/i.test(description))
    return `${rejected} Radius reported a request format problem. This is not a prompt to replace your key.`;
  if (astra(s.provider,s.model)) return `${rejected} Astra did not run. Radius did not specify a recognized cause.`;
  return radiusProblem(r.status);
}

async function fail(r: Response, s: Settings): Promise<never> {
  if(s.provider==='radius')throw new ProviderError('response', await radiusFailure(r, s), r.status);
  const body = (await r.text()).slice(0, 300);
  const hint = s.thinking && [400,422].includes(r.status) ? " If this model doesn't support thinking levels, choose Model default in Settings." : "";
  throw new ProviderError('response', body + hint, r.status);
}

// ---- Radius (pi-messages): POST {model, context, options}, answer is a stream of events ----
async function radius(ask: Ask, s: Settings, base: string, request: Request): Promise<Reply> {
  if (astra(s.provider,s.model) && (!s.thinking || s.thinking==='minimal')) s={...s,thinking:'low'};
  const route=astra(s.provider,s.model) && base===PRESETS.radius.baseUrl ? await astraRoute(s,request) : undefined;
  // Pi's OpenAI Responses adapter omits max_output_tokens for ChatGPT sign-in.
  // Preserve the cap on metered, ambiguous, custom and unverified routes.
  const maxTokens=route?.subscription ? undefined : tokenLimit(ask,s);
  const t = Date.now();
  // Public /v1/messages contract: separate instructions and tool definitions
  // from conversation turns. A connection check needs only a user message.
  const messages: unknown[] = [];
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
    body: JSON.stringify({ model: s.model, context: {
      systemPrompt: ask.system || undefined, messages, tools: ask.tools.length ? ask.tools : undefined,
    }, options: { maxTokens, reasoning: s.thinking } }),
  });
  if (!r.ok && route && [400,422].includes(r.status)) {
    const detail=await radiusFailure(r,s);
    throw new ProviderError('response',`${detail} ${route.note} Sent ${s.thinking} reasoning, ${maxTokens===undefined?'no output limit':`limit ${maxTokens}`}.`,r.status);
  }
  if (!r.ok) await fail(r, s);
  return readRadius(await r.text(), s.model);
}

export function readRadius(stream: string, model: string): Reply {
  const content: Record<string, unknown>[] = [];
  let usage: unknown, stopReason = "stop", finished=false;
  for (const chunk of stream.replace(/\r\n/g, "\n").split("\n\n")) {
    const line = chunk.split("\n").find((l) => l.startsWith("data:"));
    const data = line?.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    const e = JSON.parse(data);
    const i = e.contentIndex as number;
    if(e.type==='text_delta' && typeof e.delta==='string')content[i]={type:'text',text:String(content[i]?.text??'')+e.delta};
    else if (e.type === "text_end") content[i] = { type: "text", text: e.content ?? content[i]?.text, textSignature: e.contentSignature };
    else if (e.type === "thinking_end") content[i] = { type: "thinking", thinking: e.content, thinkingSignature: e.contentSignature, redacted: e.redacted };
    else if (e.type === "toolcall_end") content[i] = e.toolCall;
    else if (e.type === "done") {
      finished=true;
      usage = e.usage ?? e.message?.usage; stopReason = e.reason ?? e.message?.stopReason;
      if(Array.isArray(e.message?.content))e.message.content.forEach((part:Record<string,unknown>,index:number)=>{content[index]=part});
    }
    else if (e.type === "error") throw new ProviderError('stream', String(e.errorMessage ?? e.reason ?? 'unknown'));
  }
  if(content.length && !finished)throw new ProviderError('notice', 'Radius stopped before the response was complete. Please retry.');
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
