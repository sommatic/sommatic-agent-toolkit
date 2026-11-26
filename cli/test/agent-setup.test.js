import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../src/cli.js';
import { createSystem, planSetup } from '../src/agents/setup.js';
import { captureStream, fixtureFetch } from './helpers.js';

/** A throwaway HOME with fake agent binaries on PATH; `run` records commands instead of executing them. */
const sandbox = ({ binaries = [], dirs = [], responses = {} } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'sommatic-setup-'));
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  mkdirSync(home, { recursive: true });
  mkdirSync(bin, { recursive: true });
  for (const name of binaries) {
    writeFileSync(join(bin, name), '#!/bin/sh\nexit 0\n');
    chmodSync(join(bin, name), 0o755);
  }

  for (const dir of dirs) {
    mkdirSync(join(home, dir), { recursive: true });
  }

  const commands = [];
  const system = createSystem({
    env: { PATH: bin, HOME: home },
    home,
    platform: 'darwin',
    run: (command, args) => {
      const line = [command.split('/').at(-1), ...args].join(' ');
      commands.push(line);
      return { status: 0, stdout: responses[line] ?? '', stderr: '' };
    },
  });

  return { home, system, commands };
};

const setup = async (box, args, extra = {}) => {
  const stdout = captureStream();
  const stderr = captureStream();
  const code = await run(['agent', 'setup', ...args], { stdout, stderr, fetch: fixtureFetch().fetch, env: {}, system: box.system, stdin: { isTTY: false }, ...extra });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

test('with no agent installed the plan falls back to the skills CLI', () => {
  const box = sandbox({ binaries: ['npx'] });
  const plan = planSetup(box.system, { docsUrl: 'https://docs.sommatic.ai' });
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.actions[0].display, 'npx skills add https://docs.sommatic.ai');
  assert.match(plan.notes[0], /No Claude Code, Codex or Cursor/);
});

test('Claude Code gets the marketplace and the plugin; existing ones are skipped', () => {
  const fresh = sandbox({ binaries: ['claude'] });
  const plan = planSetup(fresh.system, {});
  assert.deepEqual(
    plan.actions.map((action) => action.display),
    ['claude plugin marketplace add sommatic/sommatic-agent-toolkit', 'claude plugin install sommatic@sommatic'],
  );
  assert.ok(plan.actions.every((action) => !action.skip));

  const installed = sandbox({
    binaries: ['claude'],
    responses: {
      'claude plugin marketplace list --json': JSON.stringify([{ name: 'sommatic' }]),
      'claude plugin list --json': JSON.stringify([{ id: 'sommatic@sommatic' }]),
    },
  });
  assert.ok(planSetup(installed.system, {}).actions.every((action) => action.skip));
});

test('agent setup without --yes outside a terminal changes nothing', async () => {
  const box = sandbox({ dirs: ['.cursor'] });
  const result = await setup(box, []);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /edits|creates/);
  assert.match(result.stderr, /--yes/);
  assert.equal(existsSync(join(box.home, '.cursor', 'mcp.json')), false);
});

test('agent setup --dry-run shows the plan and changes nothing', async () => {
  const box = sandbox({ binaries: ['claude'], dirs: ['.cursor'] });
  const result = await setup(box, ['--dry-run', '--yes']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /claude plugin install sommatic@sommatic/);
  assert.equal(box.commands.filter((line) => !line.endsWith('--json')).length, 0);
  assert.equal(existsSync(join(box.home, '.cursor', 'mcp.json')), false);
});

test('agent setup --yes merges the MCP server into an existing Cursor config and keeps a backup', async () => {
  const box = sandbox({ dirs: ['.cursor'] });
  const config = join(box.home, '.cursor', 'mcp.json');
  const original = { mcpServers: { other: { command: 'other-server' } }, extra: true };
  writeFileSync(config, JSON.stringify(original));

  const result = await setup(box, ['--yes']);
  assert.equal(result.code, 0);
  const written = JSON.parse(readFileSync(config, 'utf8'));
  assert.deepEqual(written.mcpServers.other, { command: 'other-server' });
  assert.deepEqual(written.mcpServers['sommatic-docs'], { url: 'https://docs.sommatic.ai/mcp' });
  assert.equal(written.extra, true);
  assert.deepEqual(JSON.parse(readFileSync(`${config}.bak`, 'utf8')), original);

  const again = await setup(box, ['--yes']);
  assert.equal(again.code, 0);
  assert.match(again.stdout, /Nothing to change/);
});

test('an invalid Cursor config is never overwritten', async () => {
  const box = sandbox({ dirs: ['.cursor'] });
  const config = join(box.home, '.cursor', 'mcp.json');
  writeFileSync(config, '{ not json');
  const result = await setup(box, ['--yes']);
  assert.match(result.stdout, /not valid JSON/);
  assert.equal(readFileSync(config, 'utf8'), '{ not json');
});

test('Codex: the codex CLI registers the server; without it the TOML is appended', async () => {
  const withCli = sandbox({ binaries: ['codex'] });
  await setup(withCli, ['--yes', '--mcp-url', 'http://localhost:8787/mcp']);
  assert.ok(withCli.commands.includes('codex mcp add sommatic-docs --url http://localhost:8787/mcp'));

  const withoutCli = sandbox({ dirs: ['.codex'] });
  const config = join(withoutCli.home, '.codex', 'config.toml');
  writeFileSync(config, 'model = "gpt-5"');
  const result = await setup(withoutCli, ['--yes']);
  assert.equal(result.code, 0);
  assert.equal(readFileSync(config, 'utf8'), 'model = "gpt-5"\n\n[mcp_servers.sommatic-docs]\nurl = "https://docs.sommatic.ai/mcp"\n');

  const again = planSetup(withoutCli.system, {});
  assert.ok(again.actions.every((action) => action.skip));
});

test('--agent limits the setup and a declined confirmation changes nothing', async () => {
  const box = sandbox({ binaries: ['claude'], dirs: ['.cursor'] });
  const result = await setup(box, ['--agent', 'cursor'], { confirm: async () => false });
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.stdout, /claude/);
  assert.equal(existsSync(join(box.home, '.cursor', 'mcp.json')), false);
});

test('--json reports the plan and the results', async () => {
  const box = sandbox({ binaries: ['claude'] });
  const result = await setup(box, ['--yes', '--json']);
  const body = JSON.parse(result.stdout);
  assert.equal(body.applied, true);
  assert.deepEqual(
    body.results.map((entry) => entry.status),
    ['done', 'done'],
  );
  assert.equal(body.detected.claude.found, true);
});

test('the skills fallback uses the --base-url docs origin', async () => {
  const box = sandbox({ binaries: ['npx'] });
  await run(['agent', 'setup', '--yes', '--base-url', 'http://localhost:4610'], {
    stdout: captureStream(),
    stderr: captureStream(),
    env: {},
    system: box.system,
  });
  assert.ok(box.commands.includes('npx skills add http://localhost:4610 --yes'));
});
