# hitl nodes

## Approval Gate (`human.approval.gate` 1.0.0)

Status: partial. Configures the approval gate on an existing task, then returns through the `accepted` port immediately. It does not suspend the workflow or wait for the human decision; `rejected` and `timeout` are never emitted.

Configures the approval gate on a task created by a preceding Create Task node.

Ports: `accepted` (default), `rejected`, `timeout`, `error`

Config:

- `approval_type` (object, required): Binary | Tool | Plan Review | Single-Select | Multi-Select | Review/Edit/Reject
- `title` (string, required, expression): Shown to the approver when the task is claimed. Supports expressions like {{ $json.entity_name }}.
- `description` (string, expression): Context shown to the approver inside the task detail. Supports expressions and multi-line text.
- `hitl_config` (object): Subtype-specific fields (tool, plan, options, content, min_selection, etc.)

In expressions (later nodes read its output; use your node's label instead of "Approval Gate"):

- `$("Approval Gate").item.json.task_id` (string)
- `$("Approval Gate").item.json.approval_type` (object)
- `$("Approval Gate").item.json.decision` (string): The actual human decision. Populated when suspend/resume is implemented; null in the current fire-and-forget mode.
- `$("Approval Gate").item.json.selected` (array): Populated for single_select / multi_select approval types. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Approval Gate").item.json.edited_content` (object): Populated when the approver edited plan steps or review content before approving. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Approval Gate").item.json.comment` (string) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Approval Gate").item.json.approver` (string) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Approval Gate").item.json.port` (string): returned by the worker, not suggested by the editor.
- `$("Approval Gate").item.json.approval_type.id` (number): returned by the worker, not suggested by the editor.
- `$("Approval Gate").item.json.approval_type.name` (string): returned by the worker, not suggested by the editor.
- `$("Approval Gate").item.json.approval_type.title` (string): returned by the worker, not suggested by the editor.
- `$("Approval Gate").item.json.approval_type.color` (string): returned by the worker, not suggested by the editor.

How it works: Partial. Attaches an approval configuration to an existing task so the Tasks inbox opens it with the human approval gate app, then continues at once through `accepted`; it does not wait for the decision.

1. Resolves the config and merges it over the incoming payload (config wins).
2. Reads `task_id` from the config or the incoming payload, normally the output of the preceding `human.task.create`.
3. Checks `task_id`, `approval_type.name` and `title`, then builds `hitl` as `{ approval_type, title, description, ...hitl_config }`.
4. Reads the task from the Work Management API; fails if it does not exist.
5. Writes the whole task back with `payload.hitl` and `execution` `{ app_slug: "human-approval-gate", launch_mode: "embedded" }` merged into the existing values.
6. Returns `{ task_id, approval_type, decision: null }` through `accepted`.

Ports at runtime:

- `accepted`: The gate was configured on the task. It does not mean anyone approved. Data: `{"port":"accepted","task_id":"task-xxxxxxxxxxxxxxx","approval_type":{"id":1,"name":"binary_approval","title":"Binary Approval","color":"#1976d2"},"decision":null}`
- `rejected`: Never emitted: the worker does not wait for the decision.
- `timeout`: Never emitted.
- `error`: Missing inputs, task not found or the backend call failed. Data: `{"port":"error","error":"Missing 'approval_type' or invalid approval type object"}`

Errors:

- `Missing 'task_id'. This node must be chained after a Human Task Create node. If you are testing with 'Execute step', run the preceding Create Task node first or provide sample data that includes task_id.` → `error`: No `task_id` in the config or the payload.
- `Missing 'approval_type' or invalid approval type object` → `error`: `approval_type` is missing or has no `name`.
- `Missing 'title'` → `error`: `title` is empty after resolving expressions.
- `Task '<task_id>' not found. Cannot configure approval gate on a non-existent task.` → `error`: The task id does not exist in Work Management.
- `Backend rejected the update` → `error`: The update answered without `success`; the backend message is used when present.
- `Request failed with status code <status>` → `error`: The backend rejected the read or the update.
- `services.apiManager.uri is not resolved in dependencies.config — check Link Loom Cloud environment config.` → `error`: The orchestrator has no backend address configured. This is a service configuration problem, not a node problem.

