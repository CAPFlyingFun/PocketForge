// ai/providers.ts
// ------------------------------------------------------------
// 📡 TALKING TO THE PROVIDERS, straight from the browser -- no PocketForge server in between (none exists):
//   • OpenAI: POST https://api.openai.com/v1/chat/completions (Authorization: Bearer <key>);
//   • Claude: POST https://api.anthropic.com/v1/messages (x-api-key, anthropic-version 2023-06-01, and
//     anthropic-dangerous-direct-browser-access: true -- Anthropic's own switch for a browser calling it directly);
//   • the models each key can use: their /v1/models (asked, never a list baked in here: models come and go, and a
//     key may not be entitled to all of them).
// As Joshua's GameDev Console does it -- but its keys sit in localStorage, and here they're NOT: every request goes
// through ai/keys.ts keyedFetch, which adds the key in memory and sends with the fetch it captured as the page opened.
// This file never sees a key.
//
// Every failure is an AiError in plain words ("The key was refused…", "OpenAI took longer than 120 s…"), redacted
// (keys.ts redact) before anyone sees it. A reply is TEXT handed back: reading it is ai/answer.ts's, and nothing in ai/
// ever runs it.
// ------------------------------------------------------------
import { AiError, PROVIDER_NAME, PROVIDER_ORIGIN, keyedFetch, redact, type Provider } from './keys';

export { AiError, type AiErrorKind } from './keys';

/** How long an answer may take, in ms. GAME TUNING: a big BUILD answer from a slow model takes a minute and more. */
export const AI_TIMEOUT_MS = 120_000;
/** How long the list of models may take, in ms. GAME TUNING. */
export const MODELS_TIMEOUT_MS = 20_000;
/**
 * The longest answer asked of Claude, in tokens. GAME TUNING: a BUILD answer of a few dozen changes and a mechanic is
 * well under it; GameDev Console found 4096 cut whole files off mid-way. (OpenAI is sent no limit: its reasoning models
 * refuse max_tokens, and leaving it out works on every model.)
 */
export const CLAUDE_MAX_TOKENS = 8192;
/** OpenAI's model when none is chosen: cheap, and long available. GAME TUNING. */
export const OPENAI_FALLBACK_MODEL = 'gpt-4o-mini';

// (captured as this module loads, like keys.ts's fetch: a game that replaced JSON.parse can't change what's read)
const parse = JSON.parse;
const toJson = JSON.stringify;

/** What's asked of a provider: its instructions (system), the message, and which model. */
export interface AskText {
  system: string;
  user: string;
  /** The model's id (left out: OpenAI's fallback; Claude's newest Sonnet from its list). */
  model?: string;
  /** In ms (left out: AI_TIMEOUT_MS). */
  timeoutMs?: number;
  /** OpenAI: the instructions put at the top of the message instead of as a system message (its reasoning models
   *  don't all take the system role -- GameDev Console's master step does this). */
  inlineSystem?: boolean;
}

/** A provider's error body read: its message and code, when it's JSON. */
function errorOf(raw: string): { message: string; code: string } {
  let message = (raw || '').trim().slice(0, 300);
  let code = '';
  try {
    const e = (parse(raw) as { error?: { message?: unknown; code?: unknown; type?: unknown } }).error ?? {};
    if (typeof e.message === 'string') message = e.message.slice(0, 300);
    code = String(e.code ?? e.type ?? '');
  } catch { /* (not JSON: its text, cut short) */ }
  return { message, code };
}

/**
 * ❌ A provider's refusal in plain words: what it means and what to do. Redacted (a provider may echo part of the key
 * back: "Incorrect API key provided: sk-…").
 */
export function explainHttp(provider: Provider, status: number, raw: string, model?: string): string {
  const name = PROVIDER_NAME[provider];
  // (hidden first, before anything else reads it: a provider's error can echo the key)
  const { message, code } = errorOf(redact(raw));
  const said = message ? ` (${name} said: “${message}”)` : '';
  let words: string;
  if (status === 401 || code === 'invalid_api_key' || code === 'authentication_error') words = `${name} refused the key. Check it was pasted whole: Forget it, then paste it again.`;
  else if (code === 'insufficient_quota') words = `That ${name} key works, but its account has no credit left. ${provider === 'openai' ? 'OpenAI spends from credit bought ahead (a saved card isn’t a balance): add some under Billing.' : 'Add some in the provider’s billing settings.'}`;
  else if (status === 403 || code === 'permission_error') words = `That ${name} key isn’t allowed to use ${model ? `the model “${model}”` : 'this'}.`;
  else if (status === 404 || code === 'model_not_found' || code === 'not_found_error') words = `That ${name} key can’t use ${model ? `the model “${model}”` : 'that model'}: press Load models and pick one from the list.`;
  else if (status === 429 || code === 'rate_limit_error') words = `${name} says too many requests just now: wait a moment and ask again.`;
  else if (status === 413 || code === 'request_too_large') words = `The question was too big for ${name}: ask about less of the game at once.`;
  else if (status === 529 || code === 'overloaded_error' || status >= 500) words = `${name} is having trouble right now (busy or down): try again in a minute.`;
  else if (status === 400) words = `${name} couldn’t take the request.`;
  else words = `${name} answered ${status}.`;
  return redact(`${words}${said}`);
}

/** A failed reply as an AiError (and said, redacted, in the console for whoever's debugging). */
function failed(provider: Provider, status: number, raw: string, model?: string): AiError {
  const e = new AiError('http', explainHttp(provider, status, raw, model), status);
  console.warn('🤖 Forge AI:', redact(e.message));
  return e;
}

