import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

const ROUTES = {
  '/catalog/manifest.json': 'manifest.json',
  '/catalog/nodes.json': 'nodes.json',
  '/catalog/commands.json': 'commands.json',
  '/catalog/expressions.json': 'expressions.json',
  '/openapi/sommatic.json': 'openapi.json',
  '/schemas/git-sync/environment.schema.json': 'environment.schema.json',
  '/en/workflows.md': 'en--workflows.md',
  '/en/nodes/flow.if.md': 'en--nodes--flow.if.md',
  '/es/nodes/flow.if.md': 'es--nodes--flow.if.md',
};

export const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8');

/** A fetch that serves the fixtures under any origin and records every requested URL. */
export const fixtureFetch = ({ overrides = {} } = {}) => {
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    calls.push(url.href);
    if (overrides[url.pathname]) {
      return new Response(overrides[url.pathname], { status: 200 });
    }

    const file = ROUTES[url.pathname];
    if (!file) {
      return new Response('Not found', { status: 404 });
    }

    return new Response(fixture(file), { status: 200, headers: { 'content-type': file.endsWith('.json') ? 'application/json' : 'text/markdown' } });
  };

  return { fetch: fetchImpl, calls };
};

export const captureStream = () => {
  const chunks = [];
  return { write: (chunk) => chunks.push(String(chunk)), text: () => chunks.join(''), isTTY: false };
};
