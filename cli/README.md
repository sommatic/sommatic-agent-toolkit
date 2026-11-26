# @sommatic/cli

Read the [Sommatic AI docs](https://docs.sommatic.ai) from the terminal and connect your coding agents to them.

```bash
npx @sommatic/cli agent setup
```

Detects Claude Code, Codex and Cursor, shows every command it will run and every file it will change, and asks before
applying (`--yes` to skip the question, `--dry-run` to only see the plan). Claude Code gets the `sommatic` plugin;
Codex and Cursor get the docs MCP server at `https://docs.sommatic.ai/mcp`; with no agent found it runs
`npx skills add https://docs.sommatic.ai`.

## Docs commands

```bash
sommatic docs <path-or-url>          # e.g. workflows, es/nodes/flow.if, https://docs.sommatic.ai/en/api/
sommatic docs search <query> [--locale en|es|zh] [--product <id>] [--limit <n>]
sommatic docs node <slug>            # e.g. ai.classify
sommatic docs api <METHOD> <path>    # e.g. GET /workflow-orchestration/control-plane/flow-design/flow-definition/all
sommatic docs expression [<name>]    # e.g. '$ifEmpty', "$('Node label')", Math.round; no name lists them [--group <id>]
```

All commands take `--json` and `--base-url <url>` (or `SOMMATIC_DOCS_URL`).

## As a library

```js
import { DocsClient } from '@sommatic/cli/docs';

const docs = new DocsClient();
const results = await docs.search('webhook trigger', { locale: 'en' });
const page = await docs.readPage(results[0].url);
```

Node 22 or later. Apache-2.0. Source: https://github.com/sommatic/sommatic-agent-toolkit
