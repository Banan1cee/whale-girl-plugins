'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..');
const NOW = Date.now();

function pluginDir(id) {
  return path.join(ROOT, 'plugins', id, 'plugin.js');
}

function manifest(id) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', id, 'plugin.json'), 'utf8').replace(/^\uFEFF/, ''));
}

function freshPlugin(id, cwd) {
  const file = pluginDir(id);
  process.chdir(cwd);
  delete require.cache[require.resolve(file)];
  return require(file);
}

function tempMarket() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-care-test-'));
  const plugins = path.join(root, 'plugins');
  fs.mkdirSync(path.join(plugins, 'care-plus', 'data'), { recursive: true });
  fs.mkdirSync(path.join(plugins, 'smart-care', 'data'), { recursive: true });
  return {
    root,
    carePlus: path.join(plugins, 'care-plus', 'data'),
    smartCare: path.join(plugins, 'smart-care', 'data'),
  };
}

function featureValue(state, key) {
  const base = state.base[key] !== false;
  const disabledBy = [...(state.leases[key] || [])].sort();
  return {
    key,
    path: key === 'proactiveCare' ? 'care.enabled' : 'features.' + key,
    label: key,
    desc: key,
    value: base && disabledBy.length === 0,
    baseValue: base,
    disabledBy,
    default: true,
    experimental: false,
    controllable: true,
    effect: 'runtime',
  };
}

function featureHost(pluginId, state, options = {}) {
  const calls = [];
  const sent = options.sent || [];
  const host = {
    calls,
    sent,
    call: async (name, input) => {
      calls.push({ name, input });
      if (name === 'features.control@1') {
        if (state.revoked) throw Object.assign(new Error('grant_revoked'), { code: 'grant_revoked' });
        const key = String(input && input.key || '');
        const owners = state.leases[key] || new Set();
        if (input.action === 'disable') owners.add(pluginId);
        if (input.action === 'release') owners.delete(pluginId);
        if (owners.size) state.leases[key] = owners;
        else delete state.leases[key];
        return { action: input.action, ...featureValue(state, key) };
      }
      if (name === 'features.read@1') {
        return { features: ['proactiveCare', 'careGroups', 'careOthers'].map(key => featureValue(state, key)) };
      }
      if (name === 'persona.read@1') return { name: '鲸鲸', ownerName: '主人', tone: '自然', style: '简短' };
      if (name === 'care.context@1') {
        return {
          enabled: true,
          targets: [],
          windows: [],
          everyMinutes: 0,
          jitterMinutes: 0,
          maxPerDay: 6,
        };
      }
      if (name === 'memory.recent@1') {
        const chatId = String(input && input.chatId || '');
        return { messages: [{ role: 'user', text: '旧消息-' + chatId, ts: NOW - 3 * 60 * 60 * 1000 }] };
      }
      if (name === 'model.complete@1') return { text: '今天还好吗？' };
      if (name === 'contacts.list@1') return { items: [{ wxid: 'wxid_user', name: '好友' }] };
      if (name === 'care.decide@1') {
        const target = options.target || null;
        return target
          ? { due: true, reason: 'ok', target, windows: [], gapMinutes: 1, waitMinutes: null, sentToday: 0, maxPerDay: 6 }
          : { due: false, reason: 'disabled', target: null, windows: [], gapMinutes: null, waitMinutes: null, sentToday: 0, maxPerDay: 6 };
      }
      if (name === 'search.query@1') return { text: '', items: [], status: 'empty' };
      if (name === 'message.send@1') {
        if (options.sendError) throw options.sendError;
        sent.push({ pluginId, input });
        return { id: pluginId + '-' + sent.length, status: 'queued', confirmed: false };
      }
      throw Object.assign(new Error('unexpected host call ' + name), { code: 'unexpected_call' });
    },
  };
  return host;
}

function featureState() {
  return { base: { proactiveCare: true }, leases: {}, revoked: false };
}

function revokeLeases(state) {
  state.revoked = true;
  state.leases = {};
}

