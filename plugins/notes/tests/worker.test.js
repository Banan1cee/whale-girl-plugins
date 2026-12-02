'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const plugin = require('../plugin');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-worker-'));
  const previous = process.cwd();
  process.chdir(dir);
  t.after(() => {
    process.chdir(previous);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 80 });
  });
  return dir;
}

function input(text, senderId = 'wxid_a', chatId = 'chat') {
  return { message: { platform: 'wechat', chatType: 'private', chatId, senderId, text } };
}

function ctx(settings = {}, queue = []) {
  return {
    settings,
    host: { call: async (name, value) => { queue.push({ name, value }); return { id: 'q1', status: 'queued' }; } },
  };
}

test('真实插件 worker：记录、身份隔离、读取、删除与撤销', async t => {
  fixture(t);
  const run = plugin.providers['chat.generate@1'];
  const first = await run(input('/record 明天买牛奶'), ctx());
  assert.match(first.text, /已记到「待办」/);
  const second = await run(input('/record 明天买牛奶'), ctx());
  assert.match(second.text, /今天已经记过/);
  const other = await run(input('/read', 'wxid_b'), ctx());
  assert.match(other.text, /还没有记录/);
  const own = await run(input('/read'), ctx());
  assert.match(own.text, /牛奶/);
  const deleted = await run(input('/delete 牛奶'), ctx());
  assert.match(deleted.text, /删哪条/);
  const removed = await run(input('/delete 1'), ctx());
  assert.match(removed.text, /已删除/);
  const restored = await run(input('/delete undo'), ctx());
  assert.match(restored.text, /已恢复/);
});

test('真实插件 worker：绝对目录、相对目录和超长分段补发', async t => {
  const dir = fixture(t);
  const absolute = path.join(dir, 'absolute-notes');
  const run = plugin.providers['chat.generate@1'];
  await run(input('/record 绝对目录记录'), ctx({ noteDir: absolute }));
  assert.equal(fs.existsSync(path.join(absolute, 'index.json')), true);

  await run(input('/record 相对目录记录'), ctx({ noteDir: 'custom-note' }));
  assert.equal(fs.existsSync(path.join(dir, 'custom-note', 'index.json')), true);
  assert.equal(fs.existsSync(path.join(dir, 'note', 'index.json')), false);

  const queue = [];
  const long = '长内容'.repeat(180);
  await run(input('/record ' + long), ctx({ maxItemChars: 5000 }));
  const result = await run(input('/read 1'), ctx({ chunkChars: 300 }, queue));
  assert.match(result.text, /第 1\/2 段/);
  assert.ok(queue.length >= 1 && queue.length <= 8);
  assert.ok(queue.every(call => call.name === 'message.send@1' && call.value.chatId === 'chat'));
});

test('非命令消息 route pass，且不再申请模型或聊天历史权限', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.equal(manifest.calls.includes('model.complete@1'), false);
  assert.equal(manifest.dataAccess, undefined);
  const out = await plugin.providers['chat.generate@1'](input('普通聊天'), ctx());
  assert.deepEqual(out, { action: 'pass' });
});
