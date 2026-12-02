'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const hostRoot = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !fs.existsSync(path.join(hostRoot, 'src/services/pluginProtocolRegistry.json'))) {
  throw new Error('usage: node scripts/sync-plugin-protocol.js <host-root>');
}
const hostFile = path.join(hostRoot, 'src/services/pluginProtocolRegistry.json');
const registry = JSON.parse(fs.readFileSync(hostFile, 'utf8'));
const commit = execFileSync('git', ['-C', hostRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const canonical = Buffer.from(JSON.stringify(registry, null, 2) + '\n');
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const source = {
  repo: 'https://github.com/Banan1cee/whale_girl',
  commit,
  path: 'src/services/pluginProtocolRegistry.json',
  sha256: sha256(canonical),
  copiedAt: '2026-12-02',
  commitNote: '同步 4.3.0 插件恢复接口：route/pass、受管进程、消息回执与受管转发、本轮语音、care 上下文及完整人设投影。',
};
const wrapper = Buffer.from(JSON.stringify({ _source: source, registry }, null, 2) + '\n');
for (const file of [
  'protocol.json',
  'scripts/skills/whale-plugin-author/protocol.json',
  'scripts/skills/whale-plugin-author/scripts/lib/protocol.json',
]) fs.writeFileSync(path.join(root, file), wrapper);
for (const file of [
  'scripts/skills/whale-plugin-author/scripts/lib/pluginProtocolRegistry.json',
]) fs.writeFileSync(path.join(root, file), canonical);

const sourceFile = path.join(root, 'scripts/skills/whale-plugin-author/source.json');
const manifest = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
manifest.host = source;
for (const item of manifest.marketUpstream || []) {
  const file = path.join(root, item.file);
  if (fs.existsSync(file)) item.sha256 = sha256(fs.readFileSync(file));
}
for (const file of Object.keys(manifest.contentHashes || {})) {
  const target = path.join(root, 'scripts/skills/whale-plugin-author', file);
  if (fs.existsSync(target)) manifest.contentHashes[file] = sha256(fs.readFileSync(target));
}
for (const [sourcePath, file] of [
  ['src/services/pluginProtocol.js', 'scripts/lib/pluginProtocol.js'],
  ['src/services/pluginProtocolRegistry.json', 'scripts/lib/pluginProtocolRegistry.json'],
]) {
  const item = (manifest.upstream || []).find(row => row.source === sourcePath);
  if (item) item.sha256 = sha256(fs.readFileSync(path.join(root, 'scripts/skills/whale-plugin-author', file)));
}
fs.writeFileSync(sourceFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(`synced protocol ${commit} ${source.sha256}`);
