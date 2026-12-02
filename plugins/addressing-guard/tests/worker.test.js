'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../plugin');

const NOW = 1760000000000;
function fixture(answer = 'OTHER') {
  const calls = [];
  const history = [
    { role: 'user', uid: 'wxid_a', text: '今晚吃什么？' },
    { role: 'assistant', text: '你想吃火锅吗' },
  ];
  const host = {
    call: async (name, input) => {
      calls.push({ name, input });
      if (name === 'memory.recent@1') return { messages: history };
      if (name === 'model.complete@1') {
        if (answer instanceof Error) throw answer;
        return { text: typeof answer === 'function' ? answer(input) : answer };
      }
      throw new Error(name);
    },
  };
  return { calls, host };
}

function input(text, patch = {}) {
  return {
    now: NOW,
    message: { platform: 'wechat', chatType: 'group', chatId: 'g1', senderId: 'wxid_b', text },
    lastBot: { text: '你想吃火锅吗', at: NOW - 1000, targetId: 'wxid_a' },
    ...patch,
  };
}

test('真实插件 worker：OTHER 拦截并缓存，BOT/UNSURE 放行，身份历史进入模型', async () => {
  const other = fixture('OTHER');
  const first = await plugin.providers['chat.pre_reply@1'](input('他不喜欢这个'), {
    settings: {}, host: other.host,
  });
  assert.equal(first.action, 'skip');
  assert.ok(first.state.cache && Object.keys(first.state.cache).length === 1);
  const prompt = other.calls.find(call => call.name === 'model.complete@1').input;
  assert.match(prompt.system, /id1/);
  assert.match(prompt.system, /wxid_b/);

  const cached = fixture('BOT');
  const second = await plugin.providers['chat.pre_reply@1'](input('他不喜欢这个'), {
    settings: {}, host: cached.host, state: first.state,
  });
  assert.equal(second.action, 'skip');
  assert.equal(cached.calls.filter(call => call.name === 'model.complete@1').length, 0);

  for (const answer of ['BOT', 'UNSURE']) {
    const hit = fixture(answer);
    const result = await plugin.providers['chat.pre_reply@1'](input('那你说呢'), {
      settings: {}, host: hit.host,
    });
    assert.equal(result.action, 'pass');
  }
});

test('真实插件 worker：明确点名/引用直接放行，模型连续失败后熔断且故障放行', async () => {
  const explicit = fixture('OTHER');
  assert.equal((await plugin.providers['chat.pre_reply@1'](input('鲸鲸你说呢'), {
    settings: {}, host: explicit.host,
  })).action, 'pass');
  assert.equal(explicit.calls.some(call => call.name === 'model.complete@1'), false);

  const failing = fixture(new Error('upstream timeout'));
  let state = {};
  for (let i = 0; i < 3; i += 1) {
    const result = await plugin.providers['chat.pre_reply@1'](input('你还在吗 ' + i), {
      settings: {}, host: failing.host, state,
    });
    state = result.state;
    assert.equal(result.action, 'pass');
  }
  const before = failing.calls.filter(call => call.name === 'model.complete@1').length;
  const blocked = await plugin.providers['chat.pre_reply@1'](input('你再试试'), {
    settings: {}, host: failing.host, state,
  });
  assert.equal(blocked.action, 'pass');
  assert.equal(failing.calls.filter(call => call.name === 'model.complete@1').length, before);
});

test('真实插件 worker：身份历史读不到时放行，不误判成对别人说', async () => {
  const host = { call: async name => {
    if (name === 'memory.recent@1') throw new Error('history unavailable');
    throw new Error('model must not be called');
  } };
  const result = await plugin.providers['chat.pre_reply@1'](input('你说什么'), {
    settings: {}, host,
  });
  assert.equal(result.action, 'pass');
});
