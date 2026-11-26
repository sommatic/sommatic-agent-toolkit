/*
 * The docs MCP server: nine read-only tools over the static contract of docs.sommatic.ai. Every answer names the
 * docs URL it comes from, so agents cite the page instead of paraphrasing from memory.
 */
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { DocsError, GIT_SYNC_SCHEMA_KINDS, formatCommands, formatEndpoint, formatExpressionList, formatNodeList, formatSearchResults } from '@sommatic/cli/docs';

export const SERVER_INFO = { name: 'sommatic-docs', version: '0.1.0' };

const INSTRUCTIONS = `Official documentation of Sommatic AI (workflows, nodes, expressions, AI artifacts, human in the loop, apps, Git Sync, Command Center, SDKs and the public API).
Search with search_docs, then read the page with read_page. Check node slugs, config fields, ports and output paths with get_node, expression variables and helpers with get_expression, and API calls with get_api_endpoint, before writing them: never invent them. Cite the URL each answer gives.`;

const LOCALE = z.enum(['en', 'es', 'zh']).optional().describe('Docs language: en (default), es or zh.');
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const text = (value) => ({ content: [{ type: 'text', text: value }] });
const json = (value) => JSON.stringify(value, null, 2);

const failure = (error) => {
  if (!(error instanceof DocsError)) {
    throw error;
  }

  const suggestions = (error.suggestions ?? []).map((entry) => (typeof entry === 'string' ? `- ${entry}` : `- ${entry.title}: ${entry.url}`));
  return { isError: true, content: [{ type: 'text', text: `${error.message}${suggestions.length ? `\n\nDid you mean:\n${suggestions.join('\n')}` : ''}` }] };
};

const guarded = (handler) => async (args) => {
  try {
    return await handler(args);
  } catch (error) {
    return failure(error);
  }
};

export const createDocsServer = (docs) => {
  const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS });

  server.registerTool(
    'search_docs',
    {
      title: 'Search the Sommatic AI docs',
      description: 'Lexical search over the titles, slugs and descriptions of every docs page (guides, node references, node families, API groups). Returns page URLs and their Markdown twins; read one with read_page.',
      inputSchema: z.object({
        query: z.string().min(1).describe('Words to look for, e.g. "webhook trigger" or "git sync environments".'),
        locale: LOCALE,
        product: z.string().optional().describe('Restrict to one product area, e.g. workflows, nodes, expressions, api, git-sync, command-center.'),
        limit: z.number().int().min(1).max(25).optional().describe('Maximum results (default 10).'),
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ query, locale, product, limit }) => text(formatSearchResults(query, await docs.search(query, { locale, product, limit })))),
  );

  server.registerTool(
    'read_page',
    {
      title: 'Read a docs page',
      description: 'Returns the Markdown of one docs page. Accepts a docs URL (HTML or .md), a path such as /es/nodes/flow.if, or a slug such as workflows/versions.',
      inputSchema: z.object({
        path_or_url: z.string().min(1).describe('Docs URL, path or slug.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ path_or_url: ref, locale }) => {
      const page = await docs.readPage(ref, { locale });
      return text(`Source: ${page.url}\n\n${page.markdown}`);
    }),
  );

  server.registerTool(
    'list_nodes',
    {
      title: 'List workflow nodes',
      description: 'Lists the workflow node operators of Sommatic AI with slug, name, family, status and a one-line summary.',
      inputSchema: z.object({
        family: z.string().optional().describe('Node family: ai, code, connectors, data, flow, hitl, identity, integrations, io, ops, triggers, workflow.'),
        status: z.enum(['available', 'partial', 'experimental']).optional().describe('Only nodes in this status.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ family, status, locale }) => text(formatNodeList(await docs.listNodes({ family, status, locale })))),
  );

  server.registerTool(
    'get_node',
    {
      title: 'Get a node reference',
      description: 'Full reference of one node as JSON: config fields (type, required, default, enum, accepts expressions), inputs, outputs, ports, status, required resources, its output API in expressions ($("Label").item.json.<path>) and what the worker really does.',
      inputSchema: z.object({
        slug: z.string().min(1).describe('Node slug, e.g. flow.if, ai.classify, io.http.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ slug, locale }) => {
      const { node, url, markdownUrl } = await docs.getNode(slug, { locale });
      return text(`Docs: ${url}\nMarkdown: ${markdownUrl}\n\n${json(node)}`);
    }),
  );

  server.registerTool(
    'get_api_endpoint',
    {
      title: 'Get an API operation',
      description: 'One operation of the Sommatic AI public API from its OpenAPI document, with parameters, request body and responses ($refs inlined). The path may be concrete (/.../flow-definition/all) or templated (/.../{queryselector}).',
      inputSchema: z.object({
        method: z.string().min(1).describe('HTTP method, e.g. GET or POST.'),
        path: z.string().min(1).describe('API path, e.g. /workflow-orchestration/trigger/chain/{mode}.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ method, path, locale }) => {
      const endpoint = await docs.getApiEndpoint(method, path, { locale });
      return text(`${formatEndpoint(endpoint)}\n\nOperation (JSON):\n${json(endpoint.operation)}`);
    }),
  );

  server.registerTool(
    'get_git_sync_schema',
    {
      title: 'Get a Git Sync JSON Schema',
      description: 'The JSON Schema that validates a Git Sync file: package (sommatic.json), environment (environments/<env>.json) or resource-header.',
      inputSchema: z.object({
        kind: z.enum(GIT_SYNC_SCHEMA_KINDS).describe('Which schema.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ kind, locale }) => {
      const result = await docs.getGitSyncSchema(kind, { locale });
      return text(`Schema: ${result.source}\nDocs: ${result.url}\n\n${json(result.schema)}`);
    }),
  );

  server.registerTool(
    'list_commands',
    {
      title: 'List Command Center commands',
      description: 'The deterministic Command Center commands: read commands observe, exec commands act. Each has an id, label, description and argument schema.',
      inputSchema: z.object({
        kind: z.enum(['read', 'exec']).optional().describe('Only read or only exec commands.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ kind, locale }) => text(formatCommands(await docs.listCommands({ kind, locale })))),
  );

  server.registerTool(
    'list_expressions',
    {
      title: 'List expression names',
      description: 'Every variable and helper usable inside {{ }} expressions, grouped as the workflow editor groups them (Input Data, Node Reference, Date & Time, Helpers…), plus the JavaScript built-ins. Names not listed do not exist.',
      inputSchema: z.object({
        group: z.string().optional().describe('Only one group, e.g. input-data, node-reference, date-time, helpers, javascript.string.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ group, locale }) => text(formatExpressionList(await docs.listExpressions({ group, locale })))),
  );

  server.registerTool(
    'get_expression',
    {
      title: 'Get an expression variable or helper',
      description: 'The contract of one expression name ($json, $("Node label"), $now, $ifEmpty, $jmespath, Math.round…) as JSON: signature, parameters, return value, errors, examples and notes, checked against the engine. Names that do not exist return what to use instead.',
      inputSchema: z.object({
        name: z.string().min(1).describe('Expression name, e.g. $json, $execution, $ifEmpty, String.prototype.padStart or Math.round.'),
        locale: LOCALE,
      }),
      annotations: READ_ONLY,
    },
    guarded(async ({ name, locale }) => {
      const expression = await docs.getExpression(name, { locale });
      return text(`Docs: ${expression.url}\nMarkdown: ${expression.markdownUrl}\n\n${json(expression.entry)}`);
    }),
  );

  return server;
};
