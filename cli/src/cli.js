import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { readFileSync } from 'node:fs';
import { DocsClient, DocsError, DEFAULT_BASE_URL, formatEndpoint, formatExpressionList, formatSearchResults } from './docs/index.js';
import { AGENTS, DEFAULT_MCP_URL, applyPlan, createSystem, formatPlan, planSetup } from './agents/setup.js';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const HELP = `sommatic ${VERSION} - the Sommatic AI docs for people and coding agents

Usage:
  sommatic docs <path-or-url>            Print a docs page as Markdown (e.g. workflows, es/nodes/flow.if)
  sommatic docs search <query>           Search the docs [--locale en|es|zh] [--product <id>] [--limit <n>]
  sommatic docs node <slug>              Print the reference of a node (e.g. ai.classify)
  sommatic docs api <METHOD> <path>      Print one API operation from the OpenAPI document
  sommatic docs expression <name>        Print one expression name: $json, $ifEmpty, Math.round… (no name: list them) [--group <id>]
  sommatic agent setup                   Connect Claude Code, Codex and Cursor to the docs

Options:
  --json                Machine-readable output
  --base-url <url>      Docs origin (default ${DEFAULT_BASE_URL}, env SOMMATIC_DOCS_URL)
  --locale <locale>     Page language: en, es or zh
  --group <id>          docs expression: list only this group (e.g. date-time, helpers, javascript.string)
  -y, --yes             agent setup: apply without asking
  --dry-run             agent setup: show the plan and change nothing
  --agent <name>        agent setup: only this agent (claude, codex, cursor, skills); repeatable
  --mcp-url <url>       agent setup: MCP server to register (default ${DEFAULT_MCP_URL})
  -h, --help            Show this help
  -v, --version         Show the version
`;

const OPTIONS = {
  json: { type: 'boolean', default: false },
  'base-url': { type: 'string' },
  locale: { type: 'string' },
  product: { type: 'string' },
  group: { type: 'string' },
  limit: { type: 'string' },
  yes: { type: 'boolean', short: 'y', default: false },
  'dry-run': { type: 'boolean', default: false },
  agent: { type: 'string', multiple: true },
  'mcp-url': { type: 'string' },
  help: { type: 'boolean', short: 'h', default: false },
  version: { type: 'boolean', short: 'v', default: false },
};

class UsageError extends Error {}

const defaultConfirm = async (question, { stdin, stderr }) => {
  const prompt = createInterface({ input: stdin, output: stderr });
  try {
    const answer = await prompt.question(question);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
};

export const run = async (argv, io = {}) => {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const env = io.env ?? process.env;
  const out = (text) => stdout.write(text.endsWith('\n') ? text : `${text}\n`);

  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    stderr.write(`${error.message}\n\n${HELP}`);
    return 2;
  }

  const { values, positionals } = parsed;
  if (values.version) {
    out(VERSION);
    return 0;
  }

  if (values.help || !positionals.length) {
    out(HELP);
    return values.help ? 0 : 2;
  }

  const docs = new DocsClient({ baseUrl: values['base-url'] ?? env.SOMMATIC_DOCS_URL ?? DEFAULT_BASE_URL, fetch: io.fetch });
  const emit = (data, text) => out(values.json ? JSON.stringify(data, null, 2) : text);

  try {
    const [group, ...rest] = positionals;
    if (group === 'docs') {
      return await runDocs(docs, rest, values, emit);
    }

    if (group === 'agent') {
      return await runAgent(docs, rest, values, { ...io, stdout, stderr, env, emit, out });
    }

    throw new UsageError(`Unknown command "${group}".`);
  } catch (error) {
    if (error instanceof UsageError) {
      stderr.write(`${error.message}\n\n${HELP}`);
      return 2;
    }

    if (!(error instanceof DocsError)) {
      throw error;
    }

    if (values.json) {
      out(JSON.stringify({ error: { code: error.code, message: error.message, suggestions: error.suggestions } }, null, 2));
      return 1;
    }

    const suggestions = error.suggestions.map((entry) => (typeof entry === 'string' ? entry : `${entry.title}: ${entry.markdown}`));
    stderr.write(`${error.message}\n${suggestions.length ? `\nTry:\n${suggestions.map((entry) => `  ${entry}`).join('\n')}\n` : ''}`);
    return 1;
  }
};

