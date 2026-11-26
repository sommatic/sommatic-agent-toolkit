/*
 * End-to-end check of a running docs MCP server with the official MCP client: lists the tools and calls each one.
 * Usage: node scripts/smoke.mjs [mcp-url]   (default http://localhost:8787/mcp, the `wrangler dev` address)
 */
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const endpoint = new URL(process.argv[2] ?? process.env.MCP_URL ?? 'http://localhost:8787/mcp');

const CALLS = [
  ['search_docs', { query: 'webhook trigger', limit: 3 }],
  ['search_docs', { query: 'entornos git sync', locale: 'es', limit: 2 }],
  ['read_page', { path_or_url: 'https://docs.sommatic.ai/en/workflows/' }],
  ['read_page', { path_or_url: '/es/nodes/flow.if' }],
  ['list_nodes', { family: 'flow' }],
  ['list_nodes', { status: 'experimental' }],
  ['get_node', { slug: 'ai.classify' }],
  ['get_node', { slug: 'flow.iff' }],
  ['get_api_endpoint', { method: 'POST', path: '/workflow-orchestration/trigger/chain/test' }],
  ['get_git_sync_schema', { kind: 'environment' }],
  ['list_commands', { kind: 'exec' }],
];

const client = new Client({ name: 'sommatic-docs-smoke', version: '0.1.0' });
await client.connect(new StreamableHTTPClientTransport(endpoint));

const { tools } = await client.listTools();
console.log(`Connected to ${endpoint.href}: ${tools.length} tools (${tools.map((tool) => tool.name).join(', ')})\n`);

let failures = 0;
for (const [name, args] of CALLS) {
  const result = await client.callTool({ name, arguments: args });
  const body = result.content.map((block) => block.text ?? '').join('\n');
  const cites = /https?:\/\/\S+/.test(body);
  const expectedError = args.slug === 'flow.iff';
  const ok = expectedError ? Boolean(result.isError) && body.includes('Unknown node') : cites && !result.isError;
  failures += ok ? 0 : 1;
  const firstLines = body.split('\n').filter(Boolean).slice(0, 3).join(' | ');
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${JSON.stringify(args)}${result.isError ? ' (error)' : ''}\n     ${firstLines.slice(0, 220)}\n`);
}

await client.close();
console.log(failures ? `${failures} call(s) failed.` : 'All calls answered and cited a docs URL.');
process.exitCode = failures ? 1 : 0;
