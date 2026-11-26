# Publishing

Nothing in this repository is published automatically. The order matters: the docs portal turns each setup option
on (`ready: true` in `bsh.sommatic.client.docs/src/data/docs/agent-setup.ts`) only after its channel is live.

## 1. Skills from production

The vendored skills were last synced from a local portal build. Once `https://docs.sommatic.ai/.well-known/agent-skills/index.json`
is live, sync from production and commit the result:

```bash
npm run sync:skills
```

## 2. Docs MCP server (Cloudflare Worker)

Requirements: the `sommatic.ai` zone and the docs site on the Cloudflare account you deploy with, and either
`wrangler login` or `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, Workers Routes: Edit) in
the environment. No account id or token lives in `mcp/wrangler.toml`.

```bash
npm run deploy --workspace mcp
```

This creates the Worker `sommatic-docs-mcp` with the routes `docs.sommatic.ai/mcp` and `docs.sommatic.ai/mcp/*`. A
Worker route runs in front of the static site for those paths only; every other docs path keeps being served by the
site. Check it:

```bash
npm run mcp:smoke -- https://docs.sommatic.ai/mcp
```

Then set `ready: true` for the `codex` and `cursor` options in the portal.

## 3. `@sommatic/cli` on npm

Requirements: the `sommatic` organization on npmjs.com and an account with publish rights on it.

```bash
npm publish --workspace cli
```

`publishConfig.access` is already `public`. Check the result with `npx @sommatic/cli@latest --version`, then set
`ready: true` for the `auto` option in the portal.

## 4. Plugin marketplaces

The marketplaces are read straight from the public GitHub repository, so pushing `main` to
`github.com/sommatic/sommatic-agent-toolkit` publishes them:

- Claude Code: `claude plugin marketplace add sommatic/sommatic-agent-toolkit` then `claude plugin install sommatic@sommatic`.
  Validate before pushing with `claude plugin validate .` and `claude plugin validate ./plugins/claude`. Then set
  `ready: true` for the `claude` option in the portal. Listing in Anthropic's official plugin directory is a separate,
  optional submission.
- Codex: `codex plugin marketplace add sommatic/sommatic-agent-toolkit` then `codex plugin add sommatic@sommatic`.
- Cursor: public listing needs a submission and manual review at https://cursor.com/marketplace/publish. Until then,
  Cursor users connect through `~/.cursor/mcp.json` or the deeplink in the README.

## Versions

Keep `cli/package.json`, the three `plugin.json` files and the marketplaces' `metadata.version` on the same version;
`npm run test:plugins` fails if the plugin manifests drift from the CLI version.
