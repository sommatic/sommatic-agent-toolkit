/*
 * Keeps the three plugin packagings in step: same plugin name and version, the same docs MCP server, and skills that
 * match plugins/skills.lock.json byte for byte.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MCP_URL = 'https://docs.sommatic.ai/mcp';
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const cliVersion = read('cli/package.json').version;

const PACKAGINGS = [
  { agent: 'claude', marketplace: '.claude-plugin/marketplace.json', manifest: '.claude-plugin/plugin.json', mcp: '.mcp.json' },
  { agent: 'codex', marketplace: '.agents/plugins/marketplace.json', manifest: '.codex-plugin/plugin.json', mcp: '.mcp.json' },
  { agent: 'cursor', marketplace: '.cursor-plugin/marketplace.json', manifest: '.cursor-plugin/plugin.json', mcp: 'mcp.json' },
];

const sourcePath = (entry) => (typeof entry.source === 'string' ? entry.source : entry.source.path);

for (const packaging of PACKAGINGS) {
  test(`${packaging.agent}: marketplace points at a plugin named sommatic`, () => {
    const marketplace = read(packaging.marketplace);
    assert.equal(marketplace.name, 'sommatic');
    assert.equal(marketplace.plugins.length, 1);
    const [entry] = marketplace.plugins;
    assert.equal(entry.name, 'sommatic');
    assert.match(sourcePath(entry), /^\.\/plugins\//);
    assert.equal(sourcePath(entry).includes('..'), false);

    const pluginDir = join(ROOT, sourcePath(entry));
    const manifest = JSON.parse(readFileSync(join(pluginDir, packaging.manifest), 'utf8'));
    assert.equal(manifest.name, 'sommatic');
    assert.equal(manifest.version, cliVersion);
    assert.equal(manifest.license, 'Apache-2.0');
  });

  test(`${packaging.agent}: plugin declares the docs MCP server`, () => {
    const entry = read(packaging.marketplace).plugins[0];
    const config = JSON.parse(readFileSync(join(ROOT, sourcePath(entry), packaging.mcp), 'utf8'));
    assert.equal(config.mcpServers['sommatic-docs'].url, MCP_URL);
    if (packaging.agent !== 'cursor') {
      assert.equal(config.mcpServers['sommatic-docs'].type, 'http');
    }
  });

  test(`${packaging.agent}: skills match the lock file`, () => {
    const lock = read('plugins/skills.lock.json');
    const entry = read(packaging.marketplace).plugins[0];
    const skillsDir = join(ROOT, sourcePath(entry), 'skills');
    assert.deepEqual(readdirSync(skillsDir).sort(), lock.skills.map((skill) => skill.name).sort());
    for (const skill of lock.skills) {
      const content = readFileSync(join(skillsDir, skill.name, 'SKILL.md'));
      assert.equal(`sha256:${createHash('sha256').update(content).digest('hex')}`, skill.digest, `${packaging.agent}/${skill.name}`);
      assert.match(content.toString('utf8'), new RegExp(`^---\\nname: ${skill.name}\\n`));
      for (const file of skill.files ?? []) {
        const bytes = readFileSync(join(skillsDir, skill.name, file.path));
        assert.equal(`sha256:${createHash('sha256').update(bytes).digest('hex')}`, file.digest, `${packaging.agent}/${skill.name}/${file.path}`);
      }
    }
  });
}

test('no credentials or account ids in the Worker config', () => {
  const wrangler = readFileSync(join(ROOT, 'mcp/wrangler.toml'), 'utf8').replace(/^\s*#.*$/gm, '');
  assert.doesNotMatch(wrangler, /^\s*account_id\s*=/m);
  assert.doesNotMatch(wrangler, /api[_-]?token|secret/i);
  assert.equal(existsSync(join(ROOT, 'mcp/.dev.vars')), false);
});
