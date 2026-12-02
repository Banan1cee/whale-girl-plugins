'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BASE = 'https://api.gengwiki.com/v1';
const MAX_RESPONSE = 256 * 1024;
const TIMEOUT_MS = 8000;
const CACHE_TTL = 24 * 60 * 60 * 1000;
const PENDING_TTL = 10 * 60 * 1000;
const MARKER = /\[\[gengwiki-sticker:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\]\]/ig;
const MESSAGES = {
  invalid_input: '请输入简短关键词或有效的名称。',
  unauthorized: 'API Key 无效，请在插件设置中检查。',
  forbidden: '此 Key 没有对应读取权限，请在梗 Wiki 检查授权范围。',
  not_found: '内容不存在，或不在此 Key 的范围内。',
  rate_limited: '查询过于频繁，请稍后再试。',
  service_error: '梗 Wiki 服务暂不可用，请稍后重试。',
  timeout: '梗 Wiki 查询超时，请稍后重试。',
  aborted: '查询已取消。',
  network_error: '无法连接梗 Wiki，请检查网络。',
  invalid_response: '梗 Wiki 返回格式异常。',
  response_too_large: '梗 Wiki 返回内容过大，已停止读取。',
  redirect_blocked: '梗 Wiki 返回了重定向，已为保护 Key 拒绝跟随。',
  agent_disabled: '聊天自动查询未开启。',
  sticker_send_disabled: '聊天原生表情发送未开启。',
};

