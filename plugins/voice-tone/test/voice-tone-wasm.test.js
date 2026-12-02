'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));

test('voice-tone 使用 4 级 Node 实现并声明 voice.settings@1', () => {
  assert.equal(manifest.level, 4);
  assert.equal(manifest.runtime, 'node-full');
  assert.equal(manifest.entry, 'plugin.js');
  assert.ok(manifest.calls.includes('voice.settings@1'));
  assert.deepEqual(Object.keys(manifest.provides).sort(),
    ['chat.before_send@1', 'chat.prompt@1']);
});

test('voice-tone 保留 legacy parity 回归', () => {
  assert.equal(fs.existsSync(path.join(root, 'test', 'legacy-parity.test.js')), true);
});
