---
name: sommatic-git-sync
description: Use when a Sommatic AI workflow or knowledge resource lives in a Git repository (Git Sync): creating or changing packages, sommatic.json manifests, environments/<env>.json files and @@env / @@ref / @@secret tokens, validating them, and deploying through pull requests, preview and apply.
---

# Sommatic AI Git Sync

Git is the source of truth. Each Sommatic AI installation reads one branch of the repository (for example dev reads
`development`, production reads `main`) and never writes to it.

## Repository contract

```text
<repo>/
├── <area>/                  # any folder with sommatic.json is a package
│   ├── sommatic.json
│   ├── workflows/<name>.json
│   └── knowledge/<name>.json
└── environments/
    ├── dev.json
    └── prod.json
```

- `sommatic.json`: `{ name, title?, version, schema_version: "1.0", resources: { workflows: [{ key, path }], knowledge: [{ key, path }] } }`.
  Schema: https://docs.sommatic.ai/schemas/git-sync/package.schema.json
- Resource files start with `{ "sommatic": { "kind": "workflow" | "knowledge-resource", "key", "schema_version": "1.0" } }`.
  Schema: https://docs.sommatic.ai/schemas/git-sync/resource-header.schema.json
- `environments/<env>.json`: `{ name, branch, variables, resources: { key: physicalId }, secrets: { NAME: { from: "live" } | { from: "credential", id } } }`.
  Schema: https://docs.sommatic.ai/schemas/git-sync/environment.schema.json
- `templates/` and `.github/` folders are ignored.

A new repository starts from the public template https://github.com/sommatic/sommatic-solutions-template ("Use this
template", then `tools/setup-repo.sh` once): example packages that pass validation, `environments/dev.json` and
`prod.json`, `tools/validate.py` and the CI workflows. If `AGENTS.md` exists in the repository, read it first.

## Tokens (resolved on sync, on the server)

| Token | Value |
| --- | --- |
| `@@env.NAME@@` | `variables.NAME` of the environment |
| `@@ref.<key>@@` | physical id of the resource with that key |
| `@@secret.NAME@@` | server side only, from the live resource or a credential |

## Rules for agents

1. Never write physical ids or secrets in resource files: use tokens.
2. Keep `node_id` stable; keep keys sorted and 2-space indentation.
3. A new resource: register its key in the package's `sommatic.json` and in every `environments/<env>.json`
   (`resources`); the resource is created in Sommatic AI first to get its id.
4. Work in a `feature/*` branch and open a pull request (feature → development → qa → main). Never push directly to
   the branches installations read.
5. Validate every changed file against the JSON Schemas before opening the pull request. When the repository has
   `tools/validate.py` (template), run `python3 tools/validate.py --json` and fix every error (`--fix` repairs format,
   headers and runtime fields first).
6. Deploy: `POST /platform-infrastructure/git-sync/preview` (writes nothing) → read every item; stop if any item has
   `unresolved` tokens or `exists: false` → `POST /platform-infrastructure/git-sync/apply` with
   `expected_commit` = the commit returned by preview, optionally `publish: true`.
7. Report the commit, the applied keys and the published versions.

Read: https://docs.sommatic.ai/en/git-sync.md and https://docs.sommatic.ai/en/git-sync/agents.md