Config behaviour in the code:

- `approval_type`: One of `binary_approval` (1), `tool_approval` (2), `plan_review` (3), `single_select_decision` (4), `multi_select_decision` (5), `review_edit_reject` (6), as `{ id, name, title, color }`.
- `hitl_config`: Spread into `hitl`, so its keys can override `approval_type`, `title` and `description`. Shapes per type: `tool_approval` `{ tool: { name, args, risk_level } }`; `plan_review` `{ plan: { steps: [{ id, title, detail }] } }`; select types `{ options: [{ id, name, title }] }`; `review_edit_reject` `{ content: { text, editable } }`.

Notes and limits:

- Not implemented: suspending the run and routing the decision. `decision` is always `null`; `selected`, `edited_content`, `comment` and `approver` from the output contract are never returned; `rejected` and `timeout` never fire.
- The update is a read-modify-write of the whole task: changes made to the task between the read and the write are overwritten. The task status is not changed.
- The worker returns its fields at the top level of the envelope, without `data`, so the engine uses the whole envelope (including the `port` key) as the payload of the next node.
- The worker does not set `ok` (the example shows `true`); the engine routes only by `port`.

Example node:

```json
{
  "node_id": "node-approve-refund",
  "label": "Approve refund",
  "operator_slug": "human.approval.gate",
  "operator_version": "1.0.0",
  "config": {
    "approval_type": {
      "id": 1,
      "name": "binary_approval",
      "title": "Binary Approval",
      "color": "#1976d2"
    },
    "title": "Approve refund for {{ $json.task_title }}",
    "description": "Confirm the refund before it is issued.",
    "hitl_config": {}
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/human.approval.gate.md

## Create Task (`human.task.create` 1.0.0)

Status: available

Creates a human task in the Work Management system.

Ports: `created` (default), `error`

Config:

- `organization_id` (string, required): Organization ID that owns this task
- `title` (string, required, expression): Short summary. Supports expressions like {{ $json.title }}.
- `description` (string, expression): Detailed instructions for the assignee. Supports expressions and multi-line text.
- `type` (object, required): Approval | Data Completion | Review | Resolution | Delegation
- `priority` (object, required)
- `project_mode` (string) one of `picker`, `expression`: Picker: select a project. Expression: derive the project id dynamically (e.g. by ingress mailbox).
- `project_id` (string): Project this task belongs to (scopes visibility and grouping).
- `project_id_expression` (string, expression): Return a project id string. Example: {{ $json.project_id }}.
- `assignee_mode` (string) one of `specific_user`, `custom`: Specific User: pick from your organization. Custom: provide an identity or expression.
- `assignee` (string): Single user the task will be assigned to
- `assignee_custom` (string, expression): Use {{ $json.user_id }} or a literal identity string.
- `due_at_mode` (string) one of `picker`, `expression`
- `due_at` (string): Stored as Unix milliseconds string.
- `due_at_expression` (string, expression): Return ISO 8601 or Unix millis. Example: {{ $now.plus({days: 3}).toISO() }}
- `sla_ms` (integer): Optional. Time allowed to complete the task once assigned.
- `reminders` (boolean)
- `required_output` (object): JSON Schema describing the data the assignee must provide on completion, plus UI hints for rendering the form.
- `outputs` (object): Optional. Free-schema answer already produced by an upstream node (e.g. classifier or resolver) that the human merely verifies, edits, or rejects. Maps to Task.outputs. Distinct from "Payload" (which is the operator-facing context: summary + evidence + linked_entities).
- `payload` (object): Summary, evidence blocks and linked entities passed to the assignee for context.
- `has_hag` (boolean): Requires a downstream Human Approval Gate node.

In expressions (later nodes read its output; use your node's label instead of "Create Task"):

- `$("Create Task").item.json.task_id` (string)
- `$("Create Task").item.json.task_title` (string)
- `$("Create Task").item.json.task_type` (object)
- `$("Create Task").item.json.has_hag` (boolean)
- `$("Create Task").item.json.status` (string)
- `$("Create Task").item.json.port` (string): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.task_type.id` (number): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.task_type.name` (string): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.task_type.title` (string): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.task_type.color` (string): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.status.id` (number): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.status.name` (string): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.status.title` (string): returned by the worker, not suggested by the editor.
- `$("Create Task").item.json.status.color` (string): returned by the worker, not suggested by the editor.

