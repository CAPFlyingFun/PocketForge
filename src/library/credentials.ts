// library/credentials.ts
// ------------------------------------------------------------
// 🔑 KEYS NEVER TRAVEL IN PACKS: whatever comes into My Library (an import, a save) and whatever goes out of it (an
// export) is cleared of anything that looks like a credential, at any depth:
//   • a field NAMED like one -- apiKey, api_key, OPENAI_API_KEY, clientSecret, password, accessToken, token,
//     authorization, privateKey, credentials… -- whatever it holds;
//   • a field whose TEXT looks like one -- an API key's own shape (sk-…, sk-ant-…, ghp_…, AKIA…, AIza…, xoxb-…,
//     a JWT, "Bearer …", a PEM private key) -- whatever it's called. (In a list, the text is emptied: the list keeps
//     its shape.)
// A field called just `key` is NOT taken out for its name: a mechanic's parameter has one ({ key: 'amount' }, what
// {amount} is filled from), and so does a block that reads the keyboard ({ key: 'space' }). It goes only when its
// text looks like a credential.
// What's taken out is said (its place, as a path) so the screen can tell the maker. Pure: what's given is never changed.
// ------------------------------------------------------------

/** Words that make a field's name a credential's, wherever they are in it ("myApiKey", "client_secret"). */
const NAME_PARTS = ['apikey', 'password', 'passwd', 'passphrase', 'secret', 'credential', 'authorization', 'privatekey', 'accesskey', 'secretkey', 'sessionkey', 'authkey', 'clientkey', 'licensekey', 'signingkey', 'masterkey'];
/** Whole words that do ("accessToken", "token", "bearer"). */
const NAME_WORDS = new Set(['token', 'bearer', 'jwt', 'pat', 'auth']);
/** "<provider>Key": an AI's or a service's key ("openaiKey", "ANTHROPIC_KEY"). */
const PROVIDERS = new Set(['api', 'openai', 'anthropic', 'claude', 'gemini', 'google', 'github', 'gitlab', 'stripe', 'aws', 'azure', 'firebase', 'supabase', 'mistral', 'groq', 'cohere', 'huggingface', 'hf', 'replicate', 'elevenlabs', 'meshy', 'deepseek', 'xai', 'perplexity', 'together', 'fireworks', 'pinecone']);

/** A field's name as its words: "OPENAI_API_KEY" → openai api key; "clientSecret" → client secret; "APIKey" → api key. */
function nameWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Is this a credential's name? (A field called just "key" or "keys" isn't: see the top.) */
export function credentialName(name: string): boolean {
  const words = nameWords(name);
  if (!words.length) return false;
  const joined = words.join('');
  if (NAME_PARTS.some((p) => joined.includes(p))) return true;
  if (words.some((w) => NAME_WORDS.has(w))) return true;
  const last = words[words.length - 1];
  return words.length >= 2 && (last === 'key' || last === 'keys') && PROVIDERS.has(words[words.length - 2]);
}

/** The shapes of credentials' own text (well-known prefixes, so ordinary words and code never match). */
const SECRET_TEXT: RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{10,}/, // Anthropic
  /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/, // OpenAI and the like
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/, // Stripe
  /\bgh[pousr]_[A-Za-z0-9]{30,}/, // GitHub
  /\bgithub_pat_[A-Za-z0-9_]{30,}/,
  /\bglpat-[A-Za-z0-9_-]{20,}/, // GitLab
  /\bAKIA[0-9A-Z]{16}\b/, // AWS
  /\bAIza[0-9A-Za-z_-]{35}/, // Google
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/, // Slack
  /\bhf_[A-Za-z0-9]{30,}/, // Hugging Face
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, // a JWT
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

/** Does this text look like a credential? */
export function secretText(v: unknown): boolean {
  return typeof v === 'string' && v.length >= 16 && SECRET_TEXT.some((re) => re.test(v));
}

export interface Scrubbed<T> {
  /** A copy without them (the very object given when there were none). */
  clean: T;
  /** Where each one was, as a path ("makes.events[0].actions[1].args.apiKey"). */
  dropped: string[];
}

/** `x` without anything that looks like a credential (see the top). */
export function scrubCredentials<T>(x: T): Scrubbed<T> {
  const dropped: string[] = [];
  const walk = (v: unknown, path: string): unknown => {
    if (Array.isArray(v)) {
      let changed = false;
      const out = v.map((e, i) => {
        const at = `${path}[${i}]`;
        if (secretText(e)) { dropped.push(at); changed = true; return ''; }
        const w = walk(e, at);
        if (w !== e) changed = true;
        return w;
      });
      return changed ? out : v;
    }
    if (v && typeof v === 'object') {
      let changed = false;
      const out: Record<string, unknown> = {};
      for (const [k, e] of Object.entries(v as Record<string, unknown>)) {
        const at = path ? `${path}.${k}` : k;
        if (credentialName(k) || secretText(e)) { dropped.push(at); changed = true; continue; }
        const w = walk(e, at);
        if (w !== e) changed = true;
        out[k] = w;
      }
      return changed ? out : v;
    }
    return v;
  };
  const clean = walk(x, '') as T;
  return { clean, dropped };
}

/** The last part of a path, for words: "makes.events[0].args.apiKey" → apiKey; "phrases[2]" → phrases. */
export function fieldOf(path: string): string {
  const last = path.split('.').pop() ?? path;
  return last.replace(/\[\d+\]$/, '') || last;
}
