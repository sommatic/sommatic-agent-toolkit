# ops nodes

## Append Audit Log (`audit.append` 1.0.0)

Status: partial. Writes a structured `[AUDIT]` log line. It does not sign, hash-chain or persist the record. It returns `{ success: true }` on the default `out` port, so edges wired from the `success` port never fire; missing `action`, `actor` or `resource` throws instead of using the `error` port.

Appends an immutable entry to the secure audit trail.

Ports: `success` (default), `error`

Config:

- `action` (string, required): The specific action identifier (e.g. "ITEM_DELETED").

In expressions (later nodes read its output; use your node's label instead of "Append Audit Log"):

- `$("Append Audit Log").item.json.success` (boolean)

How it works: Writes one `[AUDIT] <action> by <actor> on <resource>` line to the orchestrator log and returns `{ success: true }`. The record is not signed, hash-chained or stored anywhere else.

1. Merges the input item with the resolved config (config wins).
2. Throws `Missing 'action'`, `Missing 'actor'` or `Missing 'resource'` when one of them is empty.
3. Logs `[AUDIT] <action> by <actor> on <resource>` at info level. The `audit` object passed with it (`decision`, `evidence`, `timestamp`) is not written, because the runtime logger prints only the message.
4. Returns `{ success: true }` with no port, so the engine routes through `out`.

Ports at runtime:

- `success`: Never emitted: the worker returns no port, so the engine routes through `out`, which this node does not declare. Edges drawn from `success` never fire.
- `error`: Never emitted: failures throw instead, which fails the run.

Errors:

- `Missing 'action'` → `error`: `action` is set neither on the node nor in the input item. Thrown: the run fails.
- `Missing 'actor'` → `error`: `actor` is set neither on the node nor in the input item. Thrown: the run fails.
- `Missing 'resource'` → `error`: `resource` is set neither on the node nor in the input item. Thrown: the run fails.

Config behaviour in the code:

- `actor`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `actor`, `resource`, `decision`, `evidence`.

Notes and limits:

- Partial: no signature, no hash chain, no tamper evidence and no database write. The only trace is a log line of the orchestrator, and its content is limited to action, actor and resource.
- Use it as the last node of a branch: nodes wired after `success` never run. The node output in the run is `{ success: true }`.
- A thrown error fails the whole run with `Node <node_id> (<slug>) failed: <message>` and edges from `error` do not fire. Inside a `flow.try` scope the engine sends it to the catch node instead.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-audit-approval",
  "label": "Audit approval",
  "operator_slug": "audit.append",
  "operator_version": "1.0.0",
  "config": {
    "action": "INVOICE_APPROVED",
    "actor": "{{ $json.approver_id }}",
    "resource": "invoice:{{ $json.invoice_id }}",
    "decision": "Permit"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/audit.append.md

## Emit Metric (`metrics.emit` 1.0.0)

Status: partial. On success the worker returns no port, so the engine follows `out`, which this node does not declare: an edge drawn from its success port never fires. Until it is fixed, do not chain nodes after its success path.

Publishes custom operational telemetry (metrics) to the monitoring system.

Ports: `success` (default), `error`

Config:

- `metric` (string, required): Unique name (e.g., `workflow.order.processed`).
- `kind` (string) one of `counter`, `gauge`, `histogram`: The behavior of the metric aggregation.

In expressions (later nodes read its output; use your node's label instead of "Emit Metric"):

- `$("Emit Metric").item.json.success` (boolean)

How it works: Writes one `[METRIC] <KIND> <metric>: <value>` line to the orchestrator log, meant for log-based collection, and returns `{ success: true }`. No metrics backend is called and labels are not written.

1. Merges the input item with the resolved config (config wins).
2. Throws `Missing 'metric'` when `metric` is empty and `Missing 'value'` when `value` is undefined or null (`0` is accepted).
3. Uses `kind` (default `counter`) upper-cased in the line; it is not checked against the enum and `value` is not checked to be numeric.
4. Logs `[METRIC] <KIND> <metric>: <value>` at info level. `labels` and the timestamp passed with it are not written.
5. Returns `{ success: true }` with no port, so the engine routes through `out`.

Ports at runtime:

- `success`: Never emitted: the worker returns no port, so the engine routes through `out`, which this node does not declare. Edges drawn from `success` never fire.
- `error`: Never emitted: failures throw instead, which fails the run.

Errors:

- `Missing 'metric'` → `error`: `metric` is set neither on the node nor in the input item. Thrown: the run fails.
- `Missing 'value'` → `error`: `value` is set neither on the node nor in the input item; the schema default `1` is not applied by the code. Thrown: the run fails.
- `kind.toUpperCase is not a function` → `error`: `kind` resolved to a non-string value. Thrown: the run fails.

Config behaviour in the code:

- `value`: Not in the config schema (only in the input contract), but read from the node config or the input item. Required at runtime despite the contract default of `1`.
- `labels`: Read from the node config or the input item, but never written to the log line.

Notes and limits:

- Partial: nodes wired after `success` never run, so place it at the end of a branch. The node output in the run is `{ success: true }`.
- A thrown error fails the whole run with `Node <node_id> (<slug>) failed: <message>` and edges from `error` do not fire. Inside a `flow.try` scope the engine sends it to the catch node instead.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-count-orders",
  "label": "Count processed orders",
  "operator_slug": "metrics.emit",
  "operator_version": "1.0.0",
  "config": {
    "metric": "workflow.order.processed",
    "kind": "counter",
    "value": 1
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/metrics.emit.md

## Checkpoint (`ops.checkpoint` 1.0.0)

Status: experimental. Always fails today: the worker calls `logger.debug`, which the runtime logger does not provide, so every run leaves through `error` with "logger.debug is not a function". Do not use it until it is fixed.

Marks a guaranteed durability point in the workflow execution.

Ports: `success` (default), `skip`, `error`

Config:

- `payload_hash_mode` (boolean): If true, the input payload must match exactly to be considered a duplicate replay.

How it works: Meant to skip replays of an operation by remembering an idempotency key in the workflow key-value state. In the current runtime it always leaves through `error` with `logger.debug is not a function`, before reading or writing any state.

1. Merges the input item with the resolved config (config wins).
2. Leaves through `error` with `Missing 'idempotency_key'` when the key is empty.
3. Builds the state key `chk:<idempotency_key>`; with `payload_hash_mode` it appends `:<md5>`.
4. Calls `logger.debug()`, which throws; the worker catches it and leaves through `error`. The steps below are not reached today.
5. Looks the key up in `$input.$kv_state`. Found: leaves through `skip` with the stored payload.
6. Not found: leaves through `success` with `{}` and asks the backend to save `{ timestamp, payload }` under the key through `meta.kv_state`.

Ports at runtime:

- `success`: Not reached in the current runtime: the `logger.debug()` call fails first. Shown with the shape the code builds. Data: `{}`
- `skip`: Not reached in the current runtime: the `logger.debug()` call fails first. Shown with the shape the code builds. Data: `{"order_id":"ord_123","total":129.9}`
- `error`: Every run today. The output is the whole returned object, `{ port, error }`, because the worker sets no `data`. Data: `{"port":"error","error":"logger.debug is not a function"}`

Errors:

- `logger.debug is not a function` → `error`: The worker calls `logger.debug()`, which the runtime logger does not provide. It happens on every run; there is no configuration that avoids it.
- `Missing 'idempotency_key'` → `error`: `idempotency_key` is set neither on the node nor in the input item.

Config behaviour in the code:

- `idempotency_key`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `idempotency_key`.
- `payload_hash_mode`: The hash is computed over the worker context `payload`, which the runtime does not set, so it is always the MD5 of `{}`: the suffix never distinguishes one payload from another.

Notes and limits:

- The worker calls `logger.debug()`, which the runtime logger does not provide (it offers `info`, `warning`, `error`, `log` and `success`). The call throws on every run.
- Key-value state lives in the workflow definition metadata (`kv_state`), shared by every run of that workflow. The backend injects it at run start as `$input.$kv_state` only when the run uses the draft graph; runs of a published version receive none. Writes (`meta.kv_state` of each step) are merged into the metadata after the run ends, so later nodes of the same run do not see them. There is no expiry.
- The worker returns its fields at the top level instead of under `data`, so the engine uses the whole returned object, `port` included, as the node output.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-checkpoint-order",
  "label": "Checkpoint order",
  "operator_slug": "ops.checkpoint",
  "operator_version": "1.0.0",
  "config": {
    "idempotency_key": "{{ $json.order_id }}",
    "payload_hash_mode": false
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ops.checkpoint.md

## Deduplicate (`ops.dedupe` 1.0.0)

Status: experimental. Always fails today: the worker calls `logger.debug`, which the runtime logger does not provide, and the error is not caught, so the whole run fails. `ttl_ms` is never applied either.

Filters duplicate payloads based on a derived key and time window.

Ports: `unique` (default), `duplicate`, `error`

Config:

- `key_template` (string, required, expression): Expression that produces the dedupe key, e.g. `{{ $json.messageId }}`. `payload` is not a variable of the expression engine, so `{{payload.messageId}}` never resolves and every run shares the same literal key.
- `ttl_ms` (number): Window duration to remember keys.

In expressions (later nodes read its output; use your node's label instead of "Deduplicate"):

- `$("Deduplicate").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Deduplicate").item.json.messageId` (string): returned by the worker, not suggested by the editor.
- `$("Deduplicate").item.json.subject` (string): returned by the worker, not suggested by the editor.

How it works: Meant to route an item to `unique` the first time a key is seen and to `duplicate` afterwards, using the workflow key-value state. In the current runtime it throws `logger.debug is not a function` before the check, so the run fails.

1. Resolves `key_template` as an expression and merges the input item with the config (config wins).
2. Throws `Missing 'key_template'` when the key is empty.
3. Builds the state key `dedupe:<key_template>`.
4. Calls `logger.debug()`, which throws; the worker does not catch it, so the run fails. The steps below are not reached today.
5. Looks the key up in `$input.$kv_state`: found → `duplicate`; not found → `unique`, saving the key with the current time in milliseconds through `meta.kv_state`. Both pass the input item through unchanged.

Ports at runtime:

- `unique`: Not reached in the current runtime: the `logger.debug()` call fails first. Shown with the shape the code builds. Data: `{"messageId":"msg_8f2a","subject":"Invoice 1042"}`
- `duplicate`: Not reached in the current runtime: the `logger.debug()` call fails first. Shown with the shape the code builds. Data: `{"messageId":"msg_8f2a","subject":"Invoice 1042"}`
- `error`: Never emitted: failures throw instead, which fails the run.

Errors:

- `logger.debug is not a function` → `error`: The worker calls `logger.debug()`, which the runtime logger does not provide. Thrown on every run: the run fails.
- `Missing 'key_template'` → `error`: `key_template` is set neither on the node nor in the input item. Thrown: the run fails.

Config behaviour in the code:

- `key_template`: Resolved once as node config: `{{ $json.messageId }}` works, `{{payload.messageId}}` does not (it stays literal, so every run shares one key). Mixed text such as `mail:{{ $json.messageId }}` gives a string key.
- `ttl_ms`: Read but never applied: a key, once saved, would stay a duplicate indefinitely.

Notes and limits:

- The worker calls `logger.debug()`, which the runtime logger does not provide (it offers `info`, `warning`, `error`, `log` and `success`). The call throws on every run.
- Key-value state lives in the workflow definition metadata (`kv_state`), shared by every run of that workflow. The backend injects it at run start as `$input.$kv_state` only when the run uses the draft graph; runs of a published version receive none. Writes (`meta.kv_state` of each step) are merged into the metadata after the run ends, so later nodes of the same run do not see them. There is no expiry.
- Even once fixed, two items with the same key in the same run would both be `unique`, because writes are saved only after the run ends.
- A thrown error fails the whole run with `Node <node_id> (<slug>) failed: <message>` and edges from `error` do not fire. Inside a `flow.try` scope the engine sends it to the catch node instead.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-dedupe-mail",
  "label": "Skip repeated emails",
  "operator_slug": "ops.dedupe",
  "operator_version": "1.0.0",
  "config": {
    "key_template": "{{ $json.messageId }}",
    "ttl_ms": 3600000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ops.dedupe.md

## Read State (`ops.state.read` 1.0.0)

Status: partial. `instance` scope always returns `miss`. Workflow-scoped state is only available in test runs of the draft, not in runs of a published version.

Retrieves a persistent value from the workflow state store.

Ports: `success` (default), `miss`, `error`

Config:

- `scope` (string, required) one of `instance`, `case`, `global`: Visibility level to read from (Instance, Case, or Global system-wide).

In expressions (later nodes read its output; use your node's label instead of "Read State"):

- `$("Read State").item.json.value` (any): The stored data.

How it works: Reads a value by `key`. The `global` and `case` scopes read the workflow key-value state (`kv_state`); the `instance` scope always returns `miss` in the current runtime.

1. Merges the input item with the resolved config (config wins).
2. Uses `scope` (default `instance`) and leaves through `error` with `Missing 'key'` when `key` is empty.
3. `global`: looks up `<key>` in `$input.$kv_state`. `case`: looks up `case:<key>` in the same store.
4. `instance`: reads the worker context `state`, which the runtime does not provide, so the value is always undefined.
5. An undefined value leaves through `miss` with `{ key }`; anything else through `success` with `{ value }`.

Ports at runtime:

- `success`: The key exists in `kv_state` (`global` or `case` scope). Data: `{"value":"2026-11-25T23:00:00.000Z"}`
- `miss`: The key is not in `kv_state`, the run received no `kv_state`, or the scope is `instance`. Data: `{"key":"last_sync_at"}`
- `error`: `key` is empty. The output is the whole returned object, `{ port, error }`. Data: `{"port":"error","error":"Missing 'key'"}`

Errors:

- `Missing 'key'` → `error`: `key` is set neither on the node nor in the input item.

Config behaviour in the code:

- `key`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `key`.
- `scope`: `case` is not isolated per case: it only prefixes the key with `case:` in the same per-workflow store as `global`. `global` is per workflow, not system-wide.

Notes and limits:

- Key-value state lives in the workflow definition metadata (`kv_state`), shared by every run of that workflow. The backend injects it at run start as `$input.$kv_state` only when the run uses the draft graph; runs of a published version receive none. Writes (`meta.kv_state` of each step) are merged into the metadata after the run ends, so later nodes of the same run do not see them. There is no expiry.
- Values are only written by `ops.dedupe`, `ops.checkpoint` and `ops.state.write`, which all fail in the current runtime, so `kv_state` only holds what was stored earlier.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-read-last-sync",
  "label": "Read last sync time",
  "operator_slug": "ops.state.read",
  "operator_version": "1.0.0",
  "config": {
    "scope": "global",
    "key": "last_sync_at"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ops.state.read.md

## Write State (`ops.state.write` 1.0.0)

Status: experimental. Always fails today: the worker calls `logger.debug`, which the runtime logger does not provide, so every run leaves through `error` with "logger.debug is not a function". Do not use it until it is fixed. Writes in `instance` scope and `ttl_ms` are not applied either.

Persists a value to the persistent state store.

Ports: `success` (default), `error`

Config:

- `scope` (string, required) one of `instance`, `case`, `global`: Visibility level of the stored variable.

In expressions (later nodes read its output; use your node's label instead of "Write State"):

- `$("Write State").item.json.value` (any): The stored value confirmation.

How it works: Meant to store a value under `key` in the run (`instance`) or in the workflow key-value state (`global`, `case`). In the current runtime it always leaves through `error` with `logger.debug is not a function`, so nothing is written.

1. Merges the input item with the resolved config (config wins).
2. Uses `scope` (default `instance`) and leaves through `error` with `Missing 'key'` when `key` is empty.
3. Calls `logger.debug()`, which throws; the worker catches it and leaves through `error`. The steps below are not reached today.
4. `global` / `case`: returns `{ value }` on `success` and asks the backend to save it under `<key>` or `case:<key>` through `meta.kv_state`.
5. `instance`: returns `{ _state_update, value, port }`, which the engine does not apply: the run variables do not change.

Ports at runtime:

- `success`: Not reached in the current runtime: the `logger.debug()` call fails first. Shown with the shape the code builds. Data: `{"value":"2026-11-26T15:04:05.000Z"}`
- `error`: Every run today. The output is the whole returned object, `{ port, error }`. Data: `{"port":"error","error":"logger.debug is not a function"}`

Errors:

- `logger.debug is not a function` → `error`: The worker calls `logger.debug()`, which the runtime logger does not provide. It happens on every run; there is no configuration that avoids it.
- `Missing 'key'` → `error`: `key` is set neither on the node nor in the input item.

Config behaviour in the code:

- `key`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `key`, `value`, `ttl_ms`.
- `ttl_ms`: Only logged; it is never applied.

Notes and limits:

- The worker calls `logger.debug()`, which the runtime logger does not provide (it offers `info`, `warning`, `error`, `log` and `success`). The call throws on every run.
- Key-value state lives in the workflow definition metadata (`kv_state`), shared by every run of that workflow. The backend injects it at run start as `$input.$kv_state` only when the run uses the draft graph; runs of a published version receive none. Writes (`meta.kv_state` of each step) are merged into the metadata after the run ends, so later nodes of the same run do not see them. There is no expiry.
- To keep a value for later nodes of the same run, use the node output instead: downstream nodes read it with `{{ $json.<field> }}` or by node name.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-save-last-sync",
  "label": "Save last sync time",
  "operator_slug": "ops.state.write",
  "operator_version": "1.0.0",
  "config": {
    "scope": "global",
    "key": "last_sync_at",
    "value": "{{ $now }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ops.state.write.md

## End Trace Span (`ops.trace.end` 1.0.0)

Status: available

Closes an active distributed tracing span.

Ports: `success` (default), `error`

Config:

- `name` (string, required): Name of the span to close (must match Start Span).

In expressions (later nodes read its output; use your node's label instead of "End Trace Span"):

- `$("End Trace Span").item.json.success` (boolean)
- `$("End Trace Span").item.json.duration_ms` (number) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("End Trace Span").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Writes a `[TRACE-END] <name>` line to the orchestrator log and returns `{ success: true }` on `success`. It does not look up or close a span and computes no duration.

1. Merges the input item with the resolved config (config wins).
2. Leaves through `error` with `Missing 'name'` when `name` is empty. `span_id` is not checked, although the input contract marks it as required.
3. Logs `[TRACE-END] <name>` at info level; `trace_id`, `span_id` and `attributes` passed with it are not written.
4. Returns `{ port: "success", success: true }`; the engine uses that whole object as the output.

Ports at runtime:

- `success`: `name` is set. Data: `{"port":"success","success":true}`
- `error`: `name` is empty. Data: `{"port":"error","error":"Missing 'name'"}`

Errors:

- `Missing 'name'` → `error`: `name` is set neither on the node nor in the input item.

Config behaviour in the code:

- `span_id`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `trace_id`, `span_id`, `attributes`. None of them is written to the log.

Notes and limits:

- `duration_ms` appears in the output contract but is never returned.
- The runtime logger prints only the message text: the structured object passed with it is not written to the log.
- The worker returns its fields at the top level instead of under `data`, so the engine uses the whole returned object, `port` included, as the node output.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-trace-end-checkout",
  "label": "End checkout span",
  "operator_slug": "ops.trace.end",
  "operator_version": "1.0.0",
  "config": {
    "name": "checkout",
    "trace_id": "{{ $json.trace_id }}",
    "span_id": "{{ $json.span_id }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ops.trace.end.md

## Start Trace Span (`ops.trace.start` 1.0.0)

Status: available

Initiates a new Distributed Tracing Span for deep observability.

Ports: `success` (default), `error`

Config:

- `name` (string, required): Human-readable name for the span phase.

In expressions (later nodes read its output; use your node's label instead of "Start Trace Span"):

- `$("Start Trace Span").item.json.trace_id` (string)
- `$("Start Trace Span").item.json.span_id` (string)
- `$("Start Trace Span").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Generates a trace id and a span id, writes a `[TRACE-START] <name>` line to the orchestrator log and returns both ids. No tracing backend is called.

1. Merges the input item with the resolved config (config wins).
2. Uses `parent_trace_id` as the trace id when set; otherwise generates a UUID v4.
3. Leaves through `error` with `Missing 'name'` when `name` is empty.
4. Generates the span id (UUID v4) and logs `[TRACE-START] <name>` at info level; the ids and `attributes` passed with it are not written.
5. Returns `{ port: "success", trace_id, span_id }`; the engine uses that whole object as the output.

Ports at runtime:

- `success`: `name` is set. Data: `{"port":"success","trace_id":"94d2f2da-7886-4e23-8bbb-b8c841d99b21","span_id":"50cb8ce0-8949-4f60-a5ff-7795654af4d7"}`
- `error`: `name` is empty. Data: `{"port":"error","error":"Missing 'name'"}`

Errors:

- `Missing 'name'` → `error`: `name` is set neither on the node nor in the input item.

Config behaviour in the code:

- `parent_trace_id`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `parent_trace_id`, `attributes`.
- `attributes`: Accepted but not written anywhere: the log line contains only the name.

Notes and limits:

- The ids are not propagated automatically and are not linked to the run ids. Pass them on explicitly, for example `{{ $json.trace_id }}` and `{{ $json.span_id }}` in `ops.trace.end`.
- The runtime logger prints only the message text: the structured object passed with it is not written to the log.
- The worker returns its fields at the top level instead of under `data`, so the engine uses the whole returned object, `port` included, as the node output.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-trace-start-checkout",
  "label": "Start checkout span",
  "operator_slug": "ops.trace.start",
  "operator_version": "1.0.0",
  "config": {
    "name": "checkout"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ops.trace.start.md

## Begin Saga (`saga.begin` 1.0.0)

Status: experimental. Returns a `saga_id` and a `_context_update` object that the execution engine never reads: no saga scope is registered and no compensation is tracked.

Initiates a distributed transaction using the Saga pattern.

Ports: `success` (default), `error`

Config:

- `rollback_on` (array): List of error codes or statuses that should trigger an automatic rollback execution.

In expressions (later nodes read its output; use your node's label instead of "Begin Saga"):

- `$("Begin Saga").item.json.saga_id` (string): Unique Transaction ID
- `$("Begin Saga").item.json.status` (string)
- `$("Begin Saga").item.json.port` (string): returned by the worker, not suggested by the editor.
- `$("Begin Saga").item.json._context_update` (object): returned by the worker, not suggested by the editor.
- `$("Begin Saga").item.json._context_update.saga` (object): returned by the worker, not suggested by the editor.

How it works: Experimental. Generates a `saga_id` (UUID v4), logs `[SAGA-BEGIN]` and returns the id with a `_context_update` object that the engine ignores: no saga scope is registered and no compensation is tracked.

1. Merges the input item with the resolved config (config wins).
2. Uses `rollback_on` (default `["ERROR", "FAILURE"]`) and `steps` (default `[]`).
3. Generates `saga_id` and logs `[SAGA-BEGIN] Starting Saga <saga_id> with <n> steps.` at info level.
4. Returns `{ port: "success", saga_id, status: "active", _context_update }`; the engine uses that whole object as the output and does not read `_context_update`.

Ports at runtime:

- `success`: Always, in practice. Data: `{"port":"success","saga_id":"ce78b34b-0bf5-4372-89b0-ae0eb6adddc1","status":"active","_context_update":{"saga":{"id":"ce78b34b-0bf5-4372-89b0-ae0eb6adddc1","steps":[{"name":"reserve_stock","undo":{"action":"release_stock"}}],"rollback_on":["ERROR","FAILURE"],"history":[]}}}`
- `error`: Only if an unexpected exception occurs while building the result. Data: `{"port":"error","error":"<message>"}`

Config behaviour in the code:

- `steps`: Not in the config schema (only in the input contract), but read from the node config or the input item. The steps are only copied into `_context_update`; nothing executes `do` or `undo`.
- `rollback_on`: Copied into `_context_update`; nothing evaluates it.

Notes and limits:

- Missing for a working saga: the engine does not read `_context_update`, keeps no saga scope, records no step history and never runs `undo` steps. `saga.compensate` cannot find the saga from the context either.
- If you use the id, pass it on explicitly with `{{ $json.saga_id }}`. Model rollbacks today with `flow.try` and explicit compensation nodes.
- The worker returns its fields at the top level instead of under `data`, so the engine uses the whole returned object, `port` included, as the node output.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-begin-order-saga",
  "label": "Begin order saga",
  "operator_slug": "saga.begin",
  "operator_version": "1.0.0",
  "config": {
    "rollback_on": [
      "ERROR",
      "FAILURE"
    ],
    "steps": [
      {
        "name": "reserve_stock",
        "undo": {
          "action": "release_stock"
        }
      }
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/saga.begin.md

## Compensate Saga (`saga.compensate` 1.0.0)

Status: experimental. Always fails today: the worker calls `logger.warn`, which the runtime logger does not provide. Even when fixed, the `COMPENSATE` signal it returns is not read by the execution engine.

Triggers the compensation process for a distributed transaction (Saga).

Ports: `compensated` (default), `error`

In expressions (later nodes read its output; use your node's label instead of "Compensate Saga"):

- `$("Compensate Saga").item.json.compensated` (boolean): True if compensation workflow initiated.
- `$("Compensate Saga").item.json.__signal` (string): returned by the worker, not suggested by the editor.
- `$("Compensate Saga").item.json.saga_id` (string): returned by the worker, not suggested by the editor.
- `$("Compensate Saga").item.json.reason` (string): returned by the worker, not suggested by the editor.
- `$("Compensate Saga").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Experimental. Meant to trigger the rollback of a saga. In the current runtime it always leaves through `error` with `logger.warn is not a function`; even then, the `__signal: "COMPENSATE"` it would return is not read by the engine, so no undo step runs.

1. Merges the input item with the resolved config (config wins).
2. Uses `reason` (default `Manual Trigger`) and `saga_id` from the config or the input item.
3. With or without `saga_id`, calls `logger.warn()`, which throws; the worker catches it and leaves through `error`. The steps below are not reached today.
4. Without `saga_id`: would leave through `error` with `No Active Saga`.
5. With `saga_id`: would return `{ __signal: "COMPENSATE", saga_id, reason, port: "compensated", compensated: true }`, which the engine passes on as plain output.

Ports at runtime:

- `compensated`: Not reached in the current runtime: the `logger.warn()` call fails first. Shown with the shape the code builds. Data: `{"__signal":"COMPENSATE","saga_id":"ce78b34b-0bf5-4372-89b0-ae0eb6adddc1","reason":"Payment declined","port":"compensated","compensated":true}`
- `error`: Every run today. The output is the whole returned object, `{ port, error }`. Data: `{"port":"error","error":"logger.warn is not a function"}`

Errors:

- `logger.warn is not a function` → `error`: The worker calls `logger.warn()`, which the runtime logger does not provide. It happens on every run; there is no configuration that avoids it.
- `No Active Saga` → `error`: Not reached today. It would mean that `saga_id` is set neither on the node nor in the input item; the fallback to an active saga in the context never finds one.

Config behaviour in the code:

- `saga_id`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `saga_id`, `reason`.

Notes and limits:

- The worker calls `logger.warn()`, which the runtime logger does not provide (it offers `info`, `warning`, `error`, `log` and `success`). The call throws on every run.
- Missing for a working compensation: the engine does not read `__signal`, keeps no saga history and has no step that runs `undo` logic. Model rollbacks today with `flow.try` and explicit compensation nodes.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-compensate-order",
  "label": "Compensate order saga",
  "operator_slug": "saga.compensate",
  "operator_version": "1.0.0",
  "config": {
    "saga_id": "{{ $json.saga_id }}",
    "reason": "Payment declined"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/saga.compensate.md

## Vectry Log (`vectry.log` 1.0.0)

Status: experimental. Always fails today: the worker calls `logger.debug`, which the runtime logger does not provide, so every run leaves through `error` with "logger.debug is not a function". Do not use it until it is fixed.

Emits a structured causal event to the Vectry Operational Intelligence Platform.

Ports: `success` (default), `error`

Config:

- `api_key` (string, required)
- `endpoint` (string)
- `system_domain` (string)
- `system_entity` (string)

In expressions (later nodes read its output; use your node's label instead of "Vectry Log"):

- `$("Vectry Log").item.json.success` (boolean)
- `$("Vectry Log").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Meant to send one event to the Vectry ingest API (`POST <endpoint>/v1/ingest`). In the current runtime it leaves through `error` with `logger.debug is not a function` right before the request, so no event is sent.

1. Merges the input item with the resolved config (config wins).
2. Leaves through `error` with `Missing 'api_key' for Vectry` when no API key is available, and with `Missing 'operation'` when `operation` is empty.
3. Builds the event name `<system_domain>.<system_entity>.<operation>` (both default to `default`) and the body `{ dataset, event, level, timestamp, data, tags, source: "sommatic-orchestrator" }`, where `data` is `payload` plus `entity_id` and `operation`.
4. Calls `logger.debug()`, which throws; the worker catches it and leaves through `error`. The step below is not reached today.
5. Sends the body with `Authorization: Bearer <api_key>` and returns `{ port: "success", success: true }`.

Ports at runtime:

- `success`: Not reached in the current runtime: the `logger.debug()` call fails first. Shown with the shape the code builds. Data: `{"port":"success","success":true}`
- `error`: Every run today. The output is the whole returned object, `{ port, success, error }`. Data: `{"port":"error","success":false,"error":"logger.debug is not a function"}`

Errors:

- `logger.debug is not a function` → `error`: The worker calls `logger.debug()`, which the runtime logger does not provide. It happens on every run; there is no configuration that avoids it.
- `Missing 'api_key' for Vectry` → `error`: No API key is available for the call. Set `api_key`.
- `Missing 'operation'` → `error`: `operation` is set neither on the node nor in the input item.
- `Request failed with status code <status>` → `error`: Not reached today. It would mean Vectry rejected the event (for example a wrong key or endpoint).

Config behaviour in the code:

- `api_key`: A literal secret: the node has no `connection_id`, so the key is stored in the flow, its version history and Git.
- `endpoint`: Base URL; `/v1/ingest` is appended.
- `operation`: Not in the config schema (only in the input contract), but read from the node config or, when unset there, from the input item: `operation`, `system_entity_id`, `severity` (default `info`), `tags` (default `[]`) and `payload`.
- `payload`: The configured `payload`, or the node input item when none is configured. Its keys are spread into `data`.

Notes and limits:

- The worker calls `logger.debug()`, which the runtime logger does not provide (it offers `info`, `warning`, `error`, `log` and `success`). The call throws on every run.
- Until it is fixed, send events with `io.http` to the same ingest endpoint and body.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.
- The `execution` settings (`retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `timeout_ms`) are accepted, but neither this worker nor the engine applies them.

Example node:

```json
{
  "node_id": "node-log-order-shipped",
  "label": "Log order shipped",
  "operator_slug": "vectry.log",
  "operator_version": "1.0.0",
  "config": {
    "api_key": "<vectry_api_key>",
    "endpoint": "https://api.example.com",
    "system_domain": "sales",
    "system_entity": "order",
    "operation": "shipped",
    "system_entity_id": "{{ $json.order_id }}",
    "severity": "info"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/vectry.log.md
