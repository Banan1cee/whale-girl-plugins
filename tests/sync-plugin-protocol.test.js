"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { sync } = require('../scripts/sync-plugin-protocol');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-skill-sync-'));
const market = path.join(temp, 'market'), host = path.join(temp, 'host');
fs.mkdirSync(host); fs.mkdirSync(market);
const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (root, file, content) => { const full = path.join(root, file); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, content); };
for (const root of [host, market]) {
  git(root, 'init'); git(root, 'config', 'user.email', 'fixture@example.com'); git(root, 'config', 'user.name', 'Synthetic fixture');
  git(root, 'config', 'core.autocrlf', 'false');
}
const registry = require('../protocol.json').registry;
write(host, 'src/services/pluginProtocolRegistry.json', JSON.stringify(registry));
write(host, 'src/services/pluginProtocol.js', "module.exports = require('../../package.json').version;\n");
write(host, 'src/services/unifiedWasm.js', "module.exports = 'committed';\n");
write(host, 'package.json', '{"version":"4.3.0","updateEpoch":1}');
git(host, 'add', '.'); git(host, 'commit', '-m', 'fixture');
const commit = git(host, 'rev-parse', 'HEAD');
// A dirty working tree must never be published under the clean commit's identity.
write(host, 'src/services/unifiedWasm.js', 'dirty working tree');
const prefix = 'scripts/skills/whale-plugin-author/';
write(market, prefix + 'source.json', JSON.stringify({ host: { commit: 'historical' }, upstream: [
  { source: 'src/services/pluginProtocol.js', file: 'scripts/lib/pluginProtocol.js' },
  { source: 'src/services/unifiedWasm.js', file: 'scripts/lib/unifiedWasm.js' },
  { source: 'docs/removed.md', file: 'references/protocol.md', sha256: 'historical' },
], marketUpstream: [{ file: 'protocol.json' }, { file: 'validate.py' }], contentHashes: {} }));
write(market, prefix + 'SKILL.md', 'skill\r\n');
write(market, prefix + 'references/new-rule.md', 'new rule\r\n');
write(market, prefix + 'references/protocol.md', 'maintained historical adaptation\n');
write(market, prefix + 'scripts/__pycache__/ignored.pyc', 'generated');
write(market, 'validate.py', '# validator\r\n');
write(market, 'protocol.json', '{}');
git(market, 'add', '.'); git(market, 'commit', '-m', 'fixture');
const options = { ref: commit, copiedAt: '2026-12-03' };
sync(market, host, options);
const read = file => fs.readFileSync(path.join(market, prefix, file), 'utf8');
const source = JSON.parse(read('source.json'));
assert.equal(source.host.commit, commit);
assert.equal(source.host.copiedAt, options.copiedAt);
assert.equal(read('scripts/lib/unifiedWasm.js'), "module.exports = 'committed';\n");
assert.equal(read('scripts/lib/pluginProtocol.js'), "module.exports = require('../../source.json').hostVersion;\n");
assert.equal(fs.readFileSync(path.join(host, 'src/services/unifiedWasm.js'), 'utf8'), 'dirty working tree');
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
assert.equal(source.contentHashes['references/new-rule.md'], sha256('new rule\n'));
assert.equal(source.contentHashes['scripts/__pycache__/ignored.pyc'], undefined);
assert.equal(source.upstream.find(item => item.source === 'docs/removed.md').commit, 'historical');
const wrapper = JSON.parse(fs.readFileSync(path.join(market, 'protocol.json'), 'utf8'));
assert.deepEqual(wrapper.registry, registry);
assert.equal(wrapper._source.sha256, sha256(JSON.stringify(registry, null, 2) + '\n'));
const before = read('source.json');
sync(market, host, options);
assert.equal(read('source.json'), before, 'same source commit and date must be reproducible');
assert.throws(() => sync(market, host, { ref: 'missing-ref' }));
assert.equal(read('source.json'), before, 'invalid source must not partially refresh skill');
console.log(JSON.stringify({ ok: true, sourcePinned: commit, artifactsRetained: temp }));

