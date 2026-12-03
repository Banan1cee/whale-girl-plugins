"use strict";
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const normalize = value => value.toString('utf8').replace(/\r\n/g, '\n');
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
function contentFiles(directory, prefix = '') {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === '__pycache__' || entry.name === '.git' || entry.name.endsWith('.pyc')) return [];
    const name = prefix + entry.name;
    if (entry.isSymbolicLink()) throw new Error('skill symlink forbidden: ' + name);
    if (entry.isDirectory()) return contentFiles(path.join(directory, entry.name), name + '/');
    return ['source.json', 'installation.json'].includes(name) ? [] : [name];
  }).sort();
}

function sync(root, hostRoot, { ref = 'HEAD', copiedAt = new Date().toISOString().slice(0, 10) } = {}) {
  const git = (...args) => execFileSync('git', ['-C', hostRoot, ...args], { maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  // 只读固定提交，避免把宿主未提交的改动标成已合并协议。
  const commit = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').toString().trim();
  const readHost = file => normalize(git('show', commit + ':' + file));
  const registry = JSON.parse(readHost('src/services/pluginProtocolRegistry.json'));
  const hostPackage = JSON.parse(readHost('package.json'));
  const canonical = json(registry);
  const source = {
    repo: 'https://github.com/Banan1cee/whale_girl', commit,
    path: 'src/services/pluginProtocolRegistry.json', sha256: sha256(canonical), copiedAt,
    commitNote: '同步固定宿主提交的注册表、清单校验与受限 Wasm 实现；作者文档按当前市场规则维护。',
  };
  const skill = path.join(root, 'scripts/skills/whale-plugin-author');
  const sourceFile = path.join(skill, 'source.json');
  const manifest = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  const wrapper = json({ _source: source, registry });
  const writes = new Map([
    ['protocol.json', wrapper],
    ['scripts/skills/whale-plugin-author/protocol.json', wrapper],
    ['scripts/skills/whale-plugin-author/scripts/lib/protocol.json', wrapper],
    ['scripts/skills/whale-plugin-author/scripts/lib/pluginProtocolRegistry.json', canonical],
  ]);
  for (const item of manifest.upstream || []) item.commit ??= manifest.host.commit;
  for (const file of ['pluginProtocol.js', 'unifiedWasm.js']) {
    const sourcePath = 'src/services/' + file;
    const original = readHost(sourcePath);
    let adapted = original;
    if (file === 'pluginProtocol.js') {
      const from = "require('../../package.json').version";
      if (!original.includes(from)) throw new Error('host version adaptation changed; review pluginProtocol.js');
      adapted = original.replace(from, "require('../../source.json').hostVersion");
    }
    const bundledFile = 'scripts/lib/' + file;
    writes.set('scripts/skills/whale-plugin-author/' + bundledFile, adapted);
    const item = (manifest.upstream || []).find(row => row.file === bundledFile);
    if (item) Object.assign(item, { source: sourcePath, sha256: sha256(original), commit });
  }
  const registryItem = (manifest.upstream || []).find(row => row.file === 'scripts/lib/pluginProtocolRegistry.json');
  if (registryItem) Object.assign(registryItem, { sha256: source.sha256, commit });
  const validator = normalize(fs.readFileSync(path.join(root, 'validate.py')));
  writes.set('scripts/skills/whale-plugin-author/scripts/lib/market-validate.py', validator);
  // 先读完所有来源再写入；缺失来源或适配点变化时不留下半更新快照。
  for (const item of manifest.marketUpstream || []) {
    const relative = item.file;
    const content = writes.has(relative) ? writes.get(relative) : normalize(fs.readFileSync(path.join(root, relative)));
    item.sha256 = sha256(content);
  }
  manifest.marketCommit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  manifest.host = source;
  manifest.hostVersion = hostPackage.version;
  manifest.hostEpoch = hostPackage.updateEpoch ?? manifest.hostEpoch;
  for (const [file, content] of writes) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  // 枚举整个发布目录，新增参考文档/模板也必须参与完整性校验；换行口径与安装器一致。
  manifest.contentHashes = Object.fromEntries(contentFiles(skill).map(file => [file, sha256(normalize(fs.readFileSync(path.join(skill, file))))]));
  fs.writeFileSync(sourceFile, json(manifest));
  return { commit, sha256: source.sha256, files: Object.keys(manifest.contentHashes).length };
}

if (require.main === module) {
  try {
    const [hostRoot, ref = 'HEAD'] = process.argv.slice(2);
    if (!hostRoot || process.argv.length > 4) throw new Error('usage: node scripts/sync-plugin-protocol.js <host-root> [host-ref]');
    console.log(JSON.stringify(sync(path.resolve(__dirname, '..'), path.resolve(hostRoot), { ref })));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { sync };
