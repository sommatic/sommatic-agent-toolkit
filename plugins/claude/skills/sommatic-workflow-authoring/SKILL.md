---
name: sommatic-workflow-authoring
description: Use when writing or changing a Sommatic AI workflow as JSON (the studio export format used by Git Sync): choosing nodes, wiring ports and edges, configuring triggers, handling errors and writing node configuration. Pair it with sommatic-expressions for {{ }} values and sommatic-git-sync to ship the file.
---

# Writing Sommatic AI workflows

A workflow is a graph: nodes connected by edges. Sommatic AI runs it one node at a time; each node returns an envelope
`{ ok, data, port, meta? }` and the `port` picks the next edge.

## File shape (export format 2.0)

```json
{
  "sommatic": { "kind": "workflow", "key": "support.triage", "schema_version": "1.0" },
  "__export_version": "2.0",
  "name": "Support triage",
  "slug": "support-triage",
  "description": "What it does, who calls it and what it returns.",
  "business_purpose": "The business problem it solves.",
  "category": "workflow",
  "organization_id": "@@env.ORGANIZATION_ID@@",
  "tags": ["support"],
  "metadata": {},
  "draft_nodes": [
    {
      "node_id": "00000000-0001-4000-8000-000000000001",
      "label": "Webhook Receiver",
      "description": "Entry point.",
      "operator_slug": "webhook.trigger",
      "operator_version": "1.0.0",
      "config": {},
      "ports": [
        { "port_id": "out", "label": "Out", "is_default": true },
        { "port_id": "error", "label": "Error" }
      ]
    }
  ],
  "draft_edges": [
    {
      "id": "e-01",
      "from": { "node_id": "00000000-0001-4000-8000-000000000001", "port": "out" },
      "to": { "node_id": "00000000-0002-4000-8000-000000000002", "port": "in" }
    }
  ],
  "editor_state": {}
}
```

- Keys sorted, 2-space indentation. Never store runtime fields (`id`, `created`, `modified`, `status`,
  `execution_state`, `latest_version_id`, `version_counter`).
- `node_id` is stable: never regenerate it for an existing node (Git Sync diffs and the canvas depend on it).
- `label` is how expressions find a node (`$('Webhook Receiver')`): renaming a node breaks the expressions that use it.

## Choose nodes

1. Load `https://docs.sommatic.ai/catalog/nodes.json`.
2. Use only nodes with `status: "available"` for production paths.
3. Copy `operator_slug`, `operator_version`, the `ports` (with their `port_id`) and the `config` field names from the
   catalog entry; required fields are marked `required: true`; fields with `acceptsExpression: true` take `{{ }}`.
4. Credentials are never written in config: use the node's credential field (`connection_id`, `llm_provider_id`…)
   and, in Git, a `@@ref`/`@@env` token.

## Ports and errors

- The default output port is `out`; branching nodes use their own ports (`flow.if`: `true`/`false`; `flow.switch`:
  one port per case plus `default`).
- The engine follows the `error` edge only when a node returns `port: 'error'`. Connect `error` ports to a handler
  for every node that can fail. Wrap risky sections in `flow.try`.
- `code.js` returns `{ result, logs }`: the next node reads `$json.result.<field>`. `flow.if` and `flow.switch` pass the
  payload through unchanged.
- A run stops when the chosen port has no edge. One tick runs at most 100 steps.
- The engine does not retry. Only `io.http`, `integrations.microsoft.azure.blob`, `integrations.mongodb.operation` and
  `ai.classify.triage` honor `retryOnFail`/`maxTries`.

## Triggers

`manual.trigger`, `webhook.trigger` (through an ingress binding), `cron.trigger`, `queue.trigger`, `event.trigger`,
`workflow.trigger` (called by `workflow.chain`), and the Outlook triggers. A webhook called in `test` mode runs the
draft; `prod` runs the latest published version.

## How a run executes

- The Sommatic AI API creates the run and hands the graph to the orchestrator, which runs it in memory; every node is a
  Link Loom worker (spawn, activate, stop) with no memory between steps: pass data through outputs.
- Fan-in has no implicit wait: a node reached by several edges runs once per arrival. Use `flow.split` + `flow.join`
  to wait for all branches.
- A node that leaves through `error` follows the `error` edge; a node that throws ends the run as `failed`, unless it
  sits inside a `flow.try` scope (then the catch node runs).
- 100 steps per run at most (the run fails above that). Runs are not resumed after an interruption.
- Docs: https://docs.sommatic.ai/en/workflows/lifecycle.md (and its sub-pages: backend-and-orchestrator,
  node-execution, worker-states, failures, isolation).

## Before you finish

- Every edge points to existing `node_id`s and existing `port_id`s.
- Every node in the main path is `available`.
- Expressions only use documented variables (see sommatic-expressions).
- Read: https://docs.sommatic.ai/en/workflows.md, https://docs.sommatic.ai/en/workflows/gotchas.md
