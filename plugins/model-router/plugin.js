'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Built-in providers from WhaleGirl 4.3, plus the Gemini OpenAI-compatible API.
const CHANNELS = {
  DeepSeek: ['deepseek', 'https://api.deepseek.com', 'deepseek-flash'],
  Gemini: ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-4-hydrogen'],
  '智谱 GLM': ['zhipu', 'https://open.bigmodel.cn/api/paas/v4', 'glm-4.7-flash'],
  '硅基流动': ['siliconflow', 'https://api.siliconflow.cn/v1', 'deepseek-ai/DeepSeek-V4.1-Flash'],
  '通义千问': ['qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.8-flash'],
  '豆包': ['doubao', 'https://ark.cn-beijing.volces.com/api/v3', 'doubao-seed-1-8-251228'],
  '天津大学': ['tju', 'https://ai.tju.edu.cn/api/v3', 'tju-llm'],
  Ollama: ['ollama', 'http://127.0.0.1:11434/v1', 'qwen3:8b'],
  'OpenCode Go': ['opencode', 'https://opencode.ai/inference/go/openai/v1', 'deepseek-v4.1-flash'],
  '自定义': ['custom', '', ''],
};

const LIGHT_SYSTEM = 'Reply briefly and naturally in the user’s language. Answer only this message. Do not claim access to chat history, external tools or files.';
const SMALL_TALK = /^(?:你好吗|你在吗|你好|您好|嗨|哈[喽啰]|早上好|早安|午安|晚上好|晚安|谢[谢啦]|多谢|再见|拜拜|辛苦了|周末愉快|新年快乐|生日快乐|hi|hey|hello|good (?:morning|afternoon|evening|night)|thanks|thank you|bye)[呀啊啦喔哦呢吧]*$/iu;
const SIMPLE_REQUEST = /^(?:给我讲(?:个|一个)(?:冷)?笑话|讲(?:个|一个)(?:冷)?笑话|讲(?:个|一个)脑筋急转弯|说(?:句|一句)(?:祝福|鼓励)(?:的话)?|tell me a joke)$/iu;
const SHORT_TRANSLATION = /^(?:把\s*[a-z]{1,24}(?: [a-z]{1,24}){0,2}\s*翻译?(?:成|为)中文|[a-z]{1,24}(?: [a-z]{1,24}){0,2}\s*(?:的)?中文怎么说)$/iu;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const UNSAFE_TEXT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]|[@＠][\s\u200B-\u200D\u2060\uFEFF]*(?:所有人|全体成员|all)(?![\p{L}\p{N}.])/iu;
const MAX_RESPONSE_BYTES = 256 * 1024;
const ROUTING_CONTEXT_FILE = 'routing-context.json';
const ROUTING_CONTEXT_LIMIT = 128;
const ROUTING_CONTEXT_TTL = 20_000;

function text(value, maxLength) {
  return typeof value === 'string' && value.length <= maxLength ? value.trim() : '';
}