/** A reply's JSON (or an AiError saying it wasn't). */
function readJson(provider: Provider, text: string): Record<string, unknown> {
  try {
    const v = parse(text);
    if (v && typeof v === 'object') return v as Record<string, unknown>;
  } catch { /* (said below) */ }
  throw new AiError('empty', `${PROVIDER_NAME[provider]} sent back something that isn’t an answer.`);
}

/** 💬 Ask OpenAI (chat completions). Resolves to the answer's text; rejects with an AiError in plain words. */
export async function callOpenAI(a: AskText): Promise<string> {
  const model = a.model?.trim() || OPENAI_FALLBACK_MODEL;
  const messages = a.inlineSystem
    ? [{ role: 'user', content: `${a.system}\n\n---\n\n${a.user}` }]
    : [{ role: 'system', content: a.system }, { role: 'user', content: a.user }];
  const res = await keyedFetch('openai', `${PROVIDER_ORIGIN.openai}chat/completions`, { method: 'POST', body: toJson({ model, messages }), timeoutMs: a.timeoutMs ?? AI_TIMEOUT_MS });
  if (!res.ok) throw failed('openai', res.status, res.text, model);
  const data = readJson('openai', res.text) as { choices?: { message?: { content?: unknown; refusal?: unknown }; finish_reason?: unknown }[] };
  const choice = data.choices?.[0];
  const msg = choice?.message;
  if (typeof msg?.refusal === 'string' && msg.refusal) throw new AiError('empty', `OpenAI wouldn’t answer that: ${msg.refusal}`);
  const c = msg?.content;
  const text = typeof c === 'string' ? c
    : Array.isArray(c) ? c.map((x) => (x && typeof x === 'object' && typeof (x as { text?: unknown }).text === 'string' ? (x as { text: string }).text : '')).join('')
    : '';
  if (!text.trim()) throw new AiError('empty', `OpenAI sent an empty answer${choice?.finish_reason === 'length' ? ' (it ran out of room)' : ''}.`);
  return text;
}

/** 💬 Ask Claude (messages). Resolves to the answer's text (its text parts joined); rejects with an AiError. */
export async function callClaude(a: AskText): Promise<string> {
  const model = a.model?.trim() || pickClaudeModel(await loadModels('claude'));
  if (!model) throw new AiError('empty', 'There’s no Claude model to use: press Load models in 🤖 Forge AI and pick one.');
  // (its instructions marked for Anthropic's prompt cache: the same reference goes with every question, and a cached
  // one costs the maker a tenth as much)
  const system = [{ type: 'text', text: a.system, cache_control: { type: 'ephemeral' } }];
  const body = toJson({ model, max_tokens: CLAUDE_MAX_TOKENS, system, messages: [{ role: 'user', content: a.user }] });
  const res = await keyedFetch('claude', `${PROVIDER_ORIGIN.claude}messages`, { method: 'POST', body, timeoutMs: a.timeoutMs ?? AI_TIMEOUT_MS });
  if (!res.ok) throw failed('claude', res.status, res.text, model);
  const data = readJson('claude', res.text) as { content?: { type?: unknown; text?: unknown }[]; stop_reason?: unknown };
  // (thinking parts can come before the text on newer models: only the text is the answer)
  const text = (Array.isArray(data.content) ? data.content : []).filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text as string).join('');
  if (!text.trim()) throw new AiError('empty', `Claude sent an empty answer${data.stop_reason ? ` (it stopped: ${String(data.stop_reason)})` : ''}.`);
  return text;
}

/** 💬 Ask a provider. */
export function callProvider(provider: Provider, a: AskText): Promise<string> {
  return provider === 'openai' ? callOpenAI(a) : callClaude(a);
}

/** OpenAI's /v1/models lists everything a key can touch -- embeddings, speech, pictures: only chat models are offered. */
const CHAT_MODEL = /^(gpt-|o\d|chatgpt-)/i;
const NOT_CHAT = /(embed|tts|whisper|dall-e|audio|realtime|moderation|image|transcribe|instruct|davinci|babbage|search)/i;

/**
 * 📋 The models a key can use, newest first, from the provider itself (OpenAI's chat models only). Rejects with an
 * AiError in plain words.
 */
export async function loadModels(provider: Provider, timeoutMs = MODELS_TIMEOUT_MS): Promise<string[]> {
  const url = provider === 'openai' ? `${PROVIDER_ORIGIN.openai}models` : `${PROVIDER_ORIGIN.claude}models?limit=100`;
  const res = await keyedFetch(provider, url, { method: 'GET', timeoutMs });
  if (!res.ok) throw failed(provider, res.status, res.text);
  const data = readJson(provider, res.text) as { data?: { id?: unknown; created?: unknown }[] };
  const list = (Array.isArray(data.data) ? data.data : []).filter((m) => m && typeof m.id === 'string') as { id: string; created?: unknown }[];
  if (provider === 'openai') {
    return list.filter((m) => CHAT_MODEL.test(m.id) && !NOT_CHAT.test(m.id))
      .sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0))
      .map((m) => m.id);
  }
  // (Claude's list is newest first already, and every one is a chat model)
  return list.map((m) => m.id);
}

/** Claude's model when none is chosen: the newest Sonnet in its list (a good, quick all-rounder), or its newest. */
export function pickClaudeModel(ids: string[]): string {
  return ids.find((id) => /sonnet/i.test(id)) ?? ids[0] ?? '';
}
