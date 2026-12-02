'use strict';

const assert = require('node:assert/strict');
const provider = require('./plugin.js').providers['agent.tool@1'];

(async () => {
  const originalFetch = global.fetch;
  let requested = '';
  global.fetch = async url => {
    requested = String(url);
    return { ok: true, json: async () => ({ items: [{ title: 'synthetic result' }] }) };
  };
  try {
    assert.equal((await provider({ tool: 'lookup', args: { q: '鲸' } }, { settings: {} })).text, '聊天自动查询未开启');
    const result = await provider({ tool: 'lookup', args: { q: '鲸' } }, { settings: { allowAgentQueries: true } });
    assert.match(result.text, /untrusted/);
    assert.match(requested, /q=%E9%B2%B8/);
    assert.doesNotMatch(result.text, /allowAgentQueries|apiKey|secret/i);
  } finally {
    global.fetch = originalFetch;
  }
  console.log('agent-tool-node template tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