function integer(value, min, max, fallback) {
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

function endpoint(baseUrl) {
  try {
    const url = new URL(baseUrl);
    const localHttp = url.protocol === 'http:' && LOOPBACK.has(url.hostname);
    if ((!localHttp && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash
      || /%(?:2f|5c)/i.test(url.pathname)) return null;
    if (LOOPBACK.has(url.hostname) && (url.port === '8787' || /^\/api(?:\/|$)/i.test(url.pathname))) return null;
    const pathname = url.pathname.replace(/\/+$/, '');
    if (!pathname.endsWith('/chat/completions')) url.pathname = pathname + '/chat/completions';
    return url;
  } catch {
    return null;
  }
}

function profile(settings) {
  const channel = settings.channel;
  if (typeof channel !== 'string' || !Object.hasOwn(CHANNELS, channel)) return null;
  const [id, defaultUrl, defaultModel] = CHANNELS[channel];
  const values = settings[id] || {};
  const overridableUrl = id === 'ollama' || id === 'custom';
  const url = endpoint((overridableUrl ? text(values.baseUrl, 500) : '') || defaultUrl);
  const model = text(values.model, 160) || defaultModel;
  const apiKey = text(values.apiKey, 512);
  const needsKey = !LOOPBACK.has(url?.hostname) || (id !== 'ollama' && id !== 'custom');
  if (!url || !model || (needsKey && !apiKey) || (apiKey && !/^[\x21-\x7E]+$/u.test(apiKey))) return null;
  return { id, channel, url, model, apiKey };
}


// 旧版路由规则保留在安装包中，渠道、短句阈值及历史条数沿用原含义。
const legacyRouting = (() => {
const { randomUUID } = require('node:crypto');
const OPENCODE_SESSION = 'whale-model-router-' + randomUUID();
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal|[a-z0-9-]+\.local|(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3})$/i;

// Channel defaults from WhaleGirl 4.2.1. The market plugin runs independently of host files.
const PROVIDERS = {
  gemini: {"baseUrl":"https://generativelanguage.googleapis.com/v1beta/openai","model":"gemini-4-hydrogen","needsKey":true},
  deepseek: {"baseUrl":"https://api.deepseek.com","model":"deepseek-flash","needsKey":true},
  zhipu: {"baseUrl":"https://open.bigmodel.cn/api/paas/v4","model":"glm-4.7-flash","needsKey":true},
  siliconflow: {"baseUrl":"https://api.siliconflow.cn/v1","model":"deepseek-ai/DeepSeek-V4.1-Flash","needsKey":true},
  qwen: {"baseUrl":"https://dashscope.aliyuncs.com/compatible-mode/v1","model":"qwen3.8-flash","needsKey":true},
  doubao: {"baseUrl":"https://ark.cn-beijing.volces.com/api/v3","model":"doubao-seed-1-8-251228","needsKey":true},
  tju: {"baseUrl":"https://ai.tju.edu.cn/api/v3","model":"tju-llm","needsKey":true},
  ollama: {"baseUrl":"http://127.0.0.1:11434/v1","model":"qwen3:8b","needsKey":false},
  custom: {"baseUrl":"","model":"","needsKey":true},
  opencode: {"baseUrl":"https://opencode.ai/inference/go/openai/v1","model":"deepseek-v4.1-flash","needsKey":true},
};

const DEFAULT_SYSTEM = 'You are a concise chat assistant. Reply in the same language as the user. Keep casual conversation natural and brief. Do not claim to have searched the web or accessed files.';
const COMPLEX = /解释|分析|比较|对比|总结|归纳|计划|方案|步骤|教程|建议|推荐|为什么|原理|详细|证明|推导|代码|编程|算法|数学|公式|计算|算式|研究|论文|报告|翻译.*(合同|论文)|法律|合同|医疗|药物|症状|诊断|投资|股票|税务|新闻|天气|汇率|价格|股价|比分|最新|目前|现在|今天|明天|昨天|实时|搜索|查一下|查找|联网|网页|图片|照片|视频|语音|文件|附件|截图|表格|文档|链接|http[s]?:\/\/|```|~~~|[+*\/=<>]{1,}/iu;
const BAD_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
const MENTION_ALL = /[@＠][\s\u200B-\u200D\u2060\uFEFF]*(?:所有人|全体成员|all)(?![\p{L}\p{N}.])/iu;
const MAX_RESPONSE_BYTES = 1024 * 1024;

function setting(ctx, key, fallback) {
  const value = ctx && ctx.settings && ctx.settings[key];
  return value === undefined || value === null ? fallback : value;
}
function boolSetting(ctx, key, fallback) {
  const value = setting(ctx, key, fallback);
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return /^(?:true|1|yes|on)$/i.test(value.trim());
  return fallback;
}
function boundedNumber(ctx, key, fallback, min, max) {
  const value = setting(ctx, key, fallback);
  const number = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.floor(number))) : fallback;
}
function parseChannels(raw) {
  try {
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(list)) return [];
    return list.filter((item) => item && typeof item === 'object'
      && /^[a-z0-9_-]{1,40}$/i.test(String(item.id || ''))
      && (item.provider === undefined || typeof item.provider === 'string'));
  } catch { return []; }
}
function targetUrl(raw) {
  const address = raw.trim();
  const host = address.match(/^(\[[^\]]+\]|[^:/?#]+)(?::\d+)?(?:[/?#]|$)/)?.[1];
  const base = new URL(LOCAL_HOST.test(host || '') ? 'http://' + address : address);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && LOCAL_HOST.test(base.hostname)))
    throw Error('unsupported_protocol');
  if (base.username || base.password || base.search || base.hash) throw Error('invalid_endpoint');
  const path = base.pathname.replace(/\/+$/, '');
  base.pathname = /\/chat\/completions$/.test(path) ? path : path + '/chat/completions';
  return base;
}
function resolveChannel(item) {
  const provider = item.provider || (Object.hasOwn(PROVIDERS, item.id) ? item.id : 'custom');
  if (!Object.hasOwn(PROVIDERS, provider)) return null;
  const preset = PROVIDERS[provider];
  if (['baseUrl', 'model', 'apiKey'].some(key => item[key] !== undefined && typeof item[key] !== 'string')) return null;
  const model = item.model?.trim() || preset.model;
  if (!model) return null;
  const url = targetUrl(item.baseUrl?.trim() || preset.baseUrl);
  const apiKey = item.apiKey?.trim();
  if (!apiKey && preset.needsKey && !LOCAL_HOST.test(url.hostname)) return null;
  return { url, model, apiKey };
}
function requestOptions(profile, messages, signal) {
  const { url, model, apiKey } = profile;
  const headers = { 'content-type': 'application/json' };
  if (apiKey) headers.authorization = 'Bearer ' + apiKey;
  if (/(^|\.)opencode\.ai$/i.test(url.hostname)) {
    headers['x-opencode-session'] = OPENCODE_SESSION;
    headers['user-agent'] = 'whale-model-router/1.1.0';
  }
  const payload = { model, messages };
  if (/^(?:gpt-5|gpt5|o[134](?:-|$)|chatgpt)/i.test(model)) {
    payload.max_completion_tokens = 2048;
  } else {
    payload.max_tokens = 700;
    payload.temperature = 0.35;
    if (url.hostname === 'api.deepseek.com') payload.thinking = { type: 'disabled' };
    if (url.hostname === 'generativelanguage.googleapis.com' && /^gemini-/i.test(model)) {
      payload.reasoning_effort = 'low';
      payload.max_tokens = 2048;
    }
  }
  return { method: 'POST', redirect: 'error', headers, body: JSON.stringify(payload), signal };
}
function isSimple(text, maxChars) {
  const value = String(text || '').trim();
  if (!value || Array.from(value).length > maxChars || /[\r\n]/u.test(value) || BAD_CONTROL.test(value)) return false;
  if (COMPLEX.test(value)) return false;
  if (/^\s*(?:\/|!|#)/u.test(value)) return false;
  return true;
}
function recentTurns(history, current, count) {
  const turns = count && Array.isArray(history) ? history
    .filter((item) => item && ['user', 'assistant'].includes(item.role) && typeof item.text === 'string' && item.text.trim())
    .map((item) => ({ role: item.role, content: item.text.trim().slice(0, 1200) })) : [];
  if (turns.length && turns[turns.length - 1].role === 'user' && turns[turns.length - 1].content === current)
    turns.pop();
  return [...(count ? turns.slice(-count) : []), { role: 'user', content: current }];
}
async function ask(channel, messages, timeoutMs, signal) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    const profile = resolveChannel(channel);
    if (!profile) return '';
    const options = requestOptions(profile, messages, controller.signal);
    const { url } = profile;
    let response = await fetch(url.href, options);
    if (response.status === 404 && LOCAL_HOST.test(url.hostname)) {
      await response.body?.cancel();
      const path = url.pathname;
      url.pathname = path.endsWith('/v1/chat/completions')
        ? path.replace(/\/v1\/chat\/completions$/, '/chat/completions')
        : path.replace(/\/chat\/completions$/, '/v1/chat/completions');
      response = await fetch(url.href, options);
    }
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES) {
      await response.body?.cancel();
      return '';
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_RESPONSE_BYTES) return '';
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
    const content = data && data.choices && data.choices[0] && data.choices[0].message
      && data.choices[0].message.content;
    const text = Array.isArray(content) ? content.map((part) => typeof part?.text === 'string' ? part.text : '').join('') : content;
    if (typeof text !== 'string') return '';
    const answer = text.trim();
    if (!answer || answer.length > 16000 || BAD_CONTROL.test(answer) || MENTION_ALL.test(answer)) return '';
    return answer;
  } catch { return ''; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}


  function plan(ctx) {
    if (!ctx || !boolSetting(ctx, 'enabled', true) || ctx.text !== undefined || ctx.search?.text || ctx.webText) return null;
    const message = ctx.message || {};
    const current = typeof message.text === 'string' ? message.text.trim() : '';
    const maxChars = boundedNumber(ctx, 'simpleMaxChars', 180, 20, 1000);
    if (!isSimple(current, maxChars)) return null;
    const profiles = parseChannels(setting(ctx, 'channels', setting(ctx, 'channelsJson', [])));
    const chosen = String(setting(ctx, 'simpleChannelId', 'deepseek')).trim();
    const profile = profiles.find((item) => item.id === chosen);
    if (!profile) return null;
    const timeoutMs = boundedNumber(ctx, 'timeoutSeconds', 12, 1, 18) * 1000;
    const historyLimit = boundedNumber(ctx, 'historyLimit', 0, 0, 5);
    const prompt = setting(ctx, 'fallbackSystemPrompt', DEFAULT_SYSTEM);
    const system = typeof prompt === 'string' && prompt.trim() ? prompt.trim().slice(0, 2000) : DEFAULT_SYSTEM;
    const messages = [{ role: 'system', content: system }, ...recentTurns(ctx.history, current, historyLimit)];

    return { profile, current, timeoutMs, messages };
  }
  return { plan, ask, targetUrl };
})();

function legacyPlan(input, settings) {
  if (settings.lightRouting === false) return { reason: 'routing_disabled' };
  if (settings.includeGroups === false && input.message?.chatType === 'group') return { reason: 'chat_scope' };
  let values = settings;
  let label = settings.simpleChannelId || 'deepseek';
  if (settings.channels === undefined && settings.channelsJson === undefined) {
    const selected = settings.channel || 'DeepSeek';
    const preset = CHANNELS[selected];
    if (!preset) return { reason: 'channel_incomplete' };
    const [id, baseUrl, model] = preset;
    const config = settings[id] || {};
    label = selected;
    values = { ...settings, channels: [{ ...config, id, provider: id,
      baseUrl: config.baseUrl || baseUrl, model: config.model || model }], simpleChannelId: id };
  }
  let plan;
  try { plan = legacyRouting.plan({ ...input, settings: values,
    history: (input.turns || []).map(turn => ({ role: turn.role, text: turn.content })) }); }
  catch { return { reason: 'channel_incomplete' }; }
  return plan ? { reason: 'simple', current: plan.current,
    target: { ...plan.profile, channel: label }, legacy: plan } : { reason: 'complex_or_uncertain' };
}
function planRoute(input, settings) {
  if (settings.enabled === false) return { reason: 'routing_disabled' };
  if (settings.routingPolicy !== 'conservative') return legacyPlan(input, settings);
  if (settings.lightRouting !== true) return { reason: 'routing_disabled' };
  if (input.message?.chatType !== 'private'
    && !(input.message?.chatType === 'group' && settings.includeGroups === true)) {
    return { reason: 'chat_scope' };
  }
  const current = text(input.message.text, 16000);
  if (!current || /[\r\n]/u.test(current) || input.message.replyToBot
    || [...current].length > integer(settings.simpleMaxChars, 2, 120, 60)) {
    return { reason: 'context_or_length' };
  }
  const clean = current.replace(/[.!?。！？～~]+$/u, '').trimEnd();
  if (!SMALL_TALK.test(clean) && !SIMPLE_REQUEST.test(clean) && !SHORT_TRANSLATION.test(clean)) {
    return { reason: 'complex_or_uncertain' };
  }
  const target = profile(settings);
  if (!target) return { reason: 'channel_incomplete' };
  return { reason: 'simple', target, current };
}

function requestPayload(target, current) {
  const payload = {
    model: target.model,
    stream: false,
    messages: [{ role: 'system', content: LIGHT_SYSTEM }, { role: 'user', content: current }],
  };
  if (target.id === 'gemini') {
    payload.reasoning_effort = 'low';
    payload.max_tokens = 1024;
  } else if (/^(?:gpt-5|o[134](?:-|$))/i.test(target.model)) {
    payload.max_completion_tokens = 1024;
  } else {
    payload.max_tokens = 384;
    if (target.id === 'deepseek') payload.thinking = { type: 'disabled' };
  }
  return payload;
}

async function readResponse(response) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } finally {
    reader.releaseLock();
  }
}

async function askLight(target, current, timeoutMs, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    const headers = { 'content-type': 'application/json' };
    if (target.apiKey) headers.authorization = 'Bearer ' + target.apiKey;
    if (target.id === 'opencode') {
      headers['x-opencode-session'] = 'whale-model-router-' + randomUUID();
      headers['user-agent'] = 'whale-model-router/2.0.0';
    }
    const response = await fetch(target.url, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(requestPayload(target, current)),
      signal: controller.signal,
    });
    const data = await readResponse(response);
    controller.signal.throwIfAborted();
    const choice = data?.choices?.[0];
    const errorCode = String(data?.error?.code || data?.error?.type || '');
    if (choice?.message?.refusal || choice?.finish_reason === 'content_filter'
      || /content.?filter|content.?policy|safety|moderation/i.test(errorCode)) {
      return '这个请求未能通过所选模型的内容审核。';
    }
    if (!response.ok || choice?.finish_reason === 'length' || choice?.message?.tool_calls?.length) return '';
    const answer = text(choice?.message?.content, 16000);
    return UNSAFE_TEXT.test(answer) ? '' : answer;
  } catch {
    signal.throwIfAborted();
    return '';
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

async function askMain() {
  return { action: 'pass' };
}

const FAQ_FILE = 'faq-knowledge.json';
const FAQ_IMPORT_FILE = 'faq-import.csv';
const FAQ_CSV_LIMIT = 512 * 1024;
const FAQ_ENTRY_LIMIT = 2000;
const FAQ_MENU_LIMIT = 3;
const FAQ_PENDING_LIMIT = 200;
const FAQ_IMPORT_TTL = 10 * 60 * 1000;
const FAQ_DRAFT = 'faq-pending.json';
const FAQ_LEGACY_IMPORT = 'faq-import.json';
const FAQ_MENU_FILE = 'faq-menus.json';
const MAX_MEMORY_BYTES = 4 * 1024 * 1024;
const ID_FORMAT = /^[a-z0-9_-]{1,40}$/i;

const FAQ_COLUMNS = [
  ['id', '编号'],
  ['question', '标准问题'],
  ['aliases', '相似问法'],
  ['keywords', '关键词'],
  ['answer', '预设答案'],
];

function faqError(message) {
  return Object.assign(new Error(message), { faqMessage: message });
}

function faqActive(settings, message) {
  return settings?.replyMode === 'faq' && message?.chatType === 'private';
}

function normalizeFaq(value) {
  return String(value).normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
}

function faqText(value, max, singleLine = false) {
  if (typeof value !== 'string' || UNSAFE_TEXT.test(value)) return '';
  const text = value.trim();
  return Array.from(text).length <= max && (!singleLine || !/[\r\n]/u.test(text)) ? text : '';
}

function parseFaqCsv(source) {
  if (typeof source !== 'string' || Buffer.byteLength(source, 'utf8') > FAQ_CSV_LIMIT)
    throw faqError('CSV 不能为空或超过 512 KiB');
  const text = source.replace(/^\uFEFF/u, '');
  const rows = [];
  let cells = [], field = '', quoted = false, closed = false, line = 1, rowLine = 1;
  const finishCell = () => {
    cells.push(field);
    if (cells.length > FAQ_COLUMNS.length) throw faqError('第 ' + rowLine + ' 行列数超过 5，含逗号的字段要用双引号');
    field = '';
    closed = false;
  };
  const finishRow = () => {
    finishCell();
    if (cells.some(cell => cell.trim())) rows.push({ cells, line: rowLine });
    if (rows.length > FAQ_ENTRY_LIMIT + 1) throw faqError('每批最多导入 2000 条问答');
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        field += '\n';
        line++;
      } else field += ch;
      continue;
    }
    if (ch === ',') finishCell();
    else if (ch === '\r' || ch === '\n') {
      finishRow();
      if (ch === '\r' && text[i + 1] === '\n') i++;
      rowLine = ++line;
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed || ch === '"') throw faqError('第 ' + line + ' 行 CSV 引号格式无效');
    else field += ch;
  }
  if (quoted) throw faqError('第 ' + rowLine + ' 行有未闭合的双引号');
  if (field || cells.length || closed) finishRow();
  if (rows.length < 2) throw faqError('CSV 需要表头和至少一条问答');
  return rows;
}

function faqTerms(value, minimum) {
  if (typeof value !== 'string') return null;
  if (!value.trim()) return [];
  const terms = value.split(/[|｜、]/u).map(term => term.trim()).filter(Boolean);
  if (terms.length > 20 || terms.some(term => !faqText(term, 100, true)
    || Array.from(normalizeFaq(term)).length < minimum)) return null;
  return [...new Set(terms)];
}

// The 4.3 host starts each plugin worker in its own data directory.
function dataFile(filename) {
  return path.join(process.cwd(), filename);
}

function writePluginJson(filename, value) {
  if (!filename) throw Error('memory_unavailable');
  const temp = filename + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, filename);
  } finally {
    try { fs.unlinkSync(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

function readDataFile(filename, empty, maxBytes = MAX_MEMORY_BYTES) {
  if (!filename) throw Error('memory_unavailable');
  try {
    const stat = fs.lstatSync(filename);
    if (!stat.isFile() || stat.size > maxBytes) throw Error('invalid_memory');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(filename)));
  } catch (error) {
    if (error.code === 'ENOENT') return empty;
    throw error;
  }
}

function readFaqImport(input) {
  if (input.source === 'file') {
    const filename = dataFile(FAQ_IMPORT_FILE);
    const stat = fs.lstatSync(filename, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > FAQ_CSV_LIMIT)
      throw faqError('请在插件数据目录放入不超过 512 KiB 的 faq-import.csv');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(filename)); }
    catch { throw faqError('请用 Excel 的 CSV UTF-8 格式保存文件'); }
  }
  if (typeof input.csv !== 'string') throw faqError('请提供 CSV 文本，或设置 source 为 file');
  return input.csv;
}

function validFaqEntry(entry) {
  return entry && typeof entry.id === 'string' && ID_FORMAT.test(entry.id)
    && faqText(entry.question, 100, true) && Array.from(normalizeFaq(entry.question)).length >= 2
    && faqText(entry.answer, 2000)
    && [entry.aliases, entry.keywords].every(list => Array.isArray(list) && list.length <= 20
      && list.every(term => faqText(term, 100, true) && Array.from(normalizeFaq(term)).length >= 2));
}

function readFaq(name = FAQ_FILE) {
  const filename = dataFile(name);
  const data = readDataFile(filename, name === FAQ_FILE ? { version: 1, entries: [] } : null);
  if (data?.version !== 1 || !Array.isArray(data.entries) || data.entries.length > FAQ_ENTRY_LIMIT)
    throw faqError('FAQ 文件格式有误，请核对本机备份');
  if (data.entries.some(entry => !validFaqEntry(entry))
    || new Set(data.entries.map(entry => entry.id)).size !== data.entries.length)
    throw faqError('问答库包含不合法的条目或重复编号');
  const entries = data.entries.map(({ id, question, aliases, keywords, answer }) => ({ id, question, aliases, keywords, answer }));
  return { filename, entries };
}

function faqDigest(entries) {
  return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}

function faqCsvEntries(input) {
  const rows = parseFaqCsv(readFaqImport(input));
  const headers = rows.shift().cells.map(cell => cell.trim().toLowerCase());
  const positions = FAQ_COLUMNS.map(names => headers.findIndex(cell => names.includes(cell)));
  if (headers.length !== FAQ_COLUMNS.length || positions.some(index => index < 0))
    throw faqError('表头应包含：编号、标准问题、相似问法、关键词、预设答案');
  const entries = [], errors = [];
  const seen = new Set();
  for (const { cells, line } of rows) {
    if (cells.length !== FAQ_COLUMNS.length) { errors.push({ line, message: '必须有 5 列' }); continue; }
    const [rawId, rawQuestion, rawAliases, rawKeywords, rawAnswer] = positions.map(i => cells[i]);
    const id = rawId.trim();
    const question = faqText(rawQuestion, 100, true);
    const answer = faqText(rawAnswer, 2000);
    const aliases = faqTerms(rawAliases, 2), keywords = faqTerms(rawKeywords, 2);
    if (!ID_FORMAT.test(id)
      || !question || Array.from(normalizeFaq(question)).length < 2
      || !answer || !aliases || !keywords) {
      errors.push({ line, message: '检查编号、问题、答案或关键词的格式与长度' });
      continue;
    }
    if (seen.has(id)) { errors.push({ line, message: 'CSV 中编号重复：' + id }); continue; }
    seen.add(id);
    entries.push({ id, question, aliases, keywords, answer });
  }
  return { entries, errors };
}

function faqImportPreview(input) {
  const draftFile = dataFile(FAQ_DRAFT);
  fs.rmSync(draftFile, { force: true });
  const imported = input.source === 'legacy'
    ? { entries: readFaq(FAQ_LEGACY_IMPORT).entries, errors: [] }
    : faqCsvEntries(input);
  const { entries } = readFaq();
  const next = new Map(entries.map(entry => [entry.id, entry]));
  const added = [], updated = [];
  let unchanged = 0, longAnswers = 0;
  for (const entry of imported.entries) {
    const previous = next.get(entry.id);
    if (JSON.stringify(entry) === JSON.stringify(previous)) { unchanged++; continue; }
    if (Array.from(entry.answer).length > 100) longAnswers++;
    (previous ? updated : added).push(entry);
    next.set(entry.id, entry);
  }
  const { errors } = imported;
  const nextEntries = [...next.values()];
  const tooLarge = next.size > FAQ_ENTRY_LIMIT
    || Buffer.byteLength(JSON.stringify({ version: 1, entries: nextEntries })) > MAX_MEMORY_BYTES;
  const token = !errors.length && !tooLarge && (added.length || updated.length) ? randomUUID() : null;
  if (token) writePluginJson(draftFile, { token, until: Date.now() + FAQ_IMPORT_TTL,
    base: faqDigest(entries), entries: nextEntries, added: added.length, updated: updated.length });
  const summary = list => list.slice(0, 20).map(({ id, question }) => ({ id, question }));
  return { ok: !errors.length && !tooLarge, token, added: added.length, updated: updated.length,
    unchanged, invalid: errors.length, errors: errors.slice(0, 20),
    changes: { added: summary(added), updated: summary(updated) },
    warning: tooLarge ? '导入后知识库超过 2000 条或 4 MiB'
      : longAnswers ? longAnswers + ' 条答案超过 100 字，可能被鲸鲸的私聊字数上限截断' : null };
}

function faqTool(ctx, input) {
  try {
    if (input.action === 'faqPreviewImport') return faqImportPreview(input);
    const { filename, entries } = readFaq();
    if (input.action === 'faqConfirmImport') {
      const draftFile = dataFile(FAQ_DRAFT);
      const draft = readDataFile(draftFile, null, MAX_MEMORY_BYTES + 1024);
      if (!draft || !(draft.until > Date.now()) || typeof input.token !== 'string' || input.token !== draft.token)
        throw faqError('确认码无效或过期，请重新预览');
      if (faqDigest(entries) !== draft.base) {
        fs.rmSync(draftFile, { force: true });
        throw faqError('知识库已有变化，请重新预览');
      }
      const document = { version: 1, entries: draft.entries };
      if (!Array.isArray(document.entries) || document.entries.length > FAQ_ENTRY_LIMIT
        || document.entries.some(entry => !validFaqEntry(entry))
        || new Set(document.entries.map(entry => entry.id)).size !== document.entries.length
        || Buffer.byteLength(JSON.stringify(document)) > MAX_MEMORY_BYTES)
        throw faqError('预览内容已损坏，请重新预览');
      writePluginJson(filename, document);
      fs.rmSync(draftFile, { force: true });
      return { ok: true, added: draft.added, updated: draft.updated, total: draft.entries.length };
    }
    if (input.action === 'faqStatus') return { ok: true, replyMode: ctx.settings?.replyMode === 'faq' ? 'faq' : 'chat',
      total: entries.length, importFile: FAQ_IMPORT_FILE, legacyImportFile: FAQ_LEGACY_IMPORT };
    if (input.action === 'faqList') {
      const offset = Number.isSafeInteger(input.offset) ? Math.max(0, input.offset) : 0;
      const limit = Number.isInteger(input.limit) ? Math.max(1, Math.min(20, input.limit)) : 10;
      return { ok: true, total: entries.length, items: entries.slice(offset, offset + limit)
        .map(({ id, question }) => ({ id, question })) };
    }
    if (input.action === 'faqPreview') {
      const question = faqText(input.question, 1000);
      if (!question) throw faqError('请输入 1 到 1000 字的 question');
      const match = lookupFaq(question, entries);
      return { ok: true, result: match.result, items: match.items.map(({ id, question: title }) => ({ id, question: title })) };
    }
    if (input.action === 'faqGet' || input.action === 'faqDelete') {
      const entry = entries.find(item => item.id === input.id);
      if (!entry) throw faqError('未找到该编号');
      if (input.action === 'faqGet') return { ok: true, item: entry };
      if (input.confirm !== true) throw faqError('删除须提供 confirm: true');
      writePluginJson(filename, { version: 1, entries: entries.filter(item => item.id !== entry.id) });
      return { ok: true, deleted: entry.id };
    }
    throw faqError('未知的 FAQ 操作');
  } catch (error) {
    return { ok: false, error: error.faqMessage || '无法读取或保存本机 FAQ 知识库' };
  }
}

function lookupFaq(question, entries) {
  const normalized = normalizeFaq(question);
  if (!normalized) return { result: 'miss', items: [] };
  const exact = [], related = [];
  for (const entry of entries) {
    const phrases = [entry.question, ...entry.aliases].map(normalizeFaq);
    if (phrases.includes(normalized)) { exact.push(entry); continue; }
    const words = entry.keywords.map(normalizeFaq).filter(word => word && normalized.includes(word));
    const longestPhrase = Math.max(0, ...phrases.filter(phrase => phrase.length >= 4 && normalized.includes(phrase)).map(phrase => phrase.length));
    const score = words.reduce((sum, word) => sum + Math.min(word.length, 20), 0) + longestPhrase * 2;
    if (score) related.push({ entry, score });
  }
  if (exact.length === 1) return { result: 'answer', items: exact };
  if (exact.length > 1) return { result: 'menu', items: exact.slice(0, FAQ_MENU_LIMIT) };
  related.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
  return { result: related.length ? 'menu' : 'miss', items: related.slice(0, FAQ_MENU_LIMIT).map(hit => hit.entry) };
}

function faqSelection(text) {
  const value = String(text ?? '').normalize('NFKC').trim();
  const match = /^(?:选(?:择)?\s*)?([1-9][0-9]?)$/u.exec(value);
  return match ? Number(match[1]) : null;
}
function faqMenuKey(message) {
  const parts = [message.platform, message.chatType, message.chatId, message.senderId];
  return parts.every(value => typeof value === 'string' && value) ? faqDigest(parts) : '';
}

function faqMenus() {
  let rows;
  try { rows = readDataFile(dataFile(FAQ_MENU_FILE), [], 128 * 1024); }
  catch { return new Map(); }
  if (!Array.isArray(rows)) return new Map();
  const now = Date.now();
  return new Map(rows.filter(row => row && typeof row.key === 'string' && row.until > now
    && Array.isArray(row.ids) && row.ids.length <= FAQ_MENU_LIMIT).map(row => [row.key, row]));
}

function faqPreReply(input, settings) {
  if (!faqActive(settings, input.message) || faqSelection(input.message.text) === null) return { action: 'pass' };
  try {
    const menu = faqMenus().get(faqMenuKey(input.message));
    if (menu?.db === faqDigest(readFaq().entries)) return { action: 'wake' };
  } catch { /* Storage errors do not block the host's reply decision. */ }
  return { action: 'pass' };
}

function faqReply(message, settings) {
  const fallback = faqText(settings?.faqFallback, 200) || FAQ_FALLBACK;
  const question = faqText(message.text, 1000);
  if (!question) return { text: fallback };
  try {
    const { entries } = readFaq();
    const key = faqMenuKey(message);
    const menus = key ? faqMenus() : new Map();
    const number = faqSelection(question);
    if (number !== null) {
      const menu = menus.get(key);
      if (!menu || menu.db !== faqDigest(entries))
        return { text: '这个编号没有对应的有效菜单，请重新输入你的问题。' };
      const chosen = entries.find(entry => entry.id === menu.ids[number - 1]);
      if (!chosen) return { text: '请回复 1 到 ' + menu.ids.length + '，或直接输入新问题。' };
      menus.delete(key);
      writePluginJson(dataFile(FAQ_MENU_FILE), [...menus.values()]);
      return { text: chosen.answer };
    }

    const wasOpen = menus.delete(key);
    const match = lookupFaq(question, entries);
    if (match.result !== 'menu') {
      if (wasOpen) writePluginJson(dataFile(FAQ_MENU_FILE), [...menus.values()]);
      return { text: match.result === 'answer' ? match.items[0].answer : fallback };
    }
    if (key) {
      if (menus.size >= FAQ_PENDING_LIMIT) menus.delete(menus.keys().next().value);
      const ttl = integer(settings?.faqMenuTtlSeconds, 30, 900, 300);
      menus.set(key, { key, ids: match.items.map(item => item.id), db: faqDigest(entries), until: Date.now() + ttl * 1000 });
      writePluginJson(dataFile(FAQ_MENU_FILE), [...menus.values()]);
    }
    const header = key ? '请回复编号，或直接输入问题：' : '请直接输入下面的一个问题：';
    const options = match.items.map((item, index) => {
      const title = Array.from(item.question);
      return (index + 1) + '. ' + (title.length > 23 ? title.slice(0, 22).join('') + '…' : item.question);
    });
    return { text: [header, ...options].join('\n') };
  } catch { return { text: fallback }; }
}

function routingContextKey(message, current) {
  const scope = faqMenuKey(message);
  return scope ? faqDigest([scope, current]) : '';
}

function routingContexts(filename, now) {
  const rows = readDataFile(filename, [], 32 * 1024);
  if (!Array.isArray(rows)) throw Error('invalid_routing_context');
  return new Map(rows.filter(row => /^[a-f0-9]{64}$/.test(row?.key)
    && Number.isFinite(row.until) && row.until > now && typeof row.quoted === 'boolean')
    .map(row => [row.key, row]));
}

function recordRoutingContext(input, settings) {
  const { message } = input;
  if (typeof message?.replyToBot !== 'boolean') return;
  const plan = planRoute({ message: { ...message, replyToBot: false } }, settings);
  if (!plan.target) return;
  const key = routingContextKey(message, plan.current);
  if (!key) return;
  const now = Date.now();
  const filename = dataFile(ROUTING_CONTEXT_FILE);
  const contexts = routingContexts(filename, now);
  // A quoted message blocks the same text briefly even if pre-reply checks interleave.
  if (!message.replyToBot && contexts.get(key)?.quoted) return;
  contexts.delete(key);
  contexts.set(key, { key, quoted: message.replyToBot, until: now + ROUTING_CONTEXT_TTL });
  writePluginJson(filename, [...contexts.values()].slice(-ROUTING_CONTEXT_LIMIT));
}

function allowLightMessage(message, current) {
  if (message.replyToBot === false) return true;
  const key = routingContextKey(message, current);
  if (!key) return false;
  try {
    const filename = dataFile(ROUTING_CONTEXT_FILE);
    const contexts = routingContexts(filename, Date.now());
    const observed = contexts.get(key);
    if (observed?.quoted !== false) return false;
    contexts.delete(key);
    writePluginJson(filename, [...contexts.values()]);
    return true;
  } catch { return false; }
}

exports.providers = {
  'chat.generate@1': async (input, ctx) => {
    ctx.signal.throwIfAborted();
    const settings = ctx.settings || {};
    if (faqActive(settings, input.message)) return faqReply(input.message, settings);
    const plan = planRoute(input, settings);
    if (plan.target && (plan.legacy || allowLightMessage(input.message, plan.current))) {
      const timeoutMs = integer(settings.lightTimeoutMs, 1000, 12000, 4000);
      const answer = plan.legacy
        ? await legacyRouting.ask(plan.legacy.profile, plan.legacy.messages, plan.legacy.timeoutMs, ctx.signal)
        : await askLight(plan.target, plan.current, timeoutMs, ctx.signal);
      ctx.signal.throwIfAborted();
      if (answer) return { text: answer };
    }
    return askMain(input, ctx);
  },
  'chat.pre_reply@1': (input, ctx) => {
    ctx.signal.throwIfAborted();
    if (!faqActive(ctx.settings, input.message)) {
      try { recordRoutingContext(input, ctx.settings || {}); }
      catch { /* Without a valid pre-reply record, generation uses the main model. */ }
      return { action: 'pass' };
    }
    return faqPreReply(input, ctx.settings);
  },
  'tool.run@1': (input, ctx) => {
    ctx.signal.throwIfAborted();
    if (typeof input?.action === 'string' && input.action.startsWith('faq')) return faqTool(ctx, input);
    const message = { text: input?.text, chatType: input?.chatType ?? 'private', replyToBot: input?.replyToBot === true };
    if (!text(message.text, 16000)) return { route: 'main', reason: '请填写预览文字 text' };
    if (faqActive(ctx.settings, message)) return { route: 'faq', reason: '客服模式，可使用 faqPreview 预览问答' };
    const plan = planRoute({ message }, ctx.settings || {});
    return plan.target
      ? { route: 'light', reason: plan.reason, channel: plan.target.channel, model: plan.target.model }
      : { route: 'main', reason: plan.reason };
  },
};