const fail = (code, status) => Object.assign(new Error(code), { code, status });
const clean = (value, max) => typeof value === 'string'
  ? [...value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')]
    .slice(0, max).join('')
  : '';
const validKey = value => typeof value === 'string' && value.trim() === value
  && value.length <= 256 && !/[\s\x00-\x1f\x7f]/.test(value);
const validText = (value, max) => typeof value === 'string' && value.trim()
  && [...value].length <= max && !/[\x00-\x1f\x7f]/.test(value);
const validLimit = value => Number.isInteger(value) && value >= 1 && value <= 10;
const failure = error => ({
  ok: false,
  error: {
    code: MESSAGES[error?.code] ? error.code : 'network_error',
    message: MESSAGES[error?.code] || MESSAGES.network_error,
    ...(Number.isInteger(error?.status) ? { httpStatus: error.status } : {}),
  },
});

function readJson(file, fallback) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function createStore(dataDir = process.cwd(), now = Date.now) {
  const cacheFile = path.join(dataDir, 'stickers.json');
  const pendingFile = path.join(dataDir, 'pending-images.json');
  const prune = rows => Object.fromEntries(Object.entries(rows)
    .filter(([, value]) => value && now() - Number(value.at || 0) <= CACHE_TTL)
    .slice(-500));
  const pending = rows => Object.fromEntries(Object.entries(rows)
    .filter(([, value]) => value && now() - Number(value.at || 0) <= PENDING_TTL)
    .slice(-100));
  return {
    rememberSticker(item) {
      const rows = prune(readJson(cacheFile, {}));
      rows[item.id] = { ...item, at: now() };
      writeJson(cacheFile, rows);
    },
    sticker(id) {
      const rows = prune(readJson(cacheFile, {}));
      writeJson(cacheFile, rows);
      return rows[id] || null;
    },
    addPending(key, item) {
      const rows = pending(readJson(pendingFile, {}));
      rows[key] = { ...item, at: now() };
      writeJson(pendingFile, rows);
    },
    takePending(key) {
      const rows = pending(readJson(pendingFile, {}));
      const item = rows[key] || null;
      delete rows[key];
      writeJson(pendingFile, rows);
      return item;
    },
    dropPending(key) {
      const rows = pending(readJson(pendingFile, {}));
      delete rows[key];
      writeJson(pendingFile, rows);
    },
  };
}

function createClient({ fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  async function request(pathname, { apiKey = '', signal } = {}) {
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    let reader;
    try {
      if (controller.signal.aborted) throw fail('aborted');
      const key = typeof apiKey === 'string' ? apiKey.trim() : '';
      if (key && !validKey(key)) throw fail('unauthorized');
      const response = await fetchImpl(BASE + pathname, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { Accept: 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      });
      if (response.status >= 300 && response.status < 400) throw fail('redirect_blocked', response.status);
      if (!response.ok) throw fail({
        400: 'invalid_input', 401: 'unauthorized', 403: 'forbidden',
        404: 'not_found', 429: 'rate_limited',
      }[response.status] || 'service_error', response.status);
      if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) throw fail('invalid_response');
      if (Number(response.headers.get('content-length')) > MAX_RESPONSE) throw fail('response_too_large');
      reader = response.body?.getReader();
      if (!reader) throw fail('invalid_response');
      const chunks = [];
      let bytes = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_RESPONSE) throw fail('response_too_large');
        chunks.push(Buffer.from(value));
      }
      try {
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      } catch {
        throw fail('invalid_response');
      }
    } catch (error) {
      if (controller.signal.aborted) throw fail(timedOut ? 'timeout' : 'aborted');
      throw MESSAGES[error?.code] ? error : fail('network_error');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (reader) await reader.cancel().catch(() => {});
    }
  }
  const person = item => {
    if (!item || typeof item.name !== 'string') throw fail('invalid_response');
    return {
      id: clean(item.id, 80),
      name: clean(item.name, 100),
      aliases: Array.isArray(item.aliases) ? item.aliases.slice(0, 12).map(x => clean(x, 60)).filter(Boolean) : [],
      tags: Array.isArray(item.tags) ? item.tags.slice(0, 12).map(x => clean(x, 40)).filter(Boolean) : [],
      bio: clean(item.bio, 1200),
      quotes: Array.isArray(item.quotes) ? item.quotes.slice(0, 20).map(x => clean(x, 120)).filter(Boolean) : [],
      memes: Array.isArray(item.memes) ? item.memes.slice(0, 20).map(x => ({
        slug: clean(x.slug, 160), title: clean(x.title, 100),
      })) : [],
    };
  };
  const sticker = (item, pack = {}) => {
    if (!item || !/^[0-9a-f-]{36}$/i.test(String(item.id || ''))) throw fail('invalid_response');
    return {
      id: String(item.id).toLowerCase(),
      caption: clean(item.caption, 100),
      url: `https://api.gengwiki.com/v1/stickers/${encodeURIComponent(String(item.id).toLowerCase())}/image`,
      pack: clean(item.pack_title || pack.title, 100),
      packId: clean(item.pack_id || pack.id, 80),
    };
  };
  return {
    async people({ q = '', limit = 5 } = {}, options) {
      if (q !== '' && !validText(q, 80)) throw fail('invalid_input');
      if (!validLimit(limit)) throw fail('invalid_input');
      const params = new URLSearchParams({ q: String(q).trim(), limit: String(limit) });
      const data = await request(`/people?${params}`, options);
      if (!Array.isArray(data)) throw fail('invalid_response');
      return { ok: true, items: data.slice(0, limit).map(person) };
    },
    async person({ name } = {}, options) {
      if (!validText(name, 160) || String(name).trim() !== name) throw fail('invalid_input');
      return { ok: true, item: person(await request(`/people/${encodeURIComponent(name)}`, options)) };
    },
    async persona(options) {
      const data = await request('/persona', options);
      if (!data || typeof data.prompt !== 'string') throw fail('invalid_response');
      return {
        ok: true,
        item: {
          id: clean(data.id, 80),
          title: clean(data.title, 100),
          description: clean(data.description, 300),
          prompt: clean(data.prompt, 64000),
          tags: Array.isArray(data.tags) ? data.tags.slice(0, 12).map(x => clean(x, 40)).filter(Boolean) : [],
        },
      };
    },
    async stickers({ q, limit = 5 } = {}, options) {
      if (!validText(q, 80) || !validLimit(limit)) throw fail('invalid_input');
      const data = await request(`/stickers/search?${new URLSearchParams({ q: q.trim(), limit: String(limit) })}`, options);
      if (!Array.isArray(data)) throw fail('invalid_response');
      return { ok: true, items: data.slice(0, limit).map(item => sticker(item)) };
    },
    async packs(options) {
      const data = await request('/sticker-packs', options);
      if (!Array.isArray(data)) throw fail('invalid_response');
      return {
        ok: true,
        items: data.slice(0, 20).map(pack => ({
          id: clean(pack.id, 80),
          title: clean(pack.title, 100),
          description: clean(pack.description, 200),
          count: Array.isArray(pack.stickers) ? pack.stickers.length : 0,
          stickers: Array.isArray(pack.stickers) ? pack.stickers.slice(0, 100).map(item => sticker(item, pack)) : [],
        })),
      };
    },
  };
}