How it works: Creates a Work Management task in the Sommatic AI backend and continues at once through `created`; the run does not wait for the person.

1. Resolves the config and merges it over the incoming payload: every field can come from the config or from the same key in the payload (config wins).
2. Checks `organization_id`, `title`, `type.name` and `priority.name`.
3. Picks the dual-mode values: the assignee from `assignee` (`assignee_mode` `specific_user`) or `assignee_custom` (`custom`); the project from `project_id` (`picker`) or `project_id_expression` (`expression`); the due date from `due_at` (`picker`) or `due_at_expression` (`expression`).
4. Builds `sla`: a due date (ISO 8601 or epoch milliseconds) becomes `{ due_at: "<epoch ms>", sla_ms: <due - now>, is_overdue }`; a configured `sla_ms` replaces the computed one; an unparsable due date is stored as given.
5. Builds the task with `status` `queued`, `source` `workflow`, the assignee as `{ assignee_type: "user", user: { identity, profile: { primary_email_address: identity } } }` (or `null`), `payload` `{ summary, evidence, linked_entities }`, `required_output`, `outputs` and `context.reminders`.
6. Posts it to the backend Work Management task API. With a user assignee the backend claims the task for that user (status `claimed`); without one it stays `queued`, scoped by `project_id`.
7. Returns `{ task_id, task_title, task_type, has_hag, status }` through `created`.

Ports at runtime:

- `created`: The backend returned a task id. `status` is the status object the backend returned. Data: `{"port":"created","task_id":"task-xxxxxxxxxxxxxxx","task_title":"Review refund for ord_123","task_type":{"id":10,"name":"approval","title":"Approval","color":"#0288d1"},"has_hag":true,"status":{"id":5,"name":"claimed","title":"Claimed","color":"#5e35b1"}}`
- `error`: A required field is missing or the backend call failed. Data: `{"port":"error","error":"Missing 'title'"}`

Errors:

- `Missing 'organization_id'` → `error`: Not in the config nor in the payload. It is not taken from the run identity.
- `Missing 'title'` → `error`: `title` is empty after resolving expressions.
- `Missing 'type' or invalid type object` → `error`: `type` is missing or has no `name`.
- `Missing 'priority' or invalid priority object` → `error`: `priority` is missing or has no `name`.
- `Backend did not return a task id` → `error`: The backend answered without `result.id`.
- `Request failed with status code <status>` → `error`: The backend rejected the task.
- `services.apiManager.uri is not resolved in dependencies.config — check Link Loom Cloud environment config.` → `error`: The orchestrator has no backend address configured. This is a service configuration problem, not a node problem.

Config behaviour in the code:

- `type`: An object `{ id, name, title, color }` from the backend catalog: `approval` (10), `data_completion` (11), `review` (12), `resolution` (13), `delegation` (14). The worker only checks that `name` exists.
- `priority`: An object from the catalog `low` (1), `medium` (2), `high` (3), `critical` (4).
- `assignee`: A user identity; it is also stored as the user primary email, so use the email identity. Only user assignees are produced: group assignees are not supported by this node.
- `payload`: Only `summary`, `evidence` (array) and `linked_entities` (array) are kept. When `payload` is not configured, those keys are read from the incoming payload. Legacy aliases `task_payload`, `task_required_output` and `task_outputs` are also read.
- `has_hag`: Only echoed in the output. The editor requires a `human.approval.gate` right after the node when it is true.

Notes and limits:

- Task statuses: `queued`, `assigned`, `claimed`, `in_progress`, `completed`, `rejected`, `invalidated`, `expired`. This node creates tasks as `queued` (`claimed` with a user assignee); later transitions happen in the Tasks inbox.
- No pause or resume: completing the task later does not notify or resume this run.
- The task `context.workflow_instance_id` and `context.trace_id` are sent empty: the worker reads them from fields the runtime does not set, so the task is not linked to the run.
- Not idempotent: every execution creates a new task. There are no retries on the HTTP call.
- The worker returns its fields at the top level of the envelope, without `data`, so the engine uses the whole envelope (including the `port` key) as the payload of the next node.
- The worker does not set `ok` (the example shows `true`); the engine routes only by `port`.

