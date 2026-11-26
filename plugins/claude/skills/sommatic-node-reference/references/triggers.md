# triggers nodes

## Cron Schedule (`cron.trigger` 1.0.0)

Status: partial. The scheduler only estimates an interval from the minute and hour fields: exact times, weekdays and the timezone are not honoured. `jitter_ms` is not applied.

Initiates workflow execution on a precise schedule using CRON syntax.

Ports: `out` (default), `error`

Config:

- `cron_expr` (string, required): Standard cron (min hour day month day-of-week).
- `timezone` (string)
- `payload_template` (object): Optional JSON to inject into the workflow start context.

In expressions (later nodes read its output; use your node's label instead of "Cron Schedule"):

- `$("Cron Schedule").item.json.timestamp` (string)
- `$("Cron Schedule").item.json.schedule_time` (string) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Cron Schedule").item.json.$scheduled` (boolean): returned by the worker, not suggested by the editor.
- `$("Cron Schedule").item.json.$trigger_state` (object): returned by the worker, not suggested by the editor.
- `$("Cron Schedule").item.json.$trigger_state.lastExecutedAt` (string): returned by the worker, not suggested by the editor.
- `$("Cron Schedule").item.json.report` (string): returned by the worker, not suggested by the editor.
- `$("Cron Schedule").item.json.schedule` (string): returned by the worker, not suggested by the editor.
- `$("Cron Schedule").item.json.timezone` (string): returned by the worker, not suggested by the editor.

How it works: Entry node of scheduled workflows. When the backend scheduler starts the run, the node outputs the incoming input merged with `payload_template`, plus `timestamp`, `schedule` and `timezone`.

1. What starts it: the backend scheduler checks every 10 seconds the active workflows that have a published version and contain this node, and starts the published version when the estimated interval of `cron_expr` has passed since its last start (when no previous start is recorded, it starts at once). The run receives `{ $scheduled: true }` plus the stored `$trigger_state`.
2. The interval is estimated from the minute and hour fields: `*` → every minute, `*/N` → every N minutes, a fixed minute with `*` hour → every hour, anything else → every day. Exact times, day-of-week and day-of-month fields are not matched.
3. When the node runs, it resolves its config (`cron_expr` default `0 0 * * *`, `timezone` default `UTC`, `payload_template` default `{}`) and takes the current time in `timezone`.
4. Outputs `{ ...input, ...payload_template, timestamp, schedule, timezone }` on `out`, with `meta: { triggered_at, jitter_applied }`.

Ports at runtime:

- `out`: Always. `$scheduled` and `$trigger_state` come from the scheduler's input; a manual run has only the input you provide. Data: `{"$scheduled":true,"$trigger_state":{"lastExecutedAt":"2026-11-25T05:00:02.311Z"},"report":"daily-sales","timestamp":"2026-11-26T00:00:03.120-05:00","schedule":"0 0 * * *","timezone":"America/New_York"}`
- `error`: Declared but never emitted by the code.

Config behaviour in the code:

- `cron_expr`: Not validated by the node. The scheduler only derives an interval from it (see operation), so `0 9 * * 1-5` runs once a day, measured from the last start, not at 09:00 on weekdays.
- `timezone`: Only formats `timestamp` and `meta.triggered_at`; it does not affect when the scheduler starts the run. An invalid zone name produces `timestamp: null`.
- `payload_template`: Its keys override keys of the incoming input with the same name; `timestamp`, `schedule` and `timezone` always override the template.
- `jitter_ms`: Read but not declared, and not applied: no delay is added. Its value is only echoed in `meta.jitter_applied`.

Notes and limits:

- Test vs production: only the published version is started by the scheduler; a draft never runs on its own. A manual run executes the node immediately, without `$scheduled`. With sample data the engine skips the node and passes the sample input on `out`.
- The scheduler reads the trigger config from the workflow draft but runs the published version.
- `schedule_time`, listed in the output contract, is never produced.

Example node:

```json
{
  "node_id": "node-nightly",
  "label": "Every night",
  "operator_slug": "cron.trigger",
  "operator_version": "1.0.0",
  "config": {
    "cron_expr": "0 0 * * *",
    "timezone": "America/New_York",
    "payload_template": {
      "report": "daily-sales"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/cron.trigger.md

## Vectry Event Subscription (`event.trigger` 1.0.0)

Status: experimental. Nothing subscribes to the event bus yet, so the trigger never starts a run by itself; `filters` and `since` are not read.

Trigger workflow execution based on internal system events (Event Bus).

Ports: `out` (default), `error`

Config:

- `filters` (array, required): Match criteria for events.
- `since` (string): Timestamp (ISO) or "now".

In expressions (later nodes read its output; use your node's label instead of "Vectry Event Subscription"):

- `$("Vectry Event Subscription").item.json.event_id` (string)
- `$("Vectry Event Subscription").item.json.source` (string)
- `$("Vectry Event Subscription").item.json.type` (string)
- `$("Vectry Event Subscription").item.json.payload` (object)
- `$("Vectry Event Subscription").item.json.payload.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Vectry Event Subscription").item.json.payload.total` (number): returned by the worker, not suggested by the editor.
- `$("Vectry Event Subscription").item.json.payload.currency` (string): returned by the worker, not suggested by the editor.

How it works: Entry node for event-driven workflows. It reshapes the run's input into `{ event_id, source, type, payload }`; in this version it does not subscribe to the event bus and its filters are not applied.

1. What starts it: no backend component subscribes to the event bus for this node in this version. The workflow runs when it is started explicitly (a manual run or an execution request) with an event-shaped input.
2. Reads the incoming item as is; the node config is not read or resolved.
3. Outputs `event_id` (default `unknown`), `source` (default `vectry`), `type` (default `unknown`) and `payload`: the input's `payload` field when present, otherwise the whole input.

Ports at runtime:

- `out`: Always, unless an unexpected exception occurs. Data: `{"event_id":"evt_01JDX4Q8M2","source":"vectry","type":"order.created","payload":{"order_id":"ord_123","total":129.99,"currency":"USD"}}`
- `error`: Only on an unexpected exception while reading the input; the output is `{ error, response }`. Not reachable in normal use. Data: `{"error":"<exception message>","response":null}`

Config behaviour in the code:

- `filters`: Declared and required by the schema but not read: no event filtering happens. `since` is not read either.

Notes and limits:

- Treat this node as a typed entry point: start the workflow with `{ event_id, source, type, payload }` and read the event data downstream at `$json.payload`.
- With sample data the engine skips the node and passes the sample input on `out` unchanged.

Example node:

```json
{
  "node_id": "node-order-created",
  "label": "Order created",
  "operator_slug": "event.trigger",
  "operator_version": "1.0.0",
  "config": {
    "filters": [
      {
        "system_domain": "sales",
        "system_entity": "order",
        "operation": "created"
      }
    ],
    "since": "now"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/event.trigger.md

## Manual / Ad-Hoc Trigger (`manual.trigger` 1.0.0)

Status: available

Allows a workflow to be started manually by a user or administrator.

Ports: `out` (default), `error`

Config:

- `payload_template` (object): Auto-fills the manual input form for convenience.

In expressions (later nodes read its output; use your node's label instead of "Manual / Ad-Hoc Trigger"):

- `$("Manual / Ad-Hoc Trigger").item.json.triggered_by` (string): User who clicked Run.
- `$("Manual / Ad-Hoc Trigger").item.json.timestamp` (string)
- `$("Manual / Ad-Hoc Trigger").item.json.manual_payload` (object): Data entered by user.
- `$("Manual / Ad-Hoc Trigger").item.json.manual_payload.period` (string): returned by the worker, not suggested by the editor.
- `$("Manual / Ad-Hoc Trigger").item.json.manual_payload.region` (string): returned by the worker, not suggested by the editor.
- `$("Manual / Ad-Hoc Trigger").item.json.period` (string): returned by the worker, not suggested by the editor.
- `$("Manual / Ad-Hoc Trigger").item.json.region` (string): returned by the worker, not suggested by the editor.

How it works: Entry node for workflows started by hand or by an execution request. It merges `payload_template` with the input, and outputs the result both under `manual_payload` and at the root, with `triggered_by` and `timestamp`.

1. What starts it: a run from the editor or an execution request with an input. A run of the draft is a test run; a run of a published version is a production run.
2. Resolves the node config and merges `{ ...payload_template, ...input }`: input keys win over the template.
3. Outputs `{ triggered_by, timestamp, manual_payload, ...merged }` on `out`.

Ports at runtime:

- `out`: Always, unless an unexpected exception occurs. Data: `{"triggered_by":"manual","timestamp":"2026-11-26T09:15:42.008-05:00","manual_payload":{"period":"2026-10","region":"north"},"period":"2026-10","region":"north"}`
- `error`: Only on an unexpected exception; the output is `{ error, response }`. Not reachable in normal use. Data: `{"error":"<exception message>","response":null}`

Config behaviour in the code:

- `payload_template`: Default values merged under the input. If a key collides with `triggered_by`, `timestamp` or `manual_payload`, the merged value overwrites them at the root.

Notes and limits:

- `triggered_by` is always `manual`: the user who started the run is not passed to the node.
- `timestamp` is the orchestrator's local time in ISO format.
- When the workflow has stored trigger or key-value state, the backend adds `$trigger_state` / `$kv_state` to the input, so they also appear in the output.
- With sample data the engine skips the node and passes the sample input on `out` as is, without `triggered_by`, `timestamp` or `manual_payload`.

Example node:

```json
{
  "node_id": "node-start",
  "label": "Run report",
  "operator_slug": "manual.trigger",
  "operator_version": "1.0.0",
  "config": {
    "payload_template": {
      "region": "north"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/manual.trigger.md

## Queue / Topic Consumer (`queue.trigger` 1.0.0)

Status: experimental. No queue consumer exists yet, so the trigger never starts a run by itself; `source`, `prefetch` and `ack_mode` are not read and nothing is acknowledged.

Consumes messages from an external Message Queue or Pub/Sub Topic.

Ports: `out` (default), `error`

Config:

- `source` (string, required): Resource ID of the message broker connection.
- `subscription` (string, required): The specific channel to listen to.
- `prefetch` (integer): Max unacknowledged messages.
- `ack_mode` (string) one of `auto`, `manual`: Auto: Ack on workflow start. Manual: Requires specific app to Ack.

In expressions (later nodes read its output; use your node's label instead of "Queue / Topic Consumer"):

- `$("Queue / Topic Consumer").item.json.message_id` (string)
- `$("Queue / Topic Consumer").item.json.queue` (string)
- `$("Queue / Topic Consumer").item.json.content` (object): The message body.
- `$("Queue / Topic Consumer").item.json.attributes` (object): Message headers/metadata.
- `$("Queue / Topic Consumer").item.json.content.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Queue / Topic Consumer").item.json.content.total` (number): returned by the worker, not suggested by the editor.
- `$("Queue / Topic Consumer").item.json.attributes.content-type` (string): returned by the worker, not suggested by the editor.

How it works: Entry node for queue-driven workflows. It reshapes the run's input into `{ message_id, queue, content, attributes }` and rejects messages from another queue than `subscription`; in this version no broker consumer starts it.

1. What starts it: no backend component consumes a broker for this node in this version. The workflow runs when it is started explicitly with a message-shaped input `{ message_id, queue, content, attributes }`.
2. Resolves the node config. When `subscription` is set and the input's `queue` is set and different, it returns `error`.
3. Otherwise outputs `message_id` (default `unknown`), `queue` (the input's, or `subscription`), `content` (the input's `content`, or the whole input) and `attributes` (default `{}`).

Ports at runtime:

- `out`: The message is accepted. Data: `{"message_id":"msg-7f3a9c","queue":"orders.created","content":{"order_id":"ord_123","total":129.99},"attributes":{"content-type":"application/json"}}`
- `error`: The input's `queue` differs from `subscription`. The output is the envelope `{ ok, errors, port }`. Data: `{"ok":false,"errors":["Queue mismatch: orders.created is not equal to orders.cancelled"],"port":"error"}`

Errors:

- `Queue mismatch: <subscription> is not equal to <queue>` → `error`: The workflow was started with a message from another queue.

Config behaviour in the code:

- `source`: Declared and required, but not read. `prefetch` and `ack_mode` are not read either: no message is acknowledged by this node.
- `subscription`: Only used to reject messages from another queue and as the default `queue` in the output.

Notes and limits:

- When the input has no `content`, the whole input (including any `$trigger_state` the backend adds) becomes `content`.
- With sample data the engine skips the node and passes the sample input on `out` unchanged.

Example node:

```json
{
  "node_id": "node-orders-queue",
  "label": "Orders queue",
  "operator_slug": "queue.trigger",
  "operator_version": "1.0.0",
  "config": {
    "source": "pi-credential-xxxx",
    "subscription": "orders.created",
    "prefetch": 10,
    "ack_mode": "auto"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/queue.trigger.md

## Webhook Receiver (`webhook.trigger` 1.0.0)

Status: available

Listens for external HTTP requests to trigger the workflow.

Ports: `out` (default), `error`

Config:

- `method` (string) one of `POST`, `GET`, `PUT`, `PATCH`, `DELETE`
- `path` (string): Custom path segment (e.g. /my-hook).
- `response_mode` (string) one of `immediate`, `workflow_end`: Immediate: Returns 200 OK instantly. Workflow End: Waits for workflow to finish and returns result.

In expressions (later nodes read its output; use your node's label instead of "Webhook Receiver"):

- `$("Webhook Receiver").item.json.body` (object)
- `$("Webhook Receiver").item.json.headers` (object)
- `$("Webhook Receiver").item.json.query` (object)
- `$("Webhook Receiver").item.json.headers.content-type` (string): returned by the worker, not suggested by the editor.
- `$("Webhook Receiver").item.json.headers.user-agent` (string): returned by the worker, not suggested by the editor.
- `$("Webhook Receiver").item.json.body.event` (string): returned by the worker, not suggested by the editor.
- `$("Webhook Receiver").item.json.body.data` (object): returned by the worker, not suggested by the editor.
- `$("Webhook Receiver").item.json.method` (string): returned by the worker, not suggested by the editor.

How it works: Entry node for workflows started by an HTTP call. It checks the request method and an optional shared secret, then outputs the request's `headers`, `body`, `query` and `method`.

1. What starts it: a `POST` to the backend at `/workflow-orchestration/trigger/webhooks/{mode}/{bindingIdentifier}`, where `bindingIdentifier` is an ingress binding id or slug that points to the workflow. The body limit is 5 MB. The call is synchronous by default; `execution_mode=async` (query string or body) returns at once with the instance id.
2. `mode` `test` runs the workflow draft; `prod` runs the default published version (or the latest one) and fails when none exists. The request becomes the run's input `{ body, headers, query, method }`.
3. The node resolves its config and compares the request method (upper-cased, default `GET`) with `method` (default `POST`) unless `method` is `ANY`.
4. Checks `auth_type`: `none` (default); `header` compares the header named `auth_config.header_name` with `auth_config.secret`; `basic` compares the whole `Authorization` header with `auth_config.secret`; any other value is rejected.
5. Outputs `{ headers, body, query, method }` on `out` with `meta.reply_mode`.

Ports at runtime:

- `out`: The method and authentication checks passed. Header names are lower-case. Data: `{"headers":{"content-type":"application/json","user-agent":"curl/8.7.1"},"body":{"event":"order.received","data":{"order_id":"ord_123","total":129.99}},"query":{},"method":"POST"}`
- `error`: The method or the authentication check failed. The output is the envelope `{ ok, errors, port, meta: { status_code } }`; `status_code` (405 or 401) is informational and does not change the HTTP response of the call. Data: `{"ok":false,"errors":["Authentication Failed: Invalid header secret"],"port":"error","meta":{"status_code":401}}`

Errors:

- `Method Not Allowed: Expected <method>, got <incoming>` → `error`: `method` is not `POST` or `ANY`. The ingress route only accepts `POST`, so any other value always fails.
- `Authentication Failed: Invalid header secret` → `error`: `auth_type` is `header` and the header is missing or different. `Authentication Failed: Invalid basic auth` is the `basic` equivalent.
- `Authentication Failed: Auth type <auth_type> not implemented` → `error`: `auth_type` is not `none`, `header` or `basic` (for example `jwt` or `hmac`).
- `No published version found for this workflow` → `error`: Returned by the backend, before the node runs, for a `prod` call to a workflow that was never published. `Webhook binding not found` means the binding id or slug is wrong.

Config behaviour in the code:

- `auth_type`: Undeclared, like `auth_config` (`header_name`, `secret`) and `reply_mode` (default `sync`, only echoed in `meta`). Values are compared as plain strings; `basic` does not decode the header.
- `method`: The code also accepts `ANY`, which is not in the schema's enum. Since the backend route is `POST`-only, keep `POST` or `ANY`.
- `path`: Declared but not read: the URL is defined by the ingress binding. `response_mode` is not read either; use `execution_mode=async` on the call for an immediate response.

Notes and limits:

- The ingress endpoint itself is unauthenticated; protection depends on `auth_type` in this node and on the binding. A failed check still creates a run, which ends on `error`.
- A paused workflow is not run: in `test` mode the call gets 423, in `prod` mode it gets 200 with a paused instance. In the editor with sample data the engine skips this node and passes the sample input on `out`.
- Downstream, read the payload at `{{ $json.body.<field> }}`.

Example node:

```json
{
  "node_id": "node-webhook",
  "label": "Order webhook",
  "operator_slug": "webhook.trigger",
  "operator_version": "1.0.0",
  "config": {
    "method": "POST",
    "auth_type": "header",
    "auth_config": {
      "header_name": "x-webhook-token",
      "secret": "<shared-secret>"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/webhook.trigger.md

## Workflow Chain Receiver (`workflow.trigger` 1.0.0)

Status: available

Receives execution requests from another workflow's Chain node.

Ports: `out` (default), `error`

Config:

- `accepted_caller_ids` (array): Select which workflows are allowed to invoke this one. Leave empty to accept calls from any workflow.

In expressions (later nodes read its output; use your node's label instead of "Workflow Chain Receiver"):

- `$("Workflow Chain Receiver").item.json.data` (object): The chain input data. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Workflow Chain Receiver").item.json.chain_context` (object): Traceability metadata from the caller.
- `$("Workflow Chain Receiver").item.json.chain_context.caller_flow_definition_id` (string)
- `$("Workflow Chain Receiver").item.json.chain_context.caller_flow_instance_id` (string)
- `$("Workflow Chain Receiver").item.json.chain_context.caller_flow_slug` (string)
- `$("Workflow Chain Receiver").item.json.chain_context.caller_node_id` (string)
- `$("Workflow Chain Receiver").item.json.chain_context.correlation_id` (string)
- `$("Workflow Chain Receiver").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Workflow Chain Receiver").item.json.customer_email` (string): returned by the worker, not suggested by the editor.
- `$("Workflow Chain Receiver").item.json.chain_context.root_flow_instance_result_id` (string): returned by the worker, not suggested by the editor.

How it works: Entry node for sub-workflows called by `workflow.chain`. It optionally restricts which workflows may call it, then outputs the data sent by the caller together with `chain_context`.

1. What starts it: a `workflow.chain` node in another workflow. The backend runs the draft when the caller is itself a draft run (`test`) and the default published version when the caller runs a published version (`prod`); `prod` fails when this workflow has no published version. The run's input is `{ data, chain_context }`.
2. Resolves the node config. When `accepted_caller_ids` is not empty and `chain_context.caller_flow_definition_id` is not in it, returns `error`.
3. Otherwise spreads `data` at the root, adds `chain_context` and returns `meta` with the caller's definition id, slug, instance id and the chain's correlation id.

Ports at runtime:

- `out`: The caller is accepted. Data: `{"order_id":"ord_123","customer_email":"ana@example.com","chain_context":{"caller_flow_definition_id":"<flow_definition_id>","caller_flow_instance_id":"<flow_instance_id>","caller_flow_slug":"order-intake","caller_node_id":"node-call-billing","correlation_id":"chain-8f2k1m9x0q4w7e3r5t6y","root_flow_instance_result_id":"<flow_instance_result_id>"}}`
- `error`: The caller is not in `accepted_caller_ids`. The output is the envelope `{ ok, errors, port, meta: { rejected_caller_id, rejected_caller_slug } }`. Data: `{"ok":false,"errors":["Caller workflow 'order-intake' is not in the accepted callers list"],"port":"error","meta":{"rejected_caller_id":"<flow_definition_id>","rejected_caller_slug":"order-intake"}}`

Errors:

- `Caller workflow '<caller_flow_slug or caller_flow_definition_id>' is not in the accepted callers list` → `error`: Add the caller's workflow definition id to `accepted_caller_ids`, or leave the list empty to accept any caller. A run started without `chain_context` (for example by hand) is also rejected when the list is not empty.

Config behaviour in the code:

- `accepted_caller_ids`: Matched against `chain_context.caller_flow_definition_id` (workflow definition ids, not slugs). Empty accepts every caller.

Notes and limits:

- The caller's data keys are spread at the root, so read them downstream as `$json.<field>`; a `data.chain_context` key would be replaced by the real `chain_context`.
- `chain_context.root_flow_instance_result_id` stays the same through every hop of a chain, so any sub-workflow can report the id of the top-level run.
- With sample data the engine skips the node and passes the sample input on `out` unchanged (without spreading `data`).

Example node:

```json
{
  "node_id": "node-from-parent",
  "label": "Called by order intake",
  "operator_slug": "workflow.trigger",
  "operator_version": "1.0.0",
  "config": {
    "accepted_caller_ids": [
      "<flow_definition_id>"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/workflow.trigger.md