const runDocs = async (docs, args, values, emit) => {
  const [subcommand, ...rest] = args;
  const locale = values.locale;

  if (!subcommand) {
    throw new UsageError('Missing a docs path, or one of: search, node, api, expression.');
  }

  if (subcommand === 'search') {
    const query = rest.join(' ');
    if (!query) {
      throw new UsageError('Usage: sommatic docs search <query>');
    }

    const limit = values.limit ? Number.parseInt(values.limit, 10) : 10;
    const results = await docs.search(query, { locale, product: values.product, limit: Number.isFinite(limit) && limit > 0 ? limit : 10 });
    emit({ query, results }, formatSearchResults(query, results));
    return 0;
  }

  if (subcommand === 'node') {
    if (rest.length !== 1) {
      throw new UsageError('Usage: sommatic docs node <slug>');
    }

    const { node, url, markdownUrl, source } = await docs.getNode(rest[0], { locale });
    if (values.json) {
      emit({ url, source, node });
      return 0;
    }

    const page = await docs.readPage(markdownUrl);
    emit(null, page.markdown);
    return 0;
  }

  if (subcommand === 'api') {
    if (rest.length !== 2) {
      throw new UsageError('Usage: sommatic docs api <METHOD> <path>');
    }

    const endpoint = await docs.getApiEndpoint(rest[0], rest[1], { locale });
    emit(endpoint, formatEndpoint(endpoint));
    return 0;
  }

  if (subcommand === 'expression' || subcommand === 'expressions') {
    if (rest.length > 1) {
      throw new UsageError('Usage: sommatic docs expression [<name>] [--group <id>]');
    }

    if (!rest.length) {
      const list = await docs.listExpressions({ group: values.group, locale });
      emit(list, formatExpressionList(list));
      return 0;
    }

    const expression = await docs.getExpression(rest[0], { locale });
    emit(expression, `${expression.name} (${expression.group})\nDocs: ${expression.url}\nMarkdown: ${expression.markdownUrl}\n\n${JSON.stringify(expression.entry, null, 2)}`);
    return 0;
  }

  if (rest.length) {
    throw new UsageError(`Unexpected arguments: ${rest.join(' ')}`);
  }

  const page = await docs.readPage(subcommand, { locale });
  emit(page, page.markdown);
  return 0;
};

const runAgent = async (docs, args, values, io) => {
  if (args[0] !== 'setup' || args.length !== 1) {
    throw new UsageError('Usage: sommatic agent setup [--yes] [--dry-run] [--agent <name>]');
  }

  const agents = values.agent ?? [];
  const unknown = agents.filter((agent) => !AGENTS.includes(agent));
  if (unknown.length) {
    throw new UsageError(`Unknown agent: ${unknown.join(', ')}. Use ${AGENTS.join(', ')}.`);
  }

  const system = io.system ?? createSystem({ env: io.env });
  const plan = planSetup(system, { agents, mcpUrl: values['mcp-url'] ?? DEFAULT_MCP_URL, docsUrl: docs.baseUrl, yes: values.yes });
  const pending = plan.actions.filter((action) => !action.skip);
  const summary = { detected: plan.detected, notes: plan.notes, actions: plan.actions.map(({ content, ...action }) => action) };

  if (!values.json) {
    io.out(`${formatPlan(plan)}\n`);
  }

  if (values['dry-run'] || !pending.length) {
    if (values.json) {
      io.out(JSON.stringify({ ...summary, applied: false }, null, 2));
    }

    return 0;
  }

  if (!values.yes) {
    const stdin = io.stdin ?? process.stdin;
    if (!stdin.isTTY && !io.confirm) {
      io.stderr.write('Not applied: run again with --yes to apply these changes, or in an interactive terminal to confirm them.\n');
      if (values.json) {
        io.out(JSON.stringify({ ...summary, applied: false }, null, 2));
      }

      return 1;
    }

    const confirm = io.confirm ?? defaultConfirm;
    const accepted = await confirm('Apply these changes? [y/N] ', { stdin, stderr: io.stderr });
    if (!accepted) {
      io.stderr.write('Nothing was changed.\n');
      return 1;
    }
  }

  const results = applyPlan(system, plan, { capture: values.json });
  if (values.json) {
    io.out(JSON.stringify({ ...summary, applied: true, results }, null, 2));
  } else {
    io.out(results.map((result) => `${result.status.padEnd(7)} ${result.agent}: ${result.summary}${result.error ? `\n        ${result.error}` : ''}`).join('\n'));
  }

  return results.some((result) => result.status === 'failed') ? 1 : 0;
};