function boundedText(value) {
  const result = typeof value === 'string' ? value : JSON.stringify(value);
  let text = result;
  while (Buffer.byteLength(text) > 4000) text = text.slice(0, Math.floor(text.length / 2));
  return text;
}

function markerFor(item) {
  return `[[gengwiki-sticker:${item.id}]]`;
}

function cacheSticker(store, item) {
  store.rememberSticker({
    id: item.id,
    caption: item.caption,
    url: item.url,
    pack: item.pack,
  });
}

function pendingKey(message) {
  return [message.platform, message.chatType, message.chatId, message.msgId].join('\0');
}

function fallbackName(message) {
  return clean(message.chatTitle || message.senderName || message.chatId, 160);
}

function createProviders(client = createClient(), { dataDir = process.cwd(), now = Date.now } = {}) {
  const store = createStore(dataDir, now);
  const options = settings => ({ apiKey: settings?.apiKey || '' });
  return {
    'agent.tool@1': async ({ tool, args }, { settings = {}, signal } = {}) => {
      if (settings.allowAgentQueries !== true) return { text: boundedText(failure(fail('agent_disabled'))) };
      try {
        let result;
        if (tool === 'search_people') result = await client.people(args, { ...options(settings), signal });
        else if (tool === 'get_person') result = await client.person(args, { ...options(settings), signal });
        else if (tool === 'get_persona') {
          result = await client.persona({ ...options(settings), signal });
          if (result.item?.prompt) result.item.prompt = clean(result.item.prompt, 2500);
        } else if (tool === 'search_stickers') {
          if (settings.allowStickerSend !== true) return { text: boundedText(failure(fail('sticker_send_disabled'))) };
          result = await client.stickers(args, { ...options(settings), signal });
          result.items = result.items.map(item => {
            cacheSticker(store, item);
            return { ...item, marker: markerFor(item) };
          });
        } else result = failure(fail('invalid_input'));
        return { text: boundedText(result) };
      } catch (error) {
        return { text: boundedText(failure(error)) };
      }
    },

    'tool.run@1': async (input, { host, settings = {}, signal } = {}) => {
      const request = typeof input === 'string' ? { action: 'search_people', q: input } : (input || {});
      const action = request.action || 'search_people';
      try {
        if (action === 'search_people') return await client.people(request, { ...options(settings), signal });
        if (action === 'get_person') return await client.person(request, { ...options(settings), signal });
        if (action === 'get_persona') return await client.persona({ ...options(settings), signal });
        if (action === 'search_stickers') {
          const result = await client.stickers(request, { ...options(settings), signal });
          result.items.forEach(item => cacheSticker(store, item));
          return result;
        }
        if (action === 'list_sticker_packs') return await client.packs({ ...options(settings), signal });
        if (action === 'import_persona') {
          const preview = await client.persona({ ...options(settings), signal });
          if (request.confirm !== true) {
            return { ok: false, needsConfirm: true, title: preview.item.title, error: { code: 'confirm_required', message: '请用 confirm:true 确认导入本地人设。' } };
          }
          if (!host || typeof host.call !== 'function') throw fail('service_error');
          const out = await host.call('persona.write@1', { customPrompt: preview.item.prompt });
          return { ok: out?.ok !== false, title: preview.item.title, host: out };
        }
        return failure(fail('invalid_input'));
      } catch (error) {
        return failure(error);
      }
    },

    'chat.before_send@1': ({ message, text }, { settings = {} } = {}) => {
      let selected = null;
      const output = String(text || '').replace(MARKER, (_, id) => {
        if (!selected && settings.allowStickerSend === true) selected = store.sticker(id.toLowerCase());
        return '';
      }).trim();
      if (selected) {
        store.addPending(pendingKey(message), {
          chatId: message.chatId,
          chatType: message.chatType,
          name: fallbackName(message),
          url: selected.url,
          stickerId: selected.id,
        });
      }
      return { text: output };
    },

    'chat.dispatched@1': async ({ message, sent }, { host, settings = {} } = {}) => {
      const key = pendingKey(message);
      const pending = store.takePending(key);
      if (!pending || sent !== true || settings.allowStickerSend !== true || !host) return {};
      try {
        await host.call('message.sendImage@1', {
          chatId: pending.chatId,
          chatType: pending.chatType,
          name: pending.name,
          url: pending.url,
        });
      } catch { /* observe 失败不能影响已经完成的文字回复。 */ }
      return {};
    },
  };
}

exports.createClient = createClient;
exports.createProviders = createProviders;
exports.providers = createProviders();