test('care-plus establishes and releases the official proactive-care lease', async () => {
  const tmp = tempMarket();
  const state = featureState();
  const plugin = freshPlugin('care-plus', tmp.carePlus);
  const host = featureHost('care-plus', state);
  const ctx = { host, settings: {}, state: {} };

  assert.ok(plugin.providers['app.start@1'], 'care-plus must declare app.start@1');
  assert.ok(plugin.providers['app.stop@1'], 'care-plus must declare app.stop@1');
  assert.deepEqual(await plugin.providers['app.start@1']({ at: NOW, settings: {} }, ctx), {});
  assert.equal(featureValue(state, 'proactiveCare').value, false);
  assert.deepEqual(featureValue(state, 'proactiveCare').disabledBy, ['care-plus']);

  assert.deepEqual(await plugin.providers['app.stop@1']({ at: NOW, settings: {} }, ctx), {});
  assert.equal(featureValue(state, 'proactiveCare').value, true);
  assert.deepEqual(featureValue(state, 'proactiveCare').disabledBy, []);

  state.base.proactiveCare = false;
  await plugin.providers['app.start@1']({ at: NOW, settings: {} }, ctx);
  await plugin.providers['app.stop@1']({ at: NOW, settings: {} }, ctx);
  assert.equal(featureValue(state, 'proactiveCare').value, false, 'release must not enable a base-off feature');
});

test('care-plus release only removes its own runtime lease', async () => {
  const tmp = tempMarket();
  const state = featureState();
  const other = featureHost('other-care-plugin', state);
  await other.call('features.control@1', { action: 'disable', key: 'proactiveCare' });

  const plugin = freshPlugin('care-plus', tmp.carePlus);
  const host = featureHost('care-plus', state);
  const ctx = { host, settings: {}, state: {} };
  await plugin.providers['app.start@1']({ at: NOW, settings: {} }, ctx);
  assert.deepEqual(featureValue(state, 'proactiveCare').disabledBy, ['care-plus', 'other-care-plugin']);

  await plugin.providers['app.stop@1']({ at: NOW, settings: {} }, ctx);
  assert.equal(featureValue(state, 'proactiveCare').value, false);
  assert.deepEqual(featureValue(state, 'proactiveCare').disabledBy, ['other-care-plugin']);

  revokeLeases(state);
  await plugin.providers['app.stop@1']({ at: NOW, settings: {} }, ctx);
  assert.equal(featureValue(state, 'proactiveCare').disabledBy.includes('care-plus'), false);
});

test('care-plus stop after revocation is idempotent and never enables a base-off feature', async () => {
  const tmp = tempMarket();
  const state = featureState();
  state.base.proactiveCare = false;
  state.leases.proactiveCare = new Set(['care-plus']);
  revokeLeases(state);

  const plugin = freshPlugin('care-plus', tmp.carePlus);
  const host = featureHost('care-plus', state);
  const ctx = { host, settings: {}, state: {} };
  assert.deepEqual(await plugin.providers['app.stop@1']({ at: NOW, settings: {} }, ctx), {});
  assert.deepEqual(await plugin.providers['app.stop@1']({ at: NOW, settings: {} }, ctx), {});
  assert.equal(featureValue(state, 'proactiveCare').value, false);
  assert.deepEqual(featureValue(state, 'proactiveCare').disabledBy, []);
});

test('care-plus scans all configured targets and sends to the due one', async () => {
  const tmp = tempMarket();
  const state = featureState();
  const host = featureHost('care-plus', state);
  const plugin = freshPlugin('care-plus', tmp.carePlus);
  fs.writeFileSync(path.join(tmp.carePlus, 'care-plus-state.json'), JSON.stringify({
    firstSeenAt: NOW - 1000,
    lastTickAt: NOW - 1000,
    sessions: {
      wxid_too_soon: { nextAt: NOW + 60 * 60 * 1000, lastUsedAt: NOW, lastLines: [] },
      wxid_due: { nextAt: 0, lastUsedAt: NOW, lastLines: [] },
    },
  }));

  const out = await plugin.providers['tool.run@1']({
    action: 'tick',
    settings: {
      targets: 'wxid_too_soon,wxid_due',
      minIntervalMinutes: 1,
      maxIntervalMinutes: 1,
      maxPerDay: 5,
      bootSilentMinutes: 0,
      dryRun: false,
    },
  }, { host, settings: {}, state: {} });

  assert.equal(out.ok, true);
  assert.equal(out.chatId, 'wxid_due', JSON.stringify(out));
  const scanned = host.calls.filter(call => call.name === 'memory.recent@1').map(call => call.input.chatId);
  assert.ok(scanned.includes('wxid_too_soon'));
  assert.ok(scanned.includes('wxid_due'));
});

