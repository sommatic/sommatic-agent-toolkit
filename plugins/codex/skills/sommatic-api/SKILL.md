---
name: sommatic-api
description: Use when integrating a system with Sommatic AI over HTTP: calling a workflow webhook, running a workflow, following a run over SSE, reading results, managing tasks, credentials, knowledge resources or Git Sync through the Sommatic AI REST API.
---

# Sommatic AI REST API

- Base URL: `https://api.sommatic.ai`
- Specification: `https://docs.sommatic.ai/openapi/sommatic.json` (OpenAPI 3). Only the endpoints in it are public.
- Authentication: `Authorization: Bearer <token>` issued by Veripass for your organization. Webhooks authenticate per
  ingress binding instead.
- Every response: `{ status, success, message, result }`.
- Reads take a `:queryselector` segment: `id` (with `?search=<id>`), `all` (paginated), `organization-id`, `search`…

## Start a workflow from another system

```bash
curl -X POST "https://api.sommatic.ai/workflow-orchestration/trigger/webhooks/prod/<binding>" \
  -H "Content-Type: application/json" \
  -d '{ "ticket": "A-102" }'
```

- `test` instead of `prod` runs the workflow draft.
- The request reaches the workflow as `$json.body`, `$json.headers`, `$json.query`, `$json.method`.
- For long runs use asynchronous mode and follow progress at `GET /workflow-orchestration/execution/stream` (SSE).

## Groups

Triggers · Execution · Workflow design · AI artifacts (`/cognitive-infrastructure/...`) · Human in the loop
(`/work-management/task/...`) · Projects · Credentials · Git Sync · Conversations.

Reference pages: `https://docs.sommatic.ai/en/api/reference/<group>.md` with groups `triggers`, `execution`,
`workflow-design`, `cognitive-infrastructure`, `human-in-the-loop`, `projects`, `credentials`, `git-sync`,
`conversations`.

## Rules

- Never call endpoints that are not in the specification.
- Never log tokens or credential values.
