const origin = 'https://aihub.top';
// Platforms the plugin has shipped with. Keeping this list separate from the
// runtime registry lets older settings keep their exact meaning: a stored
// platforms list that differs from this default stays a deliberate selection.
export const PLATFORMS = Object.freeze(['openai', 'deepseek', 'zhipu', 'kimi', 'grok', 'gemini']);
// AIHub's own platform enum, plus the shapes it has already used publicly.
// These are only defaults; any safe id from a group row is accepted at runtime
// so an upstream addition does not need a plugin release to appear.
export const KNOWN_PLATFORMS = Object.freeze([
  ...PLATFORMS, 'anthropic', 'claude', 'antigravity', 'minimax', 'opencode-go', 'typesafe', 'commandcode', 'cline',
]);
const PLATFORM_ID = /^[a-z][a-z0-9._-]{0,31}$/;
export const platformId = value => typeof value === 'string' && PLATFORM_ID.test(value);
// `unknown` is not a platform: it means the upstream did not say, and treating
// it as one would silently mix unrelated groups into a single routing bucket.
export const validPlatform = value => platformId(value) && value !== 'unknown' && value !== 'default';

// Platforms with one fixed wire protocol. Everything else is inferred from the
// model id; this is what lets Anthropic model aliases route through /v1/messages
// even when the platform id itself is new.
const FIXED_PROTOCOLS = Object.freeze({ anthropic: 'anthropic', claude: 'anthropic' });
const OPENAI_COMPATIBLE = new Set([
  'openai', 'deepseek', 'zhipu', 'kimi', 'grok', 'minimax', 'opencode-go', 'commandcode', 'cline',
]);

export function platformProtocol(platform, modelId = '', fallback = 'responses') {
  const fixed = FIXED_PROTOCOLS[platform];
  if (fixed) return fixed;
  if (platform === 'gemini') return fallback === 'gemini' ? 'gemini' : 'responses';
  if (platform === 'antigravity') return /^claude/i.test(modelId) ? 'anthropic' : 'gemini';
  if (OPENAI_COMPATIBLE.has(platform)) return fallback === 'chat' ? 'chat' : 'responses';
  if (/^claude/i.test(modelId)) return 'anthropic';
  if (/^gemini/i.test(modelId)) return 'gemini';
  return fallback === 'chat' ? 'chat' : 'responses';
}

export const protocolBase = api => `${origin}/${api === 'gemini' ? 'v1beta' : 'v1'}`;
export const protocolNpm = api => api === 'anthropic' ? '@ai-sdk/anthropic'
  : api === 'gemini' ? '@ai-sdk/google'
    : api === 'chat' ? '@ai-sdk/openai-compatible' : '@ai-sdk/openai';
// AIHub publishes OpenAI ids bare and namespaces every other platform. Cards and
// group listings sometimes carry that namespace too, so strip it first: adding it
// twice would produce an id no descriptor can parse back.
export const publicModelId = (platform, id, bare = false) => {
  const model = bareModelId(id);
  return bare || platform === 'openai' ? model : `${platform}::${model}`;
};
// Magpie renders `platform::model` as `platform:model` in its provider dialog and
// may forward either shape back, so accept both and keep the bare model id.
export const splitModelId = value => {
  const text = String(value);
  const at = text.indexOf('::');
  if (at > 0) return [text.slice(0, at), text.slice(at + 2)];
  const colon = text.indexOf(':');
  if (colon > 0 && KNOWN_PLATFORMS.includes(text.slice(0, colon))) return [text.slice(0, colon), text.slice(colon + 1)];
  return [undefined, text];
};
export const bareModelId = value => splitModelId(value)[1];
export function modelDescriptor(value, defaultApi = 'responses') {
  const row = typeof value === 'string' ? { id: value } : value;
  if (!row || typeof row.id !== 'string') throw new Error('Invalid model id');
  if (row.id.split('::').length > 2) throw new Error('Invalid model namespace');
  const prefixed = row.platform && row.id.startsWith(`${row.platform}:`) && !row.id.startsWith(`${row.platform}::`)
    ? row.id.slice(row.platform.length + 1) : undefined;
  const [namespace, bare] = splitModelId(prefixed ?? row.id);
  const platform = row.platform ?? namespace ?? 'openai';
  const modelId = prefixed ?? bare;
  if (!validPlatform(platform) || (namespace && namespace !== platform)) throw new Error('Invalid model platform');
  if (!/^[A-Za-z0-9_./:@+-]{1,160}$/.test(modelId)) throw new Error('Invalid model id');
  const api = row.api ?? platformProtocol(platform, modelId, defaultApi);
  if (!['responses', 'chat', 'gemini', 'anthropic'].includes(api)) throw new Error('Unsupported platform protocol');
  if (api === 'gemini' && OPENAI_COMPATIBLE.has(platform)) throw new Error('Unsupported platform protocol');
  if (platform === 'gemini' && api === 'chat') throw new Error('Unsupported platform protocol');
  if (api === 'anthropic' && platform === 'gemini') throw new Error('Unsupported platform protocol');
  if (FIXED_PROTOCOLS[platform] && api !== FIXED_PROTOCOLS[platform]) throw new Error('Unsupported platform protocol');
  return { ...row, id: publicModelId(platform, modelId), modelId, platform, api };
}
