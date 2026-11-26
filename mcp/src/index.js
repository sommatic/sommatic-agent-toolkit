/*
 * Cloudflare Worker entry: serves the docs MCP server over streamable HTTP at /mcp. The Worker runs on the route
 * docs.sommatic.ai/mcp, in front of the static docs site, and reads the site's public catalog.
 */
import { createMcpHandler } from '@modelcontextprotocol/server';
import { DocsClient, DEFAULT_BASE_URL } from '@sommatic/cli/docs';
import { SERVER_INFO, createDocsServer } from './server.js';

const MCP_PATH = '/mcp';
const CACHE_TTL_SECONDS = 300;

const clients = new Map();
const handlers = new Map();

const docsClientFor = (baseUrl) => {
  if (!clients.has(baseUrl)) {
    const isPublic = baseUrl.startsWith('https://');
    clients.set(
      baseUrl,
      new DocsClient({
        baseUrl,
        cacheTtlMs: CACHE_TTL_SECONDS * 1000,
        fetchInit: isPublic ? { cf: { cacheTtl: CACHE_TTL_SECONDS, cacheEverything: true } } : {},
      }),
    );
  }

  return clients.get(baseUrl);
};

export const handlerFor = (docs) => {
  if (!handlers.has(docs)) {
    handlers.set(docs, createMcpHandler(() => createDocsServer(docs), { onerror: (error) => console.error('[sommatic-docs-mcp]', error.message) }));
  }

  return handlers.get(docs);
};

const info = (baseUrl) =>
  new Response(
    `${JSON.stringify({ ...SERVER_INFO, transport: 'streamable-http', endpoint: `${MCP_PATH}`, docs: baseUrl, setup: 'https://docs.sommatic.ai/en/agents/' }, null, 2)}\n`,
    { headers: { 'content-type': 'application/json; charset=utf-8' } },
  );

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (path !== MCP_PATH) {
      return new Response('Not found\n', { status: 404 });
    }

    const baseUrl = env.DOCS_BASE_URL || DEFAULT_BASE_URL;
    const wantsHtml = request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html');
    if (wantsHtml) {
      return info(baseUrl);
    }

    return handlerFor(docsClientFor(baseUrl)).fetch(request);
  },
};
