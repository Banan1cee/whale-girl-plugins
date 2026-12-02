'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../plugin');

function host(calls) {
  return {
    call: async (name, input) => {
      calls.push({ name, input });
      if (name === 'contacts.list@1') return {
        ok: true, account: 'bot', total: 2,
        items: [
          { wxid: 'wxid_a', name: '阿海', label: '阿海', isGroup: false },
          { wxid: 'g1@chatroom', name: '项目群', label: '项目群', isGroup: true },
        ],
      };
      if (name === 'message.status@1') return {
        id: input.id, status: 'done', confirmed: true, finishedAt: 10,
      };
      if (name === 'relay.status@1') return { listening: true, bind: '0.0.0.0', port: 8790 };
      if (name === 'relay.stop@1') return { listening: false, bind: '', port: 8790 };
      if (name === 'relay.start@1') return { listening: true, bind: input.bind, port: input.port || 8790 };
      return { id: 'queue-1', status: 'queued', confirmed: false };
    },
  };
}

test('小咪叮真实 worker：文字、语音、图片、回执与目标歧义', async () => {
  const calls = [];
  const h = host(calls);
  const ctx = { host: h, settings: {} };
  const tool = plugin.providers['tool.run@1'];
  const text = await tool({ action: 'send', to: '阿海', text: '你好' }, ctx);
  assert.equal(text.ok, true);
  assert.equal(calls.find(call => call.name === 'message.send@1').input.delivery, 'text');
  await tool({ action: 'send', chatId: 'wxid_a', text: '听一下', delivery: 'voice' }, ctx);
  assert.equal(calls.filter(call => call.name === 'message.send@1').at(-1).input.delivery, 'voice');
  const image = await tool({ action: 'send', chatId: 'wxid_a', text: '图', delivery: 'image', file: 'C:\\tmp\\a.png' }, ctx);
  assert.equal(image.ok, true);
  assert.equal(calls.find(call => call.name === 'message.sendImage@1').input.file, 'C:\\tmp\\a.png');
  const status = await tool({ action: 'status', id: 'queue-1' }, ctx);
  assert.equal(status.confirmed, true);
  assert.equal(status.status, 'done');
  assert.equal((await tool({ action: 'send', text: '缺少目标' }, ctx)).code, 'missing_target');
});

test('小咪叮真实 worker：app.start 启动宿主受管 relay，app.stop 关闭', async () => {
  const calls = [];
  const ctx = { host: host(calls), settings: { relayBind: '127.0.0.1', relayPort: 9000 } };
  const started = await plugin.providers['app.start@1']({}, ctx);
  assert.deepEqual(started, { ok: true, relay: { listening: true, bind: '127.0.0.1', port: 9000 } });
  const stopped = await plugin.providers['app.stop@1']({}, ctx);
  assert.deepEqual(stopped, { ok: true, relay: { listening: false, bind: '', port: 8790 } });
  assert.deepEqual(calls.map(call => call.name), ['relay.start@1', 'relay.stop@1']);
});
