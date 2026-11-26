import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DocsClient, DocsError, findEndpoint, resolvePageRef, resolveRefs, searchPages, tokenize } from '../src/docs/index.js';
import { fixture, fixtureFetch } from './helpers.js';

const manifest = JSON.parse(fixture('manifest.json'));
const openapi = JSON.parse(fixture('openapi.json'));
const LOCAL = 'http://localhost:4610';

const client = (options = {}) => {
  const server = fixtureFetch(options);
  return { docs: new DocsClient({ baseUrl: LOCAL, fetch: server.fetch, ...options.client }), calls: server.calls };
};

test('tokenize folds case and accents and splits CJK into bigrams', () => {
  assert.deepEqual(tokenize('Configuración IF'), ['configuracion', 'if']);
  assert.deepEqual(tokenize('工作流'), ['工作', '作流']);
});

test('searchPages ranks the matching node first and honours locale and product', () => {
  const [first] = searchPages(manifest.pages, 'if condition', { locale: 'en' });
  assert.equal(first.slug, 'nodes/flow.if');
  assert.equal(first.url, 'https://docs.sommatic.ai/en/nodes/flow.if/');

  const spanish = searchPages(manifest.pages, 'ambientes', { locale: 'es' });
  assert.equal(spanish[0].slug, 'git-sync/environments-and-tokens');

  const onlyGitSync = searchPages(manifest.pages, 'packages', { locale: 'en', product: 'git-sync' });
  assert.ok(onlyGitSync.length > 0);
  assert.ok(onlyGitSync.every((page) => page.product === 'git-sync'));
});

test('searchPages finds Chinese titles', () => {
  const [first] = searchPages(manifest.pages, '工作流', { locale: 'zh' });
  assert.equal(first.slug, 'workflows');
});

test('searchPages returns nothing for an empty query', () => {
  assert.deepEqual(searchPages(manifest.pages, '  ', { locale: 'en' }), []);
});

test('resolvePageRef accepts URLs, paths and slugs', () => {
  assert.deepEqual(resolvePageRef('https://docs.sommatic.ai/es/nodes/flow.if/', manifest), { locale: 'es', slug: 'nodes/flow.if' });
  assert.deepEqual(resolvePageRef('http://localhost:4610/en/workflows.md', manifest), { locale: 'en', slug: 'workflows' });
  assert.deepEqual(resolvePageRef('/zh/git-sync/packages', manifest), { locale: 'zh', slug: 'git-sync/packages' });
  assert.deepEqual(resolvePageRef('workflows', manifest), { locale: 'en', slug: 'workflows' });
  assert.deepEqual(resolvePageRef('workflows', manifest, { locale: 'es' }), { locale: 'es', slug: 'workflows' });
  assert.equal(resolvePageRef('/en/', manifest), null);
  assert.equal(resolvePageRef('', manifest), null);
});

test('findEndpoint matches concrete, templated and server-prefixed paths', () => {
  const concrete = findEndpoint(openapi, 'GET', '/workflow-orchestration/control-plane/flow-design/flow-definition/all');
  assert.equal(concrete.ok, true);
  assert.equal(concrete.path, '/workflow-orchestration/control-plane/flow-design/flow-definition/{queryselector}');

  const create = findEndpoint(openapi, 'post', '/workflow-orchestration/control-plane/flow-design/flow-definition/');
  assert.equal(create.ok, true);
  assert.equal(create.path, '/workflow-orchestration/control-plane/flow-design/flow-definition/');

  const prefixed = findEndpoint(openapi, 'POST', 'https://api.sommatic.ai/workflow-orchestration/trigger/chain/test?x=1');
  assert.equal(prefixed.path, '/workflow-orchestration/trigger/chain/{mode}');
});

test('findEndpoint explains wrong methods and unknown paths', () => {
  const wrongMethod = findEndpoint(openapi, 'DELETE', '/workflow-orchestration/trigger/chain/test');
  assert.equal(wrongMethod.ok, false);
  assert.match(wrongMethod.message, /Available: POST \/workflow-orchestration\/trigger\/chain\/\{mode\}/);

  const unknown = findEndpoint(openapi, 'GET', '/workflow-orchestration/trigger/nothing/here/at/all');
  assert.equal(unknown.ok, false);
  assert.ok(unknown.suggestions.length > 0);

  assert.equal(findEndpoint(openapi, 'FETCH', '/x').ok, false);
});

test('resolveRefs inlines local references and stops at cycles', () => {
  const document = { components: { schemas: { Node: { type: 'object', properties: { child: { $ref: '#/components/schemas/Node' } } } } } };
  const resolved = resolveRefs({ $ref: '#/components/schemas/Node' }, document);
  assert.equal(resolved.type, 'object');
  assert.deepEqual(resolved.properties.child, { $ref: '#/components/schemas/Node' });
});

