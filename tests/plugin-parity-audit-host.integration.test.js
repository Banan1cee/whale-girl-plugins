'use strict';

// 前五项是恢复行为验收；最后一项仍记录尚待修复的后台任务生命周期差异。
// WHALE_HOST_ROOT=<宿主源码目录> node tests/plugin-parity-audit-host.integration.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const HOST = process.env.WHALE_HOST_ROOT;
const MARKET = path.resolve(__dirname, '..');
const diagnostic = (name, fn, options = {}) => test(name, { skip: !HOST, ...options }, fn);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const message = text => ({ platform: 'web', chatType: 'private', chatId: 'audit-chat',
  senderId: 'audit-user', senderName: '测试用户', text, atMe: true, replyToBot: true,
  msgId: 'audit-message', chatTitle: '测试会话' });

function install(t, id, fixture) {
  const { UnifiedPluginRuntime } = require(path.join(HOST, 'src/services/unifiedPluginRuntime'));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-parity-audit-'));
  const dir = path.join(dataDir, 'plugins', id);
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const source = fixture || {
    manifest: fs.readFileSync(path.join(MARKET, 'plugins', id, 'plugin.json')),
    entry: fs.readFileSync(path.join(MARKET, 'plugins', id, 'plugin.js')),
  };
  const manifest = JSON.parse(source.manifest);
  fs.writeFileSync(path.join(dir, 'plugin.json'), source.manifest);
  fs.writeFileSync(path.join(dir, 'plugin.js'), source.entry);
  fs.writeFileSync(path.join(dir, 'grant.json'), JSON.stringify({
    enabled: true, epoch: randomUUID(), level: 4, fullAccess: true, nodeFullConfirmed: true,
    chatConfirmed: false, packageHash: sha256(Buffer.concat([source.manifest, source.entry])),
    manifestHash: sha256(source.manifest), entryHash: sha256(source.entry),
    approvedCalls: manifest.calls, approvedProviders: Object.keys(manifest.provides),
    approvedDataAccess: manifest.dataAccess || [], settings: {},
  }));
  const runtime = new UnifiedPluginRuntime({ dataDir, appVersion: '4.3.0', logger: null });
  t.after(() => runtime.stop());
  // 诊断目录只含合成输入；保留以便复核，避免诊断脚本执行递归删除。
  t.diagnostic('synthetic fixture: ' + dataDir);
  return { runtime, flow: runtime.read(id), dataDir };
}

function dispatcher(runtime) {
  const { UnifiedCapabilityDispatcher } = require(path.join(HOST, 'src/services/unifiedCapabilityDispatcher'));
  return new UnifiedCapabilityDispatcher({ plugins: runtime, logger: null });
}

