'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../plugin.json');
const { providers } = require('../plugin.js');
const generate = providers['chat.generate@1'];
const preview = providers['tool.run@1'];

function input(text, message = {}) {
  return {
    message: { text, chatType: 'private', replyToBot: false, ...message },
    system: 'host system',
    turns: [{ role: 'assistant', content: 'host conversation history' }, { role: 'user', content: text }],
  };
}

function setup(t, settings = {}, response = () => completion('轻量回复'), signal = new AbortController().signal) {
  const fetch = t.mock.method(globalThis, 'fetch', response);
  const host = { call: t.mock.fn(async () => ({ action: 'pass' })) };
  return { fetch, host, signal, settings: {
    routingPolicy: 'conservative', lightRouting: true, channel: 'DeepSeek', deepseek: { apiKey: 'test-deepseek' }, ...settings,
  } };
}

const completion = (content, finish_reason = 'stop') => Response.json({ choices: [{ message: { content }, finish_reason }] });

test('预览识别短问候、短词翻译，并让复杂问题、追问及群聊回主模型', t => {
  const ctx = setup(t);
  for (const text of ['早安！', '讲个笑话', 'hello 的中文怎么说？', '把 hello 翻成中文']) {
    assert.deepEqual(preview({ text }, ctx), {
      route: 'light', reason: 'simple', channel: 'DeepSeek', model: 'deepseek-flash',
    });
  }
  for (const item of [
    { text: '比较两种迁移方案' }, { text: '继续说' }, { text: '你好\n谢谢' },
    { text: '早安', chatType: 'group' }, { text: '早安', replyToBot: true },
    { text: '你好' + '！'.repeat(121) }, { text: '' },
  ]) assert.equal(preview(item, ctx).route, 'main');
  ctx.settings.includeGroups = true;
  assert.equal(preview({ text: '早安', chatType: 'group' }, ctx).route, 'light');
  ctx.settings.simpleMaxChars = 2;
  assert.equal(preview({ text: '早安！' }, ctx).reason, 'context_or_length');
  assert.equal(ctx.fetch.mock.callCount(), 0);
  assert.equal(ctx.host.call.mock.callCount(), 0);
});

test('从 DeepSeek 切到 Gemini 再切回，Key 相互隔离，只外发当前文字', async t => {
  const ctx = setup(t, { gemini: { apiKey: 'test-gemini', model: 'gemini-overridden' } });
  assert.deepEqual(await generate(input('早安！'), ctx), { text: '轻量回复' });
  ctx.settings.channel = 'Gemini';
  assert.deepEqual(await generate(input('谢谢'), ctx), { text: '轻量回复' });
  ctx.settings.channel = 'DeepSeek';
  await generate(input('你好'), ctx);
  const requests = ctx.fetch.mock.calls.map(call => {
    const [url, options] = call.arguments;
    const body = JSON.parse(options.body);
    assert.equal(options.redirect, 'error');
    assert.equal(body.messages.length, 2);
    assert.doesNotMatch(options.body, /host system|host conversation history/);
    return [url.hostname, options.headers.authorization, body.model, body.messages[1].content];
  });
  assert.deepEqual(requests, [
    ['api.deepseek.com', 'Bearer test-deepseek', 'deepseek-flash', '早安！'],
    ['generativelanguage.googleapis.com', 'Bearer test-gemini', 'gemini-overridden', '谢谢'],
    ['api.deepseek.com', 'Bearer test-deepseek', 'deepseek-flash', '你好'],
  ]);
  assert.equal(ctx.host.call.mock.callCount(), 0);
});