test('DocsClient caches the manifest and rewrites public URLs to the base URL', async () => {
  const { docs, calls } = client();
  await docs.search('workflows');
  await docs.search('git sync');
  const page = await docs.readPage('https://docs.sommatic.ai/en/workflows/');
  assert.equal(calls.filter((url) => url.endsWith('/catalog/manifest.json')).length, 1);
  assert.ok(calls.includes(`${LOCAL}/en/workflows.md`));
  assert.equal(page.url, 'https://docs.sommatic.ai/en/workflows/');
  assert.match(page.markdown, /^# Workflows/);
});

test('DocsClient refetches after the cache window', async () => {
  let now = 0;
  const { docs, calls } = client({ client: { cacheTtlMs: 1000, now: () => now } });
  await docs.manifest();
  now = 2000;
  await docs.manifest();
  assert.equal(calls.length, 2);
});

test('readPage of a missing page suggests close pages', async () => {
  const { docs } = client();
  await assert.rejects(docs.readPage('/en/git-sync/environment'), (error) => {
    assert.ok(error instanceof DocsError);
    assert.equal(error.code, 'not_found');
    assert.ok(error.suggestions.some((entry) => entry.slug === 'git-sync/environments-and-tokens'));
    return true;
  });
});

test('DocsClient refuses an unknown catalog version', async () => {
  const { docs } = client({ overrides: { '/catalog/manifest.json': JSON.stringify({ ...manifest, version: 2 }) } });
  await assert.rejects(docs.manifest(), /Unsupported catalog version 2/);
});

test('nodes: list, filter, get and suggest', async () => {
  const { docs } = client();
  const flow = await docs.listNodes({ family: 'flow' });
  assert.deepEqual(flow.nodes.map((node) => node.slug).sort(), ['flow.if', 'flow.try']);
  assert.equal(flow.nodes[0].url.startsWith('https://docs.sommatic.ai/en/nodes/'), true);

  const node = await docs.getNode('flow.if', { locale: 'es' });
  assert.equal(node.node.slug, 'flow.if');
  assert.equal(node.url, 'https://docs.sommatic.ai/es/nodes/flow.if/');

  await assert.rejects(docs.getNode('flow.iff'), (error) => error.suggestions.includes('flow.if'));
  await assert.rejects(docs.listNodes({ family: 'nope' }), /Unknown node family/);
});

test('api endpoints cite the API group page', async () => {
  const { docs } = client();
  const endpoint = await docs.getApiEndpoint('post', '/workflow-orchestration/trigger/chain/prod');
  assert.equal(endpoint.method, 'POST');
  assert.equal(endpoint.url, 'https://docs.sommatic.ai/en/api/reference/triggers/');
  assert.equal(JSON.stringify(endpoint.operation).includes('"$ref":"#/components/schemas/Response"'), false);
});

test('expressions: get by any spelling, list by group, explain what does not exist', async () => {
  const { docs } = client();
  const ifEmpty = await docs.getExpression('ifEmpty()', { locale: 'es' });
  assert.equal(ifEmpty.name, '$ifEmpty');
  assert.equal(ifEmpty.url, 'https://docs.sommatic.ai/es/expressions/reference/helpers/#if-empty');
  assert.equal(typeof ifEmpty.entry.summary, 'string');

  const accessor = await docs.getExpression('$("Node label")');
  assert.equal(accessor.group, 'node-reference');

  const round = await docs.getExpression('Math.round');
  assert.equal(round.group, 'javascript.math');

  await assert.rejects(docs.getExpression('$items()'), /does not exist in Sommatic AI expressions/);
  await assert.rejects(docs.getExpression('$jsonn'), (error) => error.suggestions.includes('$json'));

  const helpers = await docs.listExpressions({ group: 'helpers' });
  assert.deepEqual(helpers.groups.map((group) => group.id), ['helpers']);
  assert.equal(helpers.total, 1);
  await assert.rejects(docs.listExpressions({ group: 'nope' }), /Unknown expression group/);
});

test('git sync schemas and commands', async () => {
  const { docs } = client();
  const schema = await docs.getGitSyncSchema('environment');
  assert.equal(schema.source, 'https://docs.sommatic.ai/schemas/git-sync/environment.schema.json');
  assert.equal(schema.url, 'https://docs.sommatic.ai/en/git-sync/environments-and-tokens/');
  await assert.rejects(docs.getGitSyncSchema('nope'), /Unknown Git Sync schema/);

  const exec = await docs.listCommands({ kind: 'exec' });
  assert.ok(exec.commands.every((command) => command.kind === 'exec'));
  assert.equal(exec.url, 'https://docs.sommatic.ai/en/command-center/');
  assert.equal('reference' in exec.commands[0], false);
});
