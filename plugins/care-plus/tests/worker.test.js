'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const plugin = require('../plugin');

test('主动搭话真实 worker：继承官方目标/时段/频率，并带完整人设与日记', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'care-plus-worker-'));
  const previous = process.cwd();
  process.chdir(dir);
  t.after(() => {
    process.chdir(previous);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 80 });
  });
  const calls = [];
  const now = Date.now();
  const host = {
    call: async (name, input) => {
      calls.push({ name, input });
      if (name === 'care.context@1') return {
        enabled: true, windows: ['00:00-24:00'], everyMinutes: 30, jitterMinutes: 5,
        maxPerDay: 5, targets: [{ wxid: 'wxid_master', name: '主人', kind: 'master', isGroup: false }],
      };
      if (name === 'features.control@1') return { action: input.action, key: input.key };
      if (name === 'memory.recent@1') return { messages: [
        { role: 'user', text: '今天有点累', ts: now - 3 * 3600 * 1000 },
        { role: 'assistant', text: '先休息一下', ts: now - 2 * 3600 * 1000 },
      ] };
      if (name === 'persona.read@1') return {
        name: '鲸鲸', ownerName: '主人', customPrompt: '喜欢散步和摇滚',
        personality: '嘴硬心软', tone: '自然', style: '简短',
      };
      if (name === 'diary.read@1') return { found: true, text: '今天在窗边看雨。' };
      if (name === 'model.complete@1') return { text: '忙完记得喝口水。' };
      if (name === 'message.send@1') return { id: 'q1', status: 'queued', confirmed: false };
      throw new Error(name);
    },
  };
  const out = await plugin.providers['task.tick@1']({ now }, {
    host,
    settings: {
      inheritOfficial: true, useDiary: true, bootSilentMinutes: 0,
      dryRun: true, maxChars: 40,
    },
  });
  assert.equal(out.ok, true);
  assert.equal(out.dryRun, true);
  const completion = calls.find(call => call.name === 'model.complete@1').input;
  assert.match(completion.system, /喜欢散步和摇滚/);
  assert.match(completion.system, /窗边看雨/);
  assert.equal(calls.some(call => call.name === 'message.send@1'), false);
});
