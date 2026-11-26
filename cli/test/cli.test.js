import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/cli.js';
import { captureStream, fixtureFetch } from './helpers.js';

const invoke = async (args, extra = {}) => {
  const stdout = captureStream();
  const stderr = captureStream();
  const { fetch } = fixtureFetch();
  const code = await run([...args, '--base-url', 'http://localhost:4610'], { stdout, stderr, fetch, env: {}, ...extra });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
};

test('docs <path> prints the Markdown of the page', async () => {
  const result = await invoke(['docs', 'es/nodes/flow.if']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /^# If Condition/);
  assert.match(result.stdout, /Source: https:\/\/docs\.sommatic\.ai\/es\/nodes\/flow\.if\//);
});

test('docs search --json returns structured results', async () => {
  const result = await invoke(['docs', 'search', 'ambientes', '--locale', 'es', '--json']);
  assert.equal(result.code, 0);
  const body = JSON.parse(result.stdout);
  assert.equal(body.query, 'ambientes');
  assert.equal(body.results[0].slug, 'git-sync/environments-and-tokens');
});

test('docs node prints the node page, --json the catalog entry', async () => {
  const text = await invoke(['docs', 'node', 'flow.if']);
  assert.equal(text.code, 0);
  assert.match(text.stdout, /# If Condition/);

  const json = await invoke(['docs', 'node', 'flow.if', '--json']);
  const body = JSON.parse(json.stdout);
  assert.equal(body.node.slug, 'flow.if');
  assert.equal(body.url, 'https://docs.sommatic.ai/en/nodes/flow.if/');
});

test('docs node with an unknown slug fails with suggestions', async () => {
  const text = await invoke(['docs', 'node', 'flow.iff']);
  assert.equal(text.code, 1);
  assert.match(text.stderr, /Unknown node "flow\.iff"[\s\S]*flow\.if/);

  const json = await invoke(['docs', 'node', 'flow.iff', '--json']);
  assert.equal(json.code, 1);
  assert.equal(JSON.parse(json.stdout).error.code, 'not_found');
});

test('docs api prints one operation', async () => {
  const result = await invoke(['docs', 'api', 'GET', '/workflow-orchestration/control-plane/flow-design/flow-definition/all']);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /^GET \/workflow-orchestration\/control-plane\/flow-design\/flow-definition\/\{queryselector\}/);
  assert.match(result.stdout, /Docs: https:\/\/docs\.sommatic\.ai\/en\/api\/reference\/workflow-design\//);
  assert.match(result.stdout, /queryselector \(path, required\)/);
});

test('usage errors exit with 2', async () => {
  assert.equal((await invoke(['docs', 'api', 'GET'])).code, 2);
  assert.equal((await invoke(['nope'])).code, 2);
  assert.equal((await invoke(['docs', '--bogus'])).code, 2);
  assert.equal((await invoke(['agent', 'setup', '--agent', 'vim'])).code, 2);
});

test('--version and --help', async () => {
  assert.match((await invoke(['--version'])).stdout, /^\d+\.\d+\.\d+/);
  const help = await invoke(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /sommatic agent setup/);
});

test('SOMMATIC_DOCS_URL sets the base URL', async () => {
  const stdout = captureStream();
  const { fetch, calls } = fixtureFetch();
  await run(['docs', 'workflows'], { stdout, stderr: captureStream(), fetch, env: { SOMMATIC_DOCS_URL: 'http://docs.test' } });
  assert.ok(calls.every((url) => url.startsWith('http://docs.test/')));
});
