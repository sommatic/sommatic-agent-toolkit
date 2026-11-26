import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { DocsClient } from '@sommatic/cli/docs';
import worker, { handlerFor } from '../src/index.js';
import { fixtureFetch } from '../../cli/test/helpers.js';

const EXPECTED_TOOLS = [
  'get_api_endpoint',
  'get_expression',
  'get_git_sync_schema',
  'get_node',
  'list_commands',
  'list_expressions',
  'list_nodes',
  'read_page',
  'search_docs',
];

let client;

before(async () => {
  const docs = new DocsClient({ baseUrl: 'http://localhost:4610', fetch: fixtureFetch().fetch });
  const handler = handlerFor(docs);
  client = new Client({ name: 'sommatic-docs-test', version: '0.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://mcp.test/mcp'), {
      fetch: (input, init) => handler.fetch(new Request(input, init)),
    }),
  );
});

after(async () => {
  await client?.close();
});

const call = async (name, args) => {
  const result = await client.callTool({ name, arguments: args });
  return { ...result, body: result.content.map((block) => block.text).join('\n') };
};

test('exposes the nine read-only docs tools', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), EXPECTED_TOOLS);
  assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true));
});

test('search_docs lists pages with their URLs', async () => {
  const result = await call('search_docs', { query: 'ambientes', locale: 'es' });
  assert.equal(result.isError, undefined);
  assert.match(result.body, /Page: https:\/\/docs\.sommatic\.ai\/es\/git-sync\/environments-and-tokens\//);
});

test('read_page returns the Markdown with its source URL', async () => {
  const result = await call('read_page', { path_or_url: '/es/nodes/flow.if' });
  assert.match(result.body, /^Source: https:\/\/docs\.sommatic\.ai\/es\/nodes\/flow\.if\//);
  assert.match(result.body, /# If Condition/);
});

test('list_nodes and get_node cite the node pages', async () => {
  const list = await call('list_nodes', { family: 'flow' });
  assert.match(list.body, /flow\.if[\s\S]*https:\/\/docs\.sommatic\.ai\/en\/nodes\/flow\.if\//);

  const node = await call('get_node', { slug: 'ai.classify' });
  assert.match(node.body, /^Docs: https:\/\/docs\.sommatic\.ai\/en\/nodes\/ai\.classify\//);
  assert.equal(JSON.parse(node.body.slice(node.body.indexOf('{'))).slug, 'ai.classify');
});

test('get_api_endpoint resolves a concrete path', async () => {
  const result = await call('get_api_endpoint', { method: 'POST', path: '/workflow-orchestration/trigger/chain/test' });
  assert.match(result.body, /^POST \/workflow-orchestration\/trigger\/chain\/\{mode\}/);
  assert.match(result.body, /Docs: https:\/\/docs\.sommatic\.ai\/en\/api\/reference\/triggers\//);
});

test('get_git_sync_schema and list_commands cite their sources', async () => {
  const schema = await call('get_git_sync_schema', { kind: 'environment' });
  assert.match(schema.body, /Schema: https:\/\/docs\.sommatic\.ai\/schemas\/git-sync\/environment\.schema\.json/);

  const commands = await call('list_commands', { kind: 'read' });
  assert.match(commands.body, /Docs: https:\/\/docs\.sommatic\.ai\/en\/command-center\//);
});

test('list_expressions and get_expression cite the reference pages', async () => {
  const list = await call('list_expressions', { group: 'helpers' });
  assert.match(list.body, /\$ifEmpty\(value, fallback\)/);

  const expression = await call('get_expression', { name: '$ifEmpty' });
  assert.match(expression.body, /^Docs: https:\/\/docs\.sommatic\.ai\/en\/expressions\/reference\/helpers\/#if-empty/);
  assert.equal(JSON.parse(expression.body.slice(expression.body.indexOf('{'))).name, '$ifEmpty');

  const missing = await call('get_expression', { name: '$items()' });
  assert.equal(missing.isError, true);
});

test('errors come back as tool errors with suggestions', async () => {
  const result = await call('get_node', { slug: 'flow.iff' });
  assert.equal(result.isError, true);
  assert.match(result.body, /Unknown node "flow\.iff"[\s\S]*flow\.if/);
});

test('the Worker serves only /mcp', async () => {
  const notFound = await worker.fetch(new Request('http://docs.test/catalog/manifest.json'), {});
  assert.equal(notFound.status, 404);

  const info = await worker.fetch(new Request('http://docs.test/mcp', { headers: { accept: 'text/html' } }), { DOCS_BASE_URL: 'http://localhost:4610' });
  assert.equal((await info.json()).name, 'sommatic-docs');
});
