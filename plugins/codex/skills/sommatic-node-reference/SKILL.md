---
name: sommatic-node-reference
description: Use when choosing or configuring a Sommatic AI workflow node (operator): which node does a job, its slug and version, its config fields, ports, input/output contracts and implementation status. One reference file per node family.
---

# Sommatic AI node reference

133 nodes in 12 families. Each `references/<family>.md` lists the nodes of a family with their slug, status, summary,
config fields and ports, plus what the worker code really does: the steps it runs, each port with the data it carries,
the errors with their message and cause, config keys whose runtime behaviour differs from the schema, notes and limits,
and the node JSON to paste into a workflow. For the full definition of one node read `https://docs.sommatic.ai/en/nodes/<slug>.md`, or
the whole catalog as JSON at `https://docs.sommatic.ai/catalog/nodes.json`.

| Family | File |
| --- | --- |
| Triggers | `references/triggers.md` |
| Flow control | `references/flow.md` |
| AI | `references/ai.md` |
| Data | `references/data.md` |
| Input and output | `references/io.md` |
| Integrations | `references/integrations.md` |
| Connectors | `references/connectors.md` |
| Human in the loop | `references/hitl.md` |
| Identity | `references/identity.md` |
| Operations | `references/ops.md` |
| Code | `references/code.md` |
| Composition | `references/workflow.md` |

## Rules

- Use nodes with status `available` for production paths. `partial` and `experimental` nodes do not do everything
  their description promises.
- Copy slugs, versions, port ids and field names exactly from the reference.
- Credentials go in the node's credential field (`connection_id`, `llm_provider_id`…), never as literal secrets.
