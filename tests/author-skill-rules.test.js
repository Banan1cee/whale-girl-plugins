"use strict";
const assert = require('node:assert/strict');
const path = require('node:path');
const skill = path.resolve(__dirname, '../scripts/skills/whale-plugin-author');
const { select } = require(path.join(skill, 'scripts/select-level'));
const protocol = require(path.join(skill, 'scripts/lib/pluginProtocol'));
const wasm = require(path.join(skill, 'scripts/lib/unifiedWasm'));
const { compile, i } = require(path.join(skill, 'assets/templates/2/wasm-builder'));
const template = require(path.join(skill, 'assets/templates/4/plugin.json'));
const cases = [];
const test = (name, run) => cases.push({ name, run });
const manifest = provides => ({ ...template, provides });
const validate = value => protocol.validateManifest(Buffer.from(JSON.stringify(value)), { appVersion: '4.3.0' });

test('Node Agent selection permits declared host calls and composed chat providers', () => {
  const result = select({ kind: 'agent-tool-node', providers: ['agent.tool@1', 'chat.prompt@1'], calls: ['status.read@1'] });
  assert.equal(result.level, 4);
  assert.deepEqual(result.required.calls, ['status.read@1']);
  assert.throws(() => select({ kind: 'agent-tool-node', providers: ['tool.run@1'] }));
  assert.throws(() => select({ kind: 'agent-tool', calls: ['status.read@1'] }));
});

test('route priority is accepted only for route mode and within registry bounds', () => {
  const rule = protocol.registry.providers['chat.generate@1'];
  const route = priority => manifest({ 'chat.generate@1': { mode: 'route', scope: 'all', priority } });
  validate(route(rule.priority.minimum));
  validate(route(rule.priority.maximum));
  for (const priority of [rule.priority.minimum - 1, rule.priority.maximum + 1, 0.5, '0']) {
    assert.throws(() => validate(route(priority)), /manifest_provider_invalid/);
  }
  assert.throws(() => validate(manifest({ 'chat.generate@1': { mode: 'replace', scope: 'all', priority: 0 } })), /manifest_provider_invalid/);
});

test('Agent Wasm output has its own byte ceiling; ordinary tools retain their larger budget', () => {
  const limit = protocol.registry.agentTools.maxOutputBytes;
  function moduleFor(bytes) {
    const json = JSON.stringify({ text: 'x'.repeat(bytes - Buffer.byteLength('{"text":""}')) });
    const body = [...Buffer.from(json)].flatMap(byte => [0x41, ...i(byte), 0x10, 2]);
    return wasm.compileRestricted(compile(2, [...body, 0x41, 0]), 2);
  }
  const atLimit = moduleFor(limit);
  assert.equal(wasm.executeRestricted(atLimit, 2, 'agent.tool@1', { tool: 'lookup', args: {} }, {}).text.length, limit - 11);
  const tooLarge = moduleFor(limit + 1);
  assert.throws(() => wasm.executeRestricted(tooLarge, 2, 'agent.tool@1', { tool: 'lookup', args: {} }, {}), /invalid_wasm_output/);
  assert.equal(Buffer.byteLength(wasm.executeRestricted(tooLarge, 2, 'tool.run@1', '', {})), limit + 1);
});

test('image sending schema supports a local file as well as a remote URL', () => {
  const schema = protocol.registry.schemas[protocol.registry.calls['message.sendImage@1'].inputSchema];
  assert.equal(protocol.validateSchemaValue({ chatId: 'synthetic-chat', file: 'C:/synthetic/image.png' }, schema), true);
  assert.equal(protocol.validateSchemaValue({ chatId: 'synthetic-chat', url: 'https://example.invalid/image.png' }, schema), true);
});

let failures = 0;
for (const { name, run } of cases) {
  try { run(); console.log('PASS ' + name); }
  catch (error) { failures++; console.error('FAIL ' + name + ': ' + error.message); }
}
assert.equal(failures, 0, `${failures} author contract regressions`);
console.log(JSON.stringify({ ok: true, tests: cases.length, pluginsExecuted: false, syntheticWasmOnly: true }));