function makeBot(t, capabilities) {
  const { Bot } = require(path.join(HOST, 'src/pipeline/bot'));
  const { Store } = require(path.join(HOST, 'src/memory/store'));
  const { DEFAULT_CONFIG } = require(path.join(HOST, 'src/infra/config'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-parity-bot-'));
  const config = structuredClone(DEFAULT_CONFIG);
  config.features.plugins = false;
  config.paths = { root: dir, dataDir: dir, configFile: path.join(dir, 'config.json') };
  fs.writeFileSync(config.paths.configFile, JSON.stringify(config));
  const store = new Store({ file: path.join(dir, 'store.json'), limits: config.memory });
  t.after(() => store.close());
  const llm = { isMock: false, model: 'audit-model', reload() {}, describe() { return {}; },
    complete: async () => '宿主正常回复', stream: async function* () { yield '宿主正常回复'; } };
  const bot = new Bot({ config, store, llm, logger: { error: value => t.diagnostic(value), info() {}, warn() {}, debug() {} }, mockChunkDelayMs: 0 });
  bot.rng = () => 0;
  bot.capabilities = capabilities;
  return bot;
}

diagnostic('恢复：锐评普通消息继续宿主原生生成', async t => {
  const legacy = require('../plugins/ruiping/legacy/plugin.js');
  const current = require('../plugins/ruiping/plugin.js');
  for (const settings of [{}, { inChat: false }]) {
    const msg = message('你好呀');
    assert.deepEqual(await legacy.hooks['chat.generate']({ message: msg, settings }), {});
    assert.deepEqual(await current.providers['chat.generate@1']({ message: msg }, { settings }), { action: 'pass' });
  }
  const { runtime, flow } = install(t, 'ruiping');
  assert.ok(flow);
  const cap = dispatcher(runtime);
  let builtinCalls = 0;
  cap.define('chat.generate@1', { builtin: async () => { builtinCalls++; return { text: '宿主正常回复' }; } });
  assert.deepEqual(await cap.invoke('chat.generate@1', { message: message('你好呀'), system: '', turns: [] }), { text: '宿主正常回复' });
  assert.equal(builtinCalls, 1);
  const bot = makeBot(t, { hasProviders: name => name === 'chat.generate@1',
    providers: name => name === 'chat.generate@1' ? [flow] : [],
    invoke: (...args) => cap.invoke(...args) });
  const result = await bot.handle(message('今天过得怎么样'));
  assert.equal(result.action, 'reply', JSON.stringify(result));
  assert.equal(result.reply, '宿主正常回复');
});

diagnostic('恢复：锐评未命中时继续原生搜索', async t => {
  const legacy = require('../plugins/ruiping/legacy/plugin.js');
  assert.deepEqual(await legacy.hooks['chat.search']({ message: message('你好呀'), settings: {} }), {});
  const { runtime } = install(t, 'ruiping');
  const cap = dispatcher(runtime);
  let builtinCalls = 0;
  cap.define('chat.search@1', { builtin: async () => { builtinCalls++; return { text: '原搜索', status: 'ok', items: [] }; } });
  const result = await cap.invoke('chat.search@1', { message: message('你好呀') });
  assert.equal(result.text, '原搜索');
  assert.equal(builtinCalls, 1);
});

diagnostic('恢复：多个生成路由依次放行，原生生成只调用一次', async t => {
  const { runtime, flow } = install(t, 'ruiping');
  const competing = { ...flow, id: 'audit-second-generator' };
  const cap = dispatcher({ installed: () => [flow, competing], invoke: (p, ...args) => runtime.invoke(flow, ...args) });
  let calls = 0;
  cap.define('chat.generate@1', { builtin: async () => { calls++; return { text: '原回复' }; } });
  assert.deepEqual(await cap.invoke('chat.generate@1', { message: message('你好呀'), system: '', turns: [] }), { text: '原回复' });
  assert.equal(calls, 1);
});

diagnostic('恢复：搜索将 freshness 传给实际搜索器', async () => {
  const core = require(path.join(HOST, 'src/services/features/core'));
  const calls = [];
  const handlers = core.create({ config: { websearch: {}, paths: {} } }, { search: async input => {
    calls.push(input); return { text: '合成资料', status: 'ok', items: [], attempts: ['fixture'], dateFilter: 'fixture' };
  } });
  await handlers['search.query@1']({ query: '固定审计关键词', freshness: 'today' }, null, {});
  await handlers['search.query@1']({ query: '固定审计关键词', freshness: 'year' }, null, {});
  assert.equal(calls[0].freshness, 'today');
  assert.equal(calls[1].freshness, 'year');
});

diagnostic('恢复：Bot 生成输入保留协议允许的消息身份字段', async t => {
  let observed;
  const bot = makeBot(t, {
    hasProviders: name => name === 'chat.generate@1',
    providers: name => name === 'chat.generate@1' ? [{ id: 'audit', dataAccess: [] }] : [],
    invoke: async (_name, input) => { observed = input.message; return { text: '合成回复' }; },
  });
  const result = await bot.handle(message('今天过得怎么样'));
  assert.equal(result.action, 'reply');
  for (const key of ['senderName', 'atMe', 'replyToBot', 'msgId', 'chatTitle']) {
    assert.equal(observed[key], message('')[key], key);
  }
});

diagnostic('差异：Windows 成功调用结束会终止 detached 后台子进程', async t => {
  const manifest = Buffer.from(JSON.stringify({ format: 'whale-plugin/1', level: 4,
    id: 'audit-worker', name: '审计样例', description: '合成后台任务诊断', author: 'audit', version: '1.0.0', minAppVersion: '4.3.0',
    entry: 'plugin.js', runtime: 'node-full', calls: [],
    provides: { 'tool.run@1': { mode: 'tool', scope: 'manual' } } }));
  const entry = Buffer.from("const fs=require('node:fs'); const {spawn}=require('node:child_process');" +
    "exports.providers={'tool.run@1':async()=>{const child=spawn(process.execPath,['-e'," +
    "\"require('node:fs').writeFileSync('started','yes');setTimeout(()=>require('node:fs').writeFileSync('completed','yes'),1500)\"]," +
    "{detached:true,windowsHide:true,stdio:'ignore'});child.unref();" +
    "for(let i=0;i<200&&!fs.existsSync('started');i++)await new Promise(r=>setTimeout(r,10));" +
    "return {started:fs.existsSync('started')};}};");
  const { runtime, flow, dataDir } = install(t, 'audit-worker', { manifest, entry });
  assert.ok(flow);
  const result = await runtime.invoke(flow, 'tool.run@1', {}, {});
  assert.equal(result.started, true, '子进程确实启动后才结束调用');
  await delay(1900);
  assert.equal(fs.existsSync(path.join(dataDir, 'plugins/audit-worker/data/completed')), false,
    '成功返回后渲染子进程仍被 taskkill /T 终止');
}, { skip: !HOST || process.platform !== 'win32' });


diagnostic('恢复：受管后台任务在真实 worker 返回后完成，重复请求不重启', async t => {
  const manifest = Buffer.from(JSON.stringify({format:'whale-plugin/1',level:4,id:'audit-managed',name:'受管任务验收',description:'合成后台任务',author:'audit',version:'1.0.0',minAppVersion:'4.3.0',entry:'plugin.js',runtime:'node-full',calls:['process.start@1','process.status@1','process.cancel@1'],provides:{'tool.run@1':{mode:'tool',scope:'manual'}}}));
  const entry = Buffer.from("exports.providers={'tool.run@1':(_i,c)=>c.host.call('process.start@1',{requestKey:'render-once',command:process.execPath,args:['-e',\"setTimeout(()=>require('node:fs').writeFileSync('completed','yes'),300)\"],timeoutMs:5000})};");
  const {runtime, flow, dataDir} = install(t,'audit-managed',{manifest,entry});
  assert.ok(flow);
  const cap=dispatcher(runtime);
  const {create}=require(path.join(HOST,'src/services/features/processes'));
  for(const [name,handler] of Object.entries(create({plugins:runtime}))) cap.defineHost(name,handler);
  runtime.hostCall=(name,input,plugin,options)=>cap.invokeHost(name,input,{plugin,...options});
  const task=await runtime.invoke(flow,'tool.run@1',{},{});
  await delay(800);
  assert.equal(fs.readFileSync(path.join(dataDir,'plugins/audit-managed/data/completed'),'utf8'),'yes');
  assert.equal(runtime.processes.status(task,flow).status,'completed');
  const replay=await runtime.invoke(flow,'tool.run@1',{},{});
  assert.equal(replay.taskId,task.taskId);
});
