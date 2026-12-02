'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createClient, createProviders } = require('./plugin');

const response = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json', ...headers },
});
const stickerId = '123e4567-e89b-42d3-a456-426614174000';
const person = {
  id: 'p1',
  name: '测试人物',
  aliases: ['小测'],
  tags: ['测试'],
  bio: '一段人物简介',
  quotes: ['这是一句测试语录'],
  memes: [{ slug: 'test-meme', title: '测试梗' }],
};
const sticker = {
  id: stickerId,
  caption: '震惊',
  url: `https://api.gengwiki.com/v1/stickers/${stickerId}/image`,
  pack_title: '测试包',
  pack_id: 'pack-1',
};

function tempDir(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'gengwiki-companion-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function fakeClient(overrides = {}) {
  return {
    async people() { return { ok: true, items: [person] }; },
    async person() { return { ok: true, item: person }; },
    async persona() {
      return {
        ok: true,
        item: { id: 'persona-1', title: '测试人设', description: '说明', prompt: '你是一个测试角色。', tags: ['测试'] },
      };
    },
    async stickers() { return { ok: true, items: [sticker] }; },
    async packs() { return { ok: true, items: [{ id: 'pack-1', title: '测试包', stickers: [sticker] }] }; },
    ...overrides,
  };
}

test('Agent tools are opt-in and people/persona results stay bounded JSON', async t => {
  const providers = createProviders(fakeClient(), { dataDir: tempDir(t) });
  const disabled = await providers['agent.tool@1']({ tool: 'search_people', args: { q: '测试' } }, { settings: {} });
  assert.equal(JSON.parse(disabled.text).error.code, 'agent_disabled');
  const people = await providers['agent.tool@1'](
    { tool: 'search_people', args: { q: '测试', limit: 5 } },
    { settings: { allowAgentQueries: true } },
  );
  assert.equal(JSON.parse(people.text).items[0].name, '测试人物');
  const persona = await providers['agent.tool@1'](
    { tool: 'get_persona', args: { mode: 'current' } },
    { settings: { allowAgentQueries: true } },
  );
  assert.equal(JSON.parse(persona.text).item.title, '测试人设');
  assert.ok(Buffer.byteLength(people.text) <= 4096);
});

test('sticker search requires native send, returns marker, strips before send and queues only after sent', async t => {
  const providers = createProviders(fakeClient(), { dataDir: tempDir(t) });
  const denied = await providers['agent.tool@1'](
    { tool: 'search_stickers', args: { q: '震惊' } },
    { settings: { allowAgentQueries: true } },
  );
  assert.equal(JSON.parse(denied.text).error.code, 'sticker_send_disabled');
  const found = await providers['agent.tool@1'](
    { tool: 'search_stickers', args: { q: '震惊', limit: 3 } },
    { settings: { allowAgentQueries: true, allowStickerSend: true } },
  );
  const item = JSON.parse(found.text).items[0];
  assert.equal(item.marker, `[[gengwiki-sticker:${stickerId}]]`);
  const message = {
    platform: 'wechat', chatType: 'group', chatId: 'room@chatroom', senderId: 'u1',
    senderName: '群友', text: '来张震惊', chatTitle: '测试群', msgId: 'm1',
  };
  const before = providers['chat.before_send@1'](
    { message, text: `好的 ${item.marker}` },
    { settings: { allowStickerSend: true } },
  );
  assert.equal(before.text, '好的');
  const calls = [];
  await providers['chat.dispatched@1']({ message, sent: true, action: 'reply', text: '好的' }, {
    settings: { allowStickerSend: true },
    host: { call: async (name, input) => { calls.push({ name, input }); return { id: 'img-1' }; } },
  });
  assert.deepEqual(calls, [{
    name: 'message.sendImage@1',
    input: {
      chatId: 'room@chatroom',
      chatType: 'group',
      name: '测试群',
      url: sticker.url,
    },
  }]);
  assert.deepEqual(await providers['chat.dispatched@1']({ message, sent: true, action: 'reply', text: '好的' }, {
    settings: { allowStickerSend: true },
    host: { call: async () => { throw new Error('must not call'); } },
  }), {});
});

test('sent=false drops pending sticker and marker is stripped even for stale ids', async t => {
  const providers = createProviders(fakeClient(), { dataDir: tempDir(t) });
  const message = {
    platform: 'wechat', chatType: 'private', chatId: 'wxid_a', senderId: 'wxid_a',
    senderName: '主人', text: '发图', msgId: 'm2',
  };
  const before = providers['chat.before_send@1'](
    { message, text: `晚安 [[gengwiki-sticker:${stickerId}]]` },
    { settings: { allowStickerSend: true } },
  );
  assert.equal(before.text, '晚安');
  let called = false;
  await providers['chat.dispatched@1']({ message, sent: false, action: 'reply', text: '晚安' }, {
    settings: { allowStickerSend: true },
    host: { call: async () => { called = true; } },
  });
  assert.equal(called, false);
});

test('manual persona import requires confirmation and writes only the local custom prompt', async t => {
  const providers = createProviders(fakeClient(), { dataDir: tempDir(t) });
  const preview = await providers['tool.run@1'](
    { action: 'import_persona' },
    { settings: {} },
  );
  assert.equal(preview.needsConfirm, true);
  const calls = [];
  const imported = await providers['tool.run@1'](
    { action: 'import_persona', confirm: true },
    { settings: {}, host: { call: async (name, input) => { calls.push({ name, input }); return { ok: true }; } } },
  );
  assert.equal(imported.ok, true);
  assert.deepEqual(calls, [{ name: 'persona.write@1', input: { customPrompt: '你是一个测试角色。' } }]);
});

test('HTTP client encodes Chinese, keeps the key in Authorization and maps errors safely', async () => {
  const requests = [];
  const client = createClient({
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return response([person]);
    },
  });
  const found = await client.people({ q: '测试', limit: 3 }, { apiKey: 'synthetic-key' });
  assert.equal(found.items[0].name, '测试人物');
  assert.equal(new URL(requests[0].url).searchParams.get('q'), '测试');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer synthetic-key');
  assert.equal(requests[0].options.redirect, 'manual');
  assert.doesNotMatch(JSON.stringify(found), /synthetic-key/);
  const denied = createClient({ fetchImpl: async () => response({ error: { message: 'must not leak' } }, 403) });
  await assert.rejects(denied.persona({ apiKey: 'synthetic-key' }), { code: 'forbidden' });
});