test('每个下拉项可生成对应接口请求，包含本机免鉴权与自定义接口', async t => {
  const cases = {
    DeepSeek: ['deepseek', 'https://api.deepseek.com/chat/completions'],
    Gemini: ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
    '智谱 GLM': ['zhipu', 'https://open.bigmodel.cn/api/paas/v4/chat/completions'],
    '硅基流动': ['siliconflow', 'https://api.siliconflow.cn/v1/chat/completions'],
    '通义千问': ['qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'],
    '豆包': ['doubao', 'https://ark.cn-beijing.volces.com/api/v3/chat/completions'],
    '天津大学': ['tju', 'https://ai.tju.edu.cn/api/v3/chat/completions'],
    Ollama: ['ollama', 'http://127.0.0.1:11434/v1/chat/completions'],
    'OpenCode Go': ['opencode', 'https://opencode.ai/inference/go/openai/v1/chat/completions'],
    '自定义': ['custom', 'https://example.test/v1/chat/completions'],
  };
  assert.deepEqual(manifest.settingsSchema.properties.channel.enum, Object.keys(cases));
  const ctx = setup(t);
  for (const [channel, [id, url]] of Object.entries(cases)) {
    assert.ok(manifest.settingsSchema.properties[id]);
    ctx.settings = { routingPolicy: 'conservative', lightRouting: true, channel, [id]: {
      apiKey: id === 'ollama' ? '' : 'test-' + id,
      ...(id === 'custom' ? { baseUrl: url, model: 'my-model' } : {}),
    } };
    assert.deepEqual(await generate(input('你好'), ctx), { text: '轻量回复' });
    const [target, options] = ctx.fetch.mock.calls.at(-1).arguments;
    assert.equal(target.href, url);
    assert.equal(options.headers.authorization, id === 'ollama' ? undefined : 'Bearer test-' + id);
    if (id === 'opencode') assert.match(options.headers['x-opencode-session'], /^whale-model-router-/);
  }
  assert.equal(ctx.host.call.mock.callCount(), 0);
});

test('复杂消息、关掉分流或配置无效时明确放行，不另调模型', async t => {
  const ctx = setup(t);
  const message = input('比较 PostgreSQL 和 MySQL 的索引实现');
  assert.deepEqual(await generate(message, ctx), { action: 'pass' });
  assert.equal(ctx.host.call.mock.callCount(), 0);
  ctx.settings.channel = '自定义';
  for (const baseUrl of ['http://cloud.test/v1', 'http://localhost:8787/v1', 'https://user:pass@example.test/v1',
    'https://example.test/v1?key=data', 'http://localhost:9876/api/plugins/run']) {
    ctx.settings.custom = { baseUrl, model: 'model', apiKey: 'value' };
    assert.equal((await generate(input('谢谢'), ctx)).action, 'pass');
  }
  ctx.settings.channel = 'Gemini';
  assert.equal((await generate(input('你好'), ctx)).action, 'pass');
  ctx.settings = { enabled: false, channels: [{ id: 'deepseek', apiKey: 'legacy' }] };
  assert.equal(preview({ text: '你好' }, ctx).reason, 'routing_disabled');
  assert.equal((await generate(input('你好'), ctx)).action, 'pass');
  assert.equal(ctx.fetch.mock.callCount(), 0);
});

test('429、空回复、无效 JSON、网络错误及过长回复明确放行且不自行调用主模型', async t => {
  const responses = [
    () => Response.json({}, { status: 429 }), () => completion(''), () => new Response('invalid-json'),
    () => { throw Error('network'); }, () => completion('x'.repeat(270000)),
  ];
  const ctx = setup(t, {}, () => responses.shift()());
  for (let index = 1; index <= 5; index++) {
    assert.deepEqual(await generate(input('谢谢'), ctx), { action: 'pass' });
    assert.equal(ctx.fetch.mock.callCount(), index);
    assert.equal(ctx.host.call.mock.callCount(), 0);
  }
});

test('轻量请求超时后放行；宿主取消则不继续调用主模型', async t => {
  const abort = new AbortController();
  let start;
  const ctx = setup(t, { lightTimeoutMs: 1000 }, (_url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    start?.();
  }), abort.signal);
  assert.deepEqual(await generate(input('早安'), ctx), { action: 'pass' });
  const started = new Promise(resolve => { start = resolve; });
  const cancelled = generate(input('早安'), ctx);
  await started;
  abort.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  assert.equal(ctx.host.call.mock.callCount(), 0);
});

test('渠道明确拒绝内容时返回审核提示，避免再次发起生成', async t => {
  const ctx = setup(t, {}, () => completion('', 'content_filter'));
  assert.match((await generate(input('你好'), ctx)).text, /内容审核/);
  assert.equal(ctx.host.call.mock.callCount(), 0);
});
