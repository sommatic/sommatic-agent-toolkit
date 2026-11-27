---
name: sommatic-docs
description: Use when you need to read, search or cite the Sommatic AI documentation (workflows, nodes, expressions, AI artifacts, human in the loop, apps, Git Sync, Command Center, SDKs, API). Prefer this over scraping docs.sommatic.ai HTML.
---

# Reading the Sommatic AI docs

docs.sommatic.ai publishes everything as plain data for agents. Never scrape the HTML.

## Read a page

Every page has a Markdown twin: add `.md` to its path.

```bash
curl -s https://docs.sommatic.ai/en/workflows.md
curl -s https://docs.sommatic.ai/en/nodes/flow.if.md
curl -s https://docs.sommatic.ai/es/git-sync/packages.md   # Spanish; zh for Simplified Chinese
```

## Find a page

- `https://docs.sommatic.ai/llms.txt`: curated index with one line per page (also `/es/llms.txt`, `/zh/llms.txt`).
- `https://docs.sommatic.ai/llms-full.txt`: every written page in one file.
- `https://docs.sommatic.ai/catalog/manifest.json`: every page of every language as JSON
  (`pages[]`: `locale`, `slug`, `kind`, `product`, `title`, `description`, `url`, `markdown`). Filter it locally.

## Reference data

| Need | URL |
| --- | --- |
| Every node: config fields, ports, contracts, status, and `technical` (how it runs, ports with data, errors, example node) | `https://docs.sommatic.ai/catalog/nodes.json` |
| Public REST API (OpenAPI 3) | `https://docs.sommatic.ai/openapi/sommatic.json` |
| Command Center commands | `https://docs.sommatic.ai/catalog/commands.json` |
| Expressions: `api` (every variable and helper), `javascript` (built-ins), `verified` (example results) and the libraries (lodash, Luxon, JMESPath, JSONata) | `https://docs.sommatic.ai/catalog/expressions.json` |
| Git Sync JSON Schemas | `https://docs.sommatic.ai/schemas/git-sync/{package,environment,resource-header}.schema.json` |

## Rules

- Cite the page URL you used.
- Never invent node slugs, config fields, ports, expression variables or endpoints: look them up first.
- A node whose `status` is `partial` or `experimental` does not do everything its description promises; read its
  `statusNote` and do not rely on it in production.
- If your agent has the docs MCP server (`https://docs.sommatic.ai/mcp`) or the CLI (`npx @sommatic/cli docs <path>`),
  prefer them: they return the same Markdown and look up nodes, expressions and API operations directly.