test('smart-care records recent chats in activeWxids', async () => {
  const tmp = tempMarket();
  const state = featureState();
  const host = featureHost('smart-care', state);
  const plugin = freshPlugin('smart-care', tmp.smartCare);
  await plugin.providers['chat.prompt@1']({
    system: 'system',
    message: { platform: 'wechat', chatType: 'group', chatId: 'room@chatroom', senderId: 'wxid_a', text: 'hi' },
    history: [],
  }, { host, settings: { autoCare: true, angryEnabled: false }, state: {} });

  await plugin.providers['task.tick@1']({ scheduledAt: NOW, now: NOW, settings: {} }, {
    host,
    settings: { autoCare: true, angryEnabled: false },
    state: {},
  });

  const decide = host.calls.filter(call => call.name === 'care.decide@1').at(-1);
  assert.ok(decide, 'task.tick must ask care.decide@1');
  assert.ok(decide.input.activeWxids.includes('room@chatroom'));
});

for (const target of [
  { wxid: 'wxid_shared_target', name: '同一联系人', isGroup: false },
  { wxid: '123@chatroom', name: '同一群聊', isGroup: true },
]) {
  test('care-plus and smart-care share a duplicate-send ledger for ' + (target.isGroup ? 'groups' : 'contacts'), async () => {
    const tmp = tempMarket();
    const state = featureState();
    const sent = [];
    const carePlus = freshPlugin('care-plus', tmp.carePlus);
    const careHost = featureHost('care-plus', state, { sent });
    const careOut = await carePlus.providers['tool.run@1']({
      action: 'tick',
      settings: {
        targets: target.wxid,
        minIntervalMinutes: 1,
        maxIntervalMinutes: 1,
        maxPerDay: 5,
        bootSilentMinutes: 0,
        dryRun: false,
      },
    }, { host: careHost, settings: {}, state: {} });
    assert.equal(careOut.ok, true);
    assert.equal(sent.length, 1);

    const smart = freshPlugin('smart-care', tmp.smartCare);
    const smartHost = featureHost('smart-care', state, { sent, target });
    await smart.providers['task.tick@1']({ scheduledAt: NOW, now: NOW, settings: {} }, {
      host: smartHost,
      settings: { enabled: true, autoCare: true, angryEnabled: false, outboundGapMinutes: 0 },
      state: {},
    });
    assert.equal(sent.length, 1, 'smart-care must not send to a target already handled by care-plus');
  });
}

test('default manifests declare the capabilities used by the restored behavior', () => {
  const care = manifest('care-plus');
  assert.ok(care.calls.includes('features.control@1'));
  assert.ok(care.provides['app.start@1']);
  assert.ok(care.provides['app.stop@1']);
  assert.ok(care.minAppVersion === '4.3.0');

  const smart = manifest('smart-care');
  assert.ok(smart.calls.includes('care.decide@1'));
  assert.ok(smart.calls.includes('features.read@1') === false, 'smart-care should not claim features.read unless used');
});

test('failed care-plus send releases its shared reservation for a later source', async () => {
  const tmp = tempMarket();
  const state = featureState();
  const sent = [];
  const carePlus = freshPlugin('care-plus', tmp.carePlus);
  const failingHost = featureHost('care-plus', state, {
    sent,
    sendError: Object.assign(new Error('queue unavailable'), { code: 'host_call_failed' }),
  });
  const result = await carePlus.providers['tool.run@1']({
    action: 'tick',
    settings: {
      targets: 'wxid_retry_target',
      minIntervalMinutes: 1,
      maxIntervalMinutes: 1,
      maxPerDay: 5,
      bootSilentMinutes: 0,
      dryRun: false,
    },
  }, { host: failingHost, settings: {}, state: {} });
  assert.equal(result.ok, false);

  const smart = freshPlugin('smart-care', tmp.smartCare);
  const smartHost = featureHost('smart-care', state, {
    sent,
    target: { wxid: 'wxid_retry_target', name: '可重试好友', isGroup: false },
  });
  await smart.providers['task.tick@1']({ scheduledAt: NOW, now: NOW, settings: {} }, {
    host: smartHost,
    settings: { enabled: true, autoCare: true, angryEnabled: false, outboundGapMinutes: 0 },
    state: {},
  });
  assert.equal(sent.length, 1, 'the failed reservation must not block another source forever');
});
