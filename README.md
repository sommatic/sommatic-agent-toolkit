# sommatic-agent-toolkit

Official agent tools for Sommatic AI: the docs MCP server, the `@sommatic/cli` command line and plugins for Claude Code,
Codex and Cursor, so coding agents build on Sommatic AI from its documentation without scraping.

Everything here reads the static contract that [docs.sommatic.ai](https://docs.sommatic.ai/en/agents/) publishes for
agents: `/catalog/manifest.json` (every page of every language with its Markdown twin), `/catalog/nodes.json`,
`/catalog/commands.json`, `/openapi/sommatic.json`, `/schemas/git-sync/*.schema.json` and
`/.well-known/agent-skills/index.json`.

## Set up your agent

The quickest way detects Claude Code, Codex and Cursor and connects each one. It shows every command it will run and
every file it will change, and asks before applying:

```bash
npx @sommatic/cli agent setup
```

Use `--dry-run` to only see the plan, `--yes` to apply without asking and `--agent claude|codex|cursor|skills` to pick
agents. If no agent is found it falls back to `npx skills add https://docs.sommatic.ai`.

### Claude Code

The plugin brings the Sommatic AI skills and the docs MCP server.

```bash
claude plugin marketplace add sommatic/sommatic-agent-toolkit
```

```bash
claude plugin install sommatic@sommatic
```

Inside a session the same works with `/plugin marketplace add sommatic/sommatic-agent-toolkit`. To add only the MCP
server:

```bash
claude mcp add --transport http --scope user sommatic-docs https://docs.sommatic.ai/mcp
```

### Codex

```bash
codex mcp add sommatic-docs --url https://docs.sommatic.ai/mcp
```

Or in `~/.codex/config.toml`:

```toml
[mcp_servers.sommatic-docs]
url = "https://docs.sommatic.ai/mcp"
```

This repository is also a Codex plugin marketplace (`.agents/plugins/marketplace.json`, plugin in `plugins/codex`)
with the skills and the MCP server:

```bash
codex plugin marketplace add sommatic/sommatic-agent-toolkit
```

```bash
codex plugin add sommatic@sommatic
```

### Cursor

Add the server to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "sommatic-docs": {
      "url": "https://docs.sommatic.ai/mcp"
    }
  }
}
```

Or open this link in Cursor:
`cursor://anysphere.cursor-deeplink/mcp/install?name=sommatic-docs&config=eyJ1cmwiOiJodHRwczovL2RvY3Muc29tbWF0aWMuYWkvbWNwIn0=`

The Cursor plugin (`.cursor-plugin/marketplace.json`, plugin in `plugins/cursor`) adds the skills and a rule; to try
it before it is listed in the Cursor marketplace, copy `plugins/cursor` to `~/.cursor/plugins/local/sommatic` and
reload Cursor.

### Any other agent

```bash
npx skills add https://docs.sommatic.ai
```

The skills CLI needs Node 22.20 or later. Any MCP client that speaks streamable HTTP can use
`https://docs.sommatic.ai/mcp` directly.

## The docs MCP server

`https://docs.sommatic.ai/mcp`, streamable HTTP, no authentication, read-only. It serves clients of the 2025 and the
2026-07-28 protocol revisions.

| Tool                                 | Returns                                                                                             |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `search_docs(query, locale?, product?, limit?)` | Pages ranked by title, slug and description, with their URL and Markdown twin.             |
| `read_page(path_or_url, locale?)`    | The Markdown of a page, from a URL, a path (`/es/nodes/flow.if`) or a slug (`workflows`).           |
| `list_nodes(family?, status?)`       | Node slugs, names, families, status and summaries.                                                  |
| `get_node(slug)`                     | The full node reference: config fields, inputs, outputs, ports, status and output paths for expressions. |
| `list_expressions(group?)`           | Every expression variable and helper, grouped as the workflow editor groups them, plus JavaScript built-ins. |
| `get_expression(name)`               | One expression name (`$json`, `$('Node label')`, `$ifEmpty`, `Math.round`…): signature, parameters, return, errors, examples. |
| `get_api_endpoint(method, path)`     | One OpenAPI operation with parameters, body and responses; concrete or templated paths.             |
| `get_git_sync_schema(kind)`          | The JSON Schema of a Git Sync `package`, `environment` or `resource-header`.                       |
| `list_commands(kind?)`               | Command Center commands, `read` or `exec`.                                                          |

Every answer names the docs URL it comes from. Locales: `en` (default), `es`, `zh`.

## The CLI

```bash
npx @sommatic/cli docs workflows                    # a page as Markdown (also es/..., zh/..., or a full URL)
npx @sommatic/cli docs search "webhook trigger" --locale en
npx @sommatic/cli docs node ai.classify
npx @sommatic/cli docs api POST /workflow-orchestration/trigger/chain/test
npx @sommatic/cli docs expression '$ifEmpty'         # one expression name; no name lists them (--group date-time)
```

Every command takes `--json` and `--base-url <url>` (or `SOMMATIC_DOCS_URL`) to read another docs origin, for
example a local build at `http://localhost:4610`.

## Repository layout

| Path                               | What                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| `cli/`                             | `@sommatic/cli` (binary `sommatic`). `cli/src/docs/` is the docs client the MCP server reuses. |
| `mcp/`                             | The Cloudflare Worker that serves the MCP server at `docs.sommatic.ai/mcp`.            |
| `plugins/claude`, `plugins/codex`, `plugins/cursor` | One plugin per agent: skills + MCP server config (+ a rule for Cursor). |
| `.claude-plugin/marketplace.json`  | Claude Code marketplace.                                                              |
| `.agents/plugins/marketplace.json` | Codex marketplace.                                                                    |
| `.cursor-plugin/marketplace.json`  | Cursor marketplace.                                                                   |
| `plugins/skills.lock.json`         | Which skills the plugins carry, with their sha256, as published by the portal.        |

## Development

Node 22 or later.

```bash
npm install
```

```bash
npm run check
```

```bash
npm run mcp:dev
```

`npm run mcp:dev` starts the Worker with `wrangler dev` on `http://localhost:8787/mcp`, reading the docs from
`http://localhost:4610`. With it running, `npm run mcp:smoke` connects with the official MCP client and calls every
tool.

The skills are written in the docs portal, not here. After they change, copy them into the three plugins (the script
checks each file against the digest of the index):

```bash
npm run sync:skills
```

Use `node scripts/sync-skills.mjs --base-url http://localhost:4610` for a local portal and `--check` in CI.

See [PUBLISHING.md](PUBLISHING.md) for the release steps.

## License

[Apache-2.0](LICENSE)