Example node:

```json
{
  "node_id": "node-review-refund",
  "label": "Review refund",
  "operator_slug": "human.task.create",
  "operator_version": "1.0.0",
  "config": {
    "organization_id": "<organization_id>",
    "title": "Review refund for {{ $json.order_id }}",
    "description": "Customer requested a refund of {{ $json.amount }}.",
    "type": {
      "id": 10,
      "name": "approval",
      "title": "Approval",
      "color": "#0288d1"
    },
    "priority": {
      "id": 3,
      "name": "high",
      "title": "High",
      "color": "#f57c00"
    },
    "assignee_mode": "specific_user",
    "assignee": "reviewer@example.com",
    "due_at_mode": "expression",
    "due_at_expression": "{{ $now.plus({ days: 2 }).toISO() }}",
    "reminders": true,
    "payload": {
      "summary": "Refund request for {{ $json.order_id }}",
      "evidence": [],
      "linked_entities": []
    },
    "has_hag": true
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/human.task.create.md

## Execute Sommatic App (`sommatic.app.execute` 1.0.0)

Status: partial. Creates the app interaction in the backend, then returns `__signal: 'SUSPEND'`, which the execution engine never processes: the workflow does not wait for the app output and continues through the default port.

Requests a user to interact with a specific Sommatic AI App UI.

Ports: `completed` (default), `timeout`, `error`

Config:

- `app_identifier` (string, required): Slug or ID of the frontend app/micro-frontend
- `assignee` (string)
- `timeout_ms` (integer)
- `configuration` (object): Props or context passed to the UI app

In expressions (later nodes read its output; use your node's label instead of "Execute Sommatic App"):

- `$("Execute Sommatic App").item.json.result` (object)
- `$("Execute Sommatic App").item.json.status` (string)

How it works: Partial. Asks the backend to create an app interaction and returns a suspend signal that the engine does not process: the run neither waits for the app nor follows `completed` or `timeout`.

1. Resolves the config and merges it over the incoming payload (config wins).
2. Throws when `app_identifier` is missing: the run fails, unless a `flow.try` scope catches it.
3. Posts `{ type: "app_execution", app_identifier, configuration, assignee, expires_in_ms: timeout_ms }` to the backend HITL interactions endpoint; an HTTP failure is rethrown.
4. Returns `{ __signal: "SUSPEND", __metadata: { type: "sommatic_app_interaction", id, resume_on: ["completed", "timeout"] } }`.
5. The envelope has no port, so the engine routes it to `out`, which this node does not declare: edges from `completed` or `timeout` are never followed, the branch ends and the run completes without waiting.

Ports at runtime:

- `completed`: Never emitted.
- `timeout`: Never emitted.
- `error`: Never emitted: failures are thrown and fail the run.

Errors:

- `Missing 'app_identifier'` → `error`: Thrown. The run fails with `Node <node_id> (sommatic.app.execute) failed: Missing 'app_identifier'`, or goes to the catch node of an enclosing `flow.try`.
- `Request failed with status code <status>` → `error`: Thrown when the backend rejects the interaction request; same effect as above.

Config behaviour in the code:

- `timeout_ms`: Only sent to the backend as `expires_in_ms`; the orchestrator does not enforce it.

Notes and limits:

- At review time the Sommatic AI backend exposed no handler for this interaction request, so the call is expected to fail and the run with it. The orchestrator resume operation only accepts `stoneos.industry.apply`.
- For a human step today, use `human.task.create` (task that does not block the run) or `sommatic.app.handoff` (terminal handoff to an app).
- The example envelope shows `ok` and `port` as the engine interprets them; the worker returns only `__signal` and `__metadata`.

Example node:

```json
{
  "node_id": "node-open-intake",
  "label": "Open intake app",
  "operator_slug": "sommatic.app.execute",
  "operator_version": "1.0.0",
  "config": {
    "app_identifier": "sommatic-structured-intake",
    "assignee": "operator@example.com",
    "timeout_ms": 3600000,
    "configuration": {
      "case_id": "{{ $json.case_id }}"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/sommatic.app.execute.md

## Handoff to Sommatic App (`sommatic.app.handoff` 1.0.0)

Status: available

Terminal node: hands a finished workflow's result to a Sommatic AI App.

Ports: `out` (default), `error`

Config:

- `target` (object, required)
  - `app_slug` (string, required): Slug of the Sommatic AI App to hand off to (e.g. my-review-app).
  - `route` (string): Route opened inside the app (e.g. /new-sentence). Defaults to /.
  - `launch_mode` (string): How the app is opened when a live session exists.
- `input_mapping` (object): Payload pre-filled into the app, resolved server-side from {{...}} expressions.
- `organization_id` (string, required): Organization that owns the created Task.
- `assignee` (string, required): Identity (email) the Task is assigned to.
- `task_title` (string, required): Title of the durable HITL Task created for the handoff.
- `task_type` (object): Task type descriptor. Defaults to review.
- `task_priority` (object): Task priority descriptor. Defaults to medium.

In expressions (later nodes read its output; use your node's label instead of "Handoff to Sommatic App"):

- `$("Handoff to Sommatic App").item.json.app_handoff_descriptor` (object)
- `$("Handoff to Sommatic App").item.json.task_id` (string)
- `$("Handoff to Sommatic App").item.json.task_title` (string)
- `$("Handoff to Sommatic App").item.json.port` (string): returned by the worker, not suggested by the editor.
- `$("Handoff to Sommatic App").item.json.app_handoff_descriptor.app_slug` (string): returned by the worker, not suggested by the editor.
- `$("Handoff to Sommatic App").item.json.app_handoff_descriptor.route_path` (string): returned by the worker, not suggested by the editor.
- `$("Handoff to Sommatic App").item.json.app_handoff_descriptor.input_payload` (object): returned by the worker, not suggested by the editor.
- `$("Handoff to Sommatic App").item.json.app_handoff_descriptor.launch_mode` (string): returned by the worker, not suggested by the editor.

How it works: Terminal handoff: creates a task for a user that carries an app-open descriptor (app slug, route, input, launch mode) and returns the descriptor so the run result can open the app.

1. Resolves the config and merges it over the incoming payload (config wins); `{{ }}` in `input_mapping` are resolved on the server.
2. Builds the descriptor: `app_slug` from `target.app_slug`, `route_path` from `target.route` (default `/`), `launch_mode` from `target.launch_mode` (default `command-center`) and `input_payload` from `input_mapping` (default `{}`).
3. Checks `app_slug`, `organization_id`, `assignee` and `task_title`.
4. Posts a task with a user assignee, status `queued`, `source` `workflow` and `metadata.app_handoff_descriptor`; the backend claims it for that user. `task_type` defaults to `review` and `task_priority` to `medium`.
5. Returns `{ app_handoff_descriptor, task_id, task_title }` at the top level through `out`, where the run result can pick up the descriptor; opening the task later relaunches the app pre-filled.

Ports at runtime:

- `out`: The task was created. The run is meant to end here; it does not suspend. Data: `{"port":"out","app_handoff_descriptor":{"app_slug":"sommatic-approval-desk","route_path":"/","input_payload":{"order_id":"ord_123","amount":1250},"launch_mode":"command-center"},"task_id":"task-xxxxxxxxxxxxxxx","task_title":"Approve order ord_123"}`
- `error`: A required field is missing or the backend call failed. Data: `{"port":"error","error":"Missing 'assignee'"}`

Errors:

- `Missing 'target.app_slug'` → `error`: No `target.app_slug` (nor a top-level `app_slug`).
- `Missing 'organization_id'` → `error`: Not in the config nor in the payload.
- `Missing 'assignee'` → `error`: The handoff always needs a user identity (email).
- `Missing 'task_title'` → `error`: `task_title` (or `title`) is empty.
- `Backend did not return a task id` → `error`: The backend answered without `result.id`.
- `Request failed with status code <status>` → `error`: The backend rejected the task.
- `services.apiManager.uri is not resolved in dependencies.config — check Link Loom Cloud environment config.` → `error`: The orchestrator has no backend address configured. This is a service configuration problem, not a node problem.

Config behaviour in the code:

- `task_type`: The default object is `{ id: 1, name: "review", title: "Review" }`, while the backend catalog lists `review` with id 12. Set `task_type` explicitly if your inbox filters by id.
- `target`: Undeclared top-level fallbacks are also read: `app_slug`, `route`, `launch_mode`, `input_payload`, `title`, `type` and `priority`.

Notes and limits:

- It does not suspend or wait: whatever is connected to `out` runs right away. Use it as the last node of the run.
- The task `context.workflow_instance_id` and `context.trace_id` are sent empty: the worker reads them from fields the runtime does not set, so the task is not linked to the run.
- Not idempotent: every execution creates a new task. There are no retries on the HTTP call.
- The worker returns its fields at the top level of the envelope, without `data`, so the engine uses the whole envelope (including the `port` key) as the payload of the next node.
- The worker does not set `ok` (the example shows `true`); the engine routes only by `port`.

Example node:

```json
{
  "node_id": "node-handoff-approval",
  "label": "Hand off to approval desk",
  "operator_slug": "sommatic.app.handoff",
  "operator_version": "1.0.0",
  "config": {
    "target": {
      "app_slug": "sommatic-approval-desk",
      "route": "/",
      "launch_mode": "command-center"
    },
    "input_mapping": {
      "order_id": "{{ $json.order_id }}",
      "amount": "{{ $json.amount }}"
    },
    "organization_id": "<organization_id>",
    "assignee": "approver@example.com",
    "task_title": "Approve order {{ $json.order_id }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/sommatic.app.handoff.md

## Apply StoneOS Industry Package (`stoneos.industry.apply` 1.0.0)

Status: partial. Creates the change proposal and ends the initial run; the workflow does not wait for the decision, and the proposal does not carry the run that created it.

Proposes an industry package for a business unit, previews it and waits for a person with permission to approve.

Ports: `applied` (default), `rejected`, `timeout`, `partial`, `error`

Config:

- `unit` (string, required): Business unit code (expression allowed)
- `package_id` (string, required)
- `proposal_id` (string)
- `role` (string) one of `principal`, `complement`
- `size` (string)
- `jurisdiction` (string): Jurisdiction code; defaults to the organization one
- `reason` (string)
- `operation` (string)
- `approver_role` (string)
- `timeout_ms` (integer)

In expressions (later nodes read its output; use your node's label instead of "Apply StoneOS Industry Package"):

- `$("Apply StoneOS Industry Package").item.json.change_id` (string)
- `$("Apply StoneOS Industry Package").item.json.state` (string)
- `$("Apply StoneOS Industry Package").item.json.applied_apps` (array)
- `$("Apply StoneOS Industry Package").item.json.failed_app` (string) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Apply StoneOS Industry Package").item.json.approver` (string)
- `$("Apply StoneOS Industry Package").item.json.error_code` (string) **Suggested by the editor, NOT returned by the worker: reads undefined.**

How it works: Proposes a StoneOS industry package for a business unit, creates its preview and returns a suspend signal; the later decision of a person is mapped to `applied`, `rejected`, `timeout` or `partial` through the orchestrator resume operation.

1. Resolves the config and merges it over the incoming payload (config wins). If the result has a `resume` object, it skips the proposal and maps the decision (last step).
2. Checks `unit` and `package_id`, and that the StoneOS industry service is configured.
3. Calls the service as a service identity acting on behalf of `approver_role` (default `administrator`).
4. Creates a change with `package_id`, `business_unit_code` (from `unit`), `role` (default `principal`), `size`, `jurisdiction` and `reasons` (`reason`, or a default text naming the package), then requests its preview, which must return `installation_id` and `installation_preview_hash`.
5. Returns `{ __signal: "SUSPEND", __metadata: { type: "stoneos_industry_change", id, installation_id, preview_hash, expires_in_ms, resume_on } }`. The envelope has no port, so the engine routes it to `out`, which this node does not declare: the branch ends and the run completes.
6. Resume: the system that holds the decision calls the orchestrator resume operation with `workflow_instance_id`, `node_id`, optional `graph` and `input`, and `resume` `{ change_id, state, port?, approver, applied_apps?, failed_app?, error_code? }`. The worker runs again in resume mode and picks the port from `resume.port` or `resume.state`; with `graph` and `node_id`, a new run starts from the nodes connected to that port, with `data` as payload.

Ports at runtime:

- `applied`: Resume with state `applied` and an `approver`. The only port with `ok: true`. Data: `{"change_id":"chg-xxxxxxxxxxxx","state":"applied","applied_apps":["stoneos-notes","stoneos-todo"],"approver":"admin@example.com"}`
- `rejected`: Resume with state `rejected` and an `approver`. Data: `{"change_id":"chg-xxxxxxxxxxxx","state":"rejected","applied_apps":[],"approver":"admin@example.com"}`
- `timeout`: Resume with state `timeout`; no `approver` is required. Data: `{"change_id":"chg-xxxxxxxxxxxx","state":"timeout","applied_apps":[]}`
- `partial`: Resume with state `partial` and an `approver`: some apps were applied and `failed_app` names the one that failed. Data: `{"change_id":"chg-xxxxxxxxxxxx","state":"partial","applied_apps":["stoneos-notes"],"failed_app":"stoneos-todo","approver":"admin@example.com"}`
- `error`: A proposal step failed, or the resume is invalid or reports an error. `data` carries only `error_code`; the message is in the envelope `error` field, which does not reach the next node. Data: `{"error_code":"missing_unit"}`

Errors:

- `Missing 'unit'` → `error`: No business unit code. `error_code`: `missing_unit`.
- `Missing 'package_id'` → `error`: No package. `error_code`: `missing_package_id`.
- `services.stoneosIndustry.uri is not resolved` → `error`: The orchestrator has no StoneOS industry service configured. `error_code`: `service_not_configured`.
- `The change was not created` → `error`: The service answered without a change id. `error_code`: `change_not_created`.
- `The change preview was not created` → `error`: The preview has no `installation_id` or `installation_preview_hash`. `error_code`: `preview_failed`.
- `<HTTP error message>` → `error`: The service rejected a call; its own `error_code` is used when it sends one. `error_code`: `request_failed`.
- `Unknown resume state '<port>'` → `error`: The resume port is not `applied`, `rejected`, `timeout`, `partial` or `error`. `error_code`: `unknown_resume_state`.
- `The '<port>' port needs the person who approved` → `error`: `applied`, `rejected` and `partial` require `resume.approver`. `error_code`: `approval_missing`.
- `<resume error>` → `error`: The resume reports `port` or `state` `error`; `data` keeps the resume fields plus `error_code` (default `apply_failed`).

Config behaviour in the code:

- `resume`: Not declared. When the config or the incoming payload carries `resume`, the node maps it to a port instead of proposing a change.
- `proposal_id`: Declared but ignored, like `operation`.
- `timeout_ms`: Default 72 hours. Only returned as `__metadata.expires_in_ms`; the orchestrator does not enforce it. `timeout` comes only from a resume with state `timeout`.

Notes and limits:

- The change request sends `workflow_instance_id` and `node_id` empty (the worker reads them from fields the runtime does not set), so the service is not told which run proposed the change; the caller of the resume operation must supply `workflow_instance_id`, `node_id` and `graph`.
- The continuation is a new run: outputs of the nodes before this one are not available (`$("Node")` is empty) and `$input` is the resume `input`.
- `rejected`, `timeout` and `partial` have `ok: false` but still follow their own port. The worker only proposes and waits; applying the package is done by the StoneOS app after approval.

Example node:

```json
{
  "node_id": "node-apply-industry",
  "label": "Apply industry package",
  "operator_slug": "stoneos.industry.apply",
  "operator_version": "1.0.0",
  "config": {
    "unit": "{{ $json.business_unit_code }}",
    "package_id": "<package_id>",
    "role": "principal",
    "reason": "New business unit onboarding",
    "approver_role": "administrator",
    "timeout_ms": 259200000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/stoneos.industry.apply.md
