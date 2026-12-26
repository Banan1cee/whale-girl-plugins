'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createHash, randomUUID } = require('node:crypto');
const { once } = require('node:events');

const hostPath = process.env.WHALE_ROUTER_HOST_SOURCE;
const packagePath = process.env.WHALE_ROUTER_UNPACKED_ZIP;
const sha256 = value => createHash('sha256').update(value).digest('hex');

test('4.3 宿主运行 ZIP 入口，验证路由、FAQ 跨调用状态及停用', {
  skip: !hostPath || !packagePath,
}, async t => {
  const { UnifiedPluginRuntime } = require(path.join(hostPath, 'src/services/unifiedPluginRuntime'));
  const { UnifiedCapabilityDispatcher } = require(path.join(hostPath, 'src/services/unifiedCapabilityDispatcher'));
  const { PluginHost } = require(path.join(hostPath, 'src/services/pluginHost'));
  const core = require(path.join(hostPath, 'src/services/features/core'));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-router-host-'));
  const install = path.join(dataDir, 'plugins', 'model-router');
  fs.mkdirSync(path.join(install, 'data'), { recursive: true });
  const manifestBytes = fs.readFileSync(path.join(packagePath, 'plugin.json'));
  const source = fs.readFileSync(path.join(packagePath, 'plugin.js'));
  const manifest = JSON.parse(manifestBytes);
  for (const [name, bytes] of [['plugin.json', manifestBytes], ['plugin.js', source]]) {
    fs.writeFileSync(path.join(install, name), bytes);
  }

  const requests = [];
  let status = 200;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ url: request.url, body: JSON.parse(Buffer.concat(chunks)) });
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { content: '本地接口回复' } }] }));
  });
  server.listen(0, '127.0.0.1');
  const runtime = new UnifiedPluginRuntime({ dataDir, appVersion: '4.3.0', appEpoch: 1, logger: null });
  let stopBot = async () => {};
  t.after(async () => {
    await stopBot();
    await runtime.stop();
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 60 });
  });
  await once(server, 'listening');
  const settings = {
    routingPolicy: 'conservative', lightRouting: true, channel: '自定义',
    custom: { baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1', model: 'fixture-model' },
  };
  const writeGrant = enabled => fs.writeFileSync(path.join(install, 'grant.json'), JSON.stringify({
    enabled, epoch: randomUUID(), packageHash: sha256(Buffer.concat([manifestBytes, source])),
    level: 4, manifestHash: sha256(manifestBytes), entryHash: sha256(source),
    fullAccess: true, nodeFullConfirmed: true, chatConfirmed: false,
    approvedProviders: Object.keys(manifest.provides), approvedCalls: manifest.calls,
    approvedDataAccess: manifest.dataAccess, settings,
  }));
  const dispatcher = new UnifiedCapabilityDispatcher({ plugins: runtime, logger: null });
  const mainCalls = [];
  dispatcher.define('chat.generate@1', { builtin: async input => { mainCalls.push(input); return { text: '宿主原始生成' }; } });
  dispatcher.define('chat.pre_reply@1', { builtin: async () => ({ action: 'pass' }) });
  dispatcher.define('tool.run@1', { builtin: async () => null });
  const app = { plugins: runtime, capabilities: dispatcher, llm: { complete: async input => {
    mainCalls.push(input);
    return '主模型回复';
  } } };
  dispatcher.defineHost('model.complete@1', core.create(app)['model.complete@1']);
  const pluginHost = new PluginHost(app);
  runtime.hostCall = pluginHost.call.bind(pluginHost);

  const message = (text, senderId = 'first', platform = 'web', chatType = 'private') =>
    ({ platform, chatType, chatId: 'test-chat', senderId, text, replyToBot: false });
  const chat = (text, senderId, platform, chatType) => dispatcher.invoke('chat.generate@1', {
    message: message(text, senderId, platform, chatType),
    system: '宿主提示词',
    turns: [{ role: 'assistant', content: '此前的回复' }, { role: 'user', content: text }],
  });
  const gate = (text, senderId, platform, chatType) => dispatcher.invoke('chat.pre_reply@1',
    { message: message(text, senderId, platform, chatType), localWechat: false });
  const tool = (input) => dispatcher.runTool('model-router', input);

  writeGrant(true);
  assert.equal(runtime.installed().length, 1);
  assert.equal((await dispatcher.runTool('model-router', { text: '早安！' })).model, 'fixture-model');
  assert.deepEqual(await chat('早安！'), { text: '本地接口回复' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/v1/chat/completions');
  assert.equal(requests[0].body.messages[1].content, '早安！');
  assert.doesNotMatch(JSON.stringify(requests[0]), /宿主提示词|此前的回复/);
  assert.equal(mainCalls.length, 0);

  assert.deepEqual(await chat('比较这两种方案'), { text: '宿主原始生成' });
  assert.equal(requests.length, 1);
  assert.equal(mainCalls[0].system, '宿主提示词');
  assert.equal(mainCalls[0].turns[0].content, '此前的回复');
  status = 429;
  assert.deepEqual(await chat('你好'), { text: '宿主原始生成' });
  assert.equal(requests.length, 2);
  assert.equal(mainCalls.length, 2);

  settings.channel = 'Gemini';
  settings.gemini = { apiKey: 'fixture-key' };
  writeGrant(true);
  assert.equal((await dispatcher.runTool('model-router', { text: '早安！' })).channel, 'Gemini');

  settings.replyMode = 'faq';
  settings.faqFallback = '请联系人工';
  writeGrant(true);
  const csv = '编号,标准问题,相似问法,关键词,预设答案\n'
    + 'refund,怎么申请退款,我要退款,退款,"提交订单号, 并说明原因。\n客服会联系你。"\n'
    + 'refund-time,退款多久到账,多久到账,退款,预计三个工作日。';
  const localData = path.join(install, 'data');
  fs.writeFileSync(path.join(localData, 'faq-import.csv'), csv, 'utf8');
  const preview = await tool({ action: 'faqPreviewImport', source: 'file' });
  assert.equal(preview.added, 2);
  assert.ok(preview.token);
  assert.equal((await tool({ action: 'faqStatus' })).total, 0);
  assert.equal((await tool({ action: 'faqConfirmImport', token: 'invalid' })).ok, false);
  assert.equal((await tool({ action: 'faqConfirmImport', token: preview.token })).total, 2);
  assert.equal((await tool({ action: 'faqConfirmImport', token: preview.token })).ok, false);
  assert.equal((await tool({ action: 'faqPreview', question: '我要退款' })).result, 'answer');
  assert.match((await chat('我要退款')).text, /提交订单号, 并说明原因。\n客服会联系你。/);
  assert.deepEqual(await chat('营业时间'), { text: '请联系人工' });
  assert.match((await chat('退款问题')).text, /1\. 怎么申请退款[\s\S]*2\. 退款多久到账/);
  assert.deepEqual(await gate('１'), { action: 'wake' });
  assert.deepEqual(await gate('1', 'second'), { action: 'pass' });
  assert.deepEqual(await gate('1', 'first', 'wechat'), { action: 'pass' });
  assert.match((await chat('9')).text, /请回复 1 到 2/);
  assert.deepEqual(await chat('选2'), { text: '预计三个工作日。' });
  assert.deepEqual(await gate('2'), { action: 'pass' });
  assert.match((await chat('退款问题')).text, /请回复编号/);
  const menusPath = path.join(localData, 'faq-menus.json');
  const menus = JSON.parse(fs.readFileSync(menusPath));
  menus[0].until = Date.now() - 1;
  fs.writeFileSync(menusPath, JSON.stringify(menus));
  assert.deepEqual(await gate('1'), { action: 'pass' });
  fs.writeFileSync(menusPath, '{corrupted');
  assert.match((await chat('我要退款')).text, /提交订单号/);
  assert.match((await chat('退款问题')).text, /请回复编号/, '损坏的菜单缓存不会挡住问答');

  const legacy = { version: 1, entries: [{ id: 'refund-time', question: '退款多久到账',
    aliases: ['多久到账'], keywords: ['退款'], answer: '新版答复。' }] };
  fs.writeFileSync(path.join(localData, 'faq-import.json'), JSON.stringify(legacy));
  const legacyPreview = await tool({ action: 'faqPreviewImport', source: 'legacy' });
  assert.equal(legacyPreview.updated, 1);
  assert.ok(legacyPreview.token);
  assert.deepEqual(await chat('退款多久到账'), { text: '预计三个工作日。' });
  assert.equal((await tool({ action: 'faqConfirmImport', token: legacyPreview.token })).total, 2);
  assert.deepEqual(await chat('退款多久到账'), { text: '新版答复。' });
  assert.equal((await tool({ action: 'faqDelete', id: 'refund' })).ok, false);
  const duplicate = await tool({ action: 'faqPreviewImport', csv: csv + '\nrefund,其它问题,,,其它答案' });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.token, null);
  assert.equal((await tool({ action: 'faqList' })).total, 2);
  assert.equal(requests.length, 2);
  assert.equal(mainCalls.length, 2);

  assert.deepEqual(await chat('复杂任务', 'first', 'web', 'group'), { text: '宿主原始生成' });
  settings.replyMode = 'chat';
  writeGrant(true);
  assert.deepEqual(await chat('继续回答'), { text: '宿主原始生成' });
  assert.equal((await tool({ action: 'faqStatus' })).total, 2);
  assert.equal(mainCalls.length, 4);
  writeGrant(false);
  assert.deepEqual(await chat('早安！'), { text: '宿主原始生成' });
  assert.equal(requests.length, 2);
  assert.equal(mainCalls.length, 5);

  // Exercise the real chat entry point as well as calling providers directly.
  const { Bot } = require(path.join(hostPath, 'src/pipeline/bot'));
  const { Store } = require(path.join(hostPath, 'src/memory/store'));
  const { DEFAULT_CONFIG } = require(path.join(hostPath, 'src/infra/config'));
  const config = structuredClone(DEFAULT_CONFIG);
  config.features.plugins = true;
  config.paths = { root: dataDir, dataDir, configFile: path.join(dataDir, 'config.json') };
  const store = new Store({ file: path.join(dataDir, 'store.json'), limits: config.memory });
  const llm = { model: 'test-main', isMock: false, describe: () => ({}),
    complete: async request => app.llm.complete(request) };
  const bot = new Bot({ config, store, llm, version: '4.3.0', logger: null });
  stopBot = async () => { await bot.pluginRuntime.stop(); store.close(); };
  const botHost = new PluginHost({ ...app, plugins: bot.pluginRuntime, capabilities: bot.capabilities });
  bot.capabilities.defineHost('model.complete@1', core.create({ llm })['model.complete@1']);
  bot.pluginRuntime.hostCall = botHost.call.bind(botHost);
  bot.searchForChat = async () => ({ text: '', items: [], status: 'empty' });
  const send = (body, extra = {}) => bot.handle({
    ...message(body, 'fixture-user'), senderName: '测试', msgId: randomUUID(), ...extra,
  });
  settings.channel = '自定义';
  status = 200;
  writeGrant(true);
  assert.equal((await send('早安！', { replyToBot: true })).reply, '主模型回复', '引用上一条回复不能外发');
  assert.equal(requests.length, 2);
  const routeContextPath = path.join(localData, 'routing-context.json');
  const quotedUntil = JSON.parse(fs.readFileSync(routeContextPath)).find(row => row.quoted).until;
  assert.equal((await send('谢谢！')).reply, '本地接口回复', '普通问候仍可走轻量渠道');
  assert.equal(requests.length, 3);
  assert.equal((await send('早安！')).reply, '本地接口回复', '宿主明确标记未引用时，独立处理同文新消息');
  assert.equal(JSON.parse(fs.readFileSync(routeContextPath)).find(row => row.quoted).until, quotedUntil);
  const priorProviders = Object.keys(manifest.provides).filter(name => name !== 'chat.pre_reply@1');
  const grantPath = path.join(install, 'grant.json');
  const grant = JSON.parse(fs.readFileSync(grantPath));
  fs.writeFileSync(grantPath, JSON.stringify({ ...grant, epoch: randomUUID(), approvedProviders: priorProviders }));
  assert.equal((await send('哈喽')).reply, '本地接口回复', '新版宿主直接提供未引用标记');

  assert.equal((await send('哈喽', { replyToBot: true })).reply, '主模型回复', '无门禁时引用仍不得外发');
  assert.equal(requests.length, 5);
  settings.replyMode = 'faq';
  writeGrant(true);
  assert.match((await send('退款问题')).reply, /2\. 退款多久到账/);
  const trigger = bot.computeTrigger.bind(bot);
  bot.computeTrigger = () => ({ wake: false, reason: 'fixture_no_wake' });
  assert.equal((await send('2')).reply, '新版答复。', '有效菜单由 gate 唤醒');
  assert.equal((await send('2')).action, 'ignore', '用过的编号不能再次唤醒');
  bot.computeTrigger = trigger;
  assert.equal(requests.length, 5);
});
