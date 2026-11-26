# flow nodes

## If Condition (`flow.if` 1.0.0)

Status: available

Evaluates a boolean condition against the input payload to bifurcate the execution flow.

Ports: `true` (default), `false`, `error`

Config:

- `expr` (string, required, expression): An expression that must evaluate to a boolean. Wrap it in {{ }} to use the Sommatic AI Expression Engine (JavaScript) with variables like $json, $input or $("Node Name"), e.g. {{ $json.age >= 18 }} or {{ $json.status === "active" }}. Without {{ }} the text is evaluated as JSONata against the payload, where fields are referenced directly: age >= 18 or status = "active". $json is not bound in JSONata, so $json.age >= 18 without {{ }} always evaluates to false.
- `treat_missing_as` (boolean): If enabled, undefined or null results from the expression will automatically route to the False port instead of throwing an error.

In expressions (later nodes read its output; use your node's label instead of "If Condition"):

- `$("If Condition").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("If Condition").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("If Condition").item.json.amount` (number): returned by the worker, not suggested by the editor.
- `$("If Condition").item.json.status` (string): returned by the worker, not suggested by the editor.

How it works: Evaluates a condition and sends the unchanged payload through `true` or `false`.

1. Resolves `expr`: a `{{ }}` is evaluated by the Expression Engine (JavaScript in an isolated context, 100 ms limit) with `$json`, `$("Node")`, `$now` and the other engine variables.
2. If the resolved value is `undefined`, `null` or `""`, returns an error envelope without a port (see errors).
3. A boolean is used as is.
4. A string is evaluated as JSONata against the payload, where fields are referenced directly: `amount > 1000`, `status = "active"`. This also applies to a `{{ }}` that returned a string, and to a `{{ }}` that failed in the engine (its raw text is then parsed as JSONata and fails).
5. Any other type (number, object, array) cannot be compiled as JSONata and goes to `error`.
6. Converts the result with `!!result` and sends the payload through `true` or `false`, with `meta.evaluation` `{ expr, result, raw_result }` (`expr` is the original text).

Ports at runtime:

- `true`: The condition is truthy. Data: `{"order_id":"ord_123","amount":1250,"status":"active"}`
- `false`: The condition is falsy, including `undefined` and `null` JSONata results. Data: `{"order_id":"ord_124","amount":80,"status":"active"}`
- `error`: JSONata compilation or evaluation failed. Data: `{"ok":false,"errors":["Expression evaluation failed: path.charAt is not a function"],"port":"error"}`

Errors:

- `Missing configuration: expr is required.` → `out`: `expr` is empty or its `{{ }}` returned `undefined`, `null` or `""` (for example `{{ $json.flag }}` on a missing field). The envelope has no port, so the engine routes it to `out`, which this node does not have: the branch stops silently. Compare explicitly, for example `{{ $json.flag === true }}`.
- `Expression evaluation failed: path.charAt is not a function` → `error`: The `{{ }}` returned a number, object or array. Return a boolean, for example `{{ $json.items.length > 0 }}`.
- `Expression evaluation failed: <JSONata message>` → `error`: Invalid JSONata, or a `{{ }}` with a JavaScript error whose raw text was then parsed as JSONata (for example `Expected ":", got "}"`).

Config behaviour in the code:

- `expr`: Without `{{ }}`, `$json` is not bound in JSONata: `$json.amount > 1000` is always false. A `{{ }}` returning a string such as `{{ $json.name }}` is evaluated again as a JSONata path and is usually false.
- `treat_missing_as`: Has no visible effect: `undefined` and `null` results always go to `false`, and nothing is thrown either way.

Notes and limits:

- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-high-value",
  "label": "High value?",
  "operator_slug": "flow.if",
  "operator_version": "1.0.0",
  "config": {
    "expr": "{{ $json.amount > 1000 }}",
    "treat_missing_as": false
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.if.md

## Join / Merge (`flow.join` 1.0.0)

Status: available

Consolidates multiple execution branches back into a single path.

Ports: `out` (default), `timeout`, `error`

Config:

- `mode` (string) one of `wait_all`, `wait_any`: Strategy for synchronization.
- `timeout_ms` (integer): Maximum time to wait. 0 means infinite wait.

In expressions (later nodes read its output; use your node's label instead of "Join / Merge"):

- `$("Join / Merge").item.json.payload` (array) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Join / Merge").item.json.merged` (array): returned by the worker, not suggested by the editor.
- `$("Join / Merge").item.json.count` (number): returned by the worker, not suggested by the editor.
- `$("Join / Merge").item.json.mode` (string): returned by the worker, not suggested by the editor.

How it works: Collects the results of the items a `flow.split` fanned out and emits them as one array, once the split `done` signal and every item have arrived.

1. The engine buffers every arrival at a join node instead of running it. An arrival through a `done` port marks the gate ready and sets the expected count to `total_items`; any other arrival adds its payload to the list.
2. When `done` has arrived and the list holds at least the expected count, the engine runs the worker once with the list as `inputs` and clears the gate.
3. The worker returns `{ merged, count, mode }` through `out`; `merged` keeps arrival order.
4. With "Execute step" (no engine inputs), `merged` is built from the outputs of the executed nodes in the run graph, or `[payload]` when there are none.

Ports at runtime:

- `out`: All items arrived after the split `done` signal. Data: `{"merged":[{"order_id":"ord_1","status":"synced"},{"order_id":"ord_2","status":"synced"}],"count":2,"mode":"wait_all"}`
- `timeout`: Never emitted: `timeout_ms` is ignored.
- `error`: Never emitted by the worker.

Config behaviour in the code:

- `mode`: Only echoed in the output: `wait_any` behaves like `wait_all`.
- `timeout_ms`: Ignored: the join never times out.

Notes and limits:

- Without an edge from a `flow.split` `done` port into the join, the join never runs: arrivals from ordinary parallel branches are buffered forever, nothing after the join runs, and the run still completes.
- If an item branch ends elsewhere (an `error` port, a `false` port without an edge) or the split uses `batch_size` > 1, the expected count is never reached and the join does not run.
- An empty array in the split sends only `done`; the join then runs with `merged: []` and `count: 0`.
- Join gates live in memory for the current run only.

Example node:

```json
{
  "node_id": "node-collect-orders",
  "label": "Collect orders",
  "operator_slug": "flow.join",
  "operator_version": "1.0.0",
  "config": {
    "mode": "wait_all",
    "timeout_ms": 0
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.join.md

## Mutex Lock (`flow.mutex` 1.0.0)

Status: experimental. Computes the lock key and returns it in `meta.mutex`, but the execution engine never reads it: no lock is acquired and execution always continues through `out`.

Ensures exclusive access to a critical section of the workflow via a distributed lock.

Ports: `out` (default), `timeout`, `error`

Config:

- `key_expr` (string, required, expression): JSONata expression to derive the unique lock ID (e.g. `data.userId`).
- `ttl_seconds` (integer): Safety timeout to automatically release the lock if the workflow crashes.

In expressions (later nodes read its output; use your node's label instead of "Mutex Lock"):

- `$("Mutex Lock").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Mutex Lock").item.json.user_id` (string): returned by the worker, not suggested by the editor.
- `$("Mutex Lock").item.json.action` (string): returned by the worker, not suggested by the editor.

How it works: Experimental. Computes a lock key and passes the payload through `out`; no lock is acquired, because the engine never reads the lock request.

1. Resolves the config; `ttl_seconds` defaults to 30.
2. If the original `key_expr` text contains `{{`, the resolved value is used as the key (converted to a string). Otherwise `key_expr` is evaluated as JSONata against the payload (`user_id`); a falsy result or no `key_expr` gives `global_lock`.
3. Returns the payload unchanged through `out` with `meta.mutex` `{ action: "acquire", key, ttl }`.
4. The engine ignores `meta.mutex`: nothing is locked, nothing waits and concurrent runs are not serialized.

Ports at runtime:

- `out`: Always, including when the JSONata key fails (see errors). Data: `{"user_id":"u-42","action":"export"}`
- `timeout`: Never emitted.
- `error`: Never emitted.

Errors:

- `Lock key evaluation failed` → `out`: `key_expr` is invalid JSONata. The envelope has no port, so the engine routes it to `out` and the next node receives `{ ok: false, errors: ["Lock key evaluation failed"] }` as its payload.

Config behaviour in the code:

- `ttl_seconds`: Only echoed in `meta.mutex.ttl`.

Notes and limits:

- Not implemented: the engine has no lock store. Do not rely on this node for mutual exclusion; make the protected operation idempotent instead.
- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.

Example node:

```json
{
  "node_id": "node-lock-user",
  "label": "Lock user",
  "operator_slug": "flow.mutex",
  "operator_version": "1.0.0",
  "config": {
    "key_expr": "{{ $json.user_id }}",
    "ttl_seconds": 30
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.mutex.md

## Rate Limit (`flow.rate.limit` 1.0.0)

Status: experimental. Nothing is enforced: the limit is only reported in `meta`, `throttled` is never emitted and execution always continues through `out`.

Throttles the number of executions allowed within a specific time window.

Ports: `out` (default), `throttled`, `error`

Config:

- `limit` (integer): Number of allowed executions in the window.
- `window_seconds` (integer): Time duration for the rate limit window.
- `key_expr` (string, expression): JSONata expression to derive the unique key. If empty, applies globally.

In expressions (later nodes read its output; use your node's label instead of "Rate Limit"):

- `$("Rate Limit").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Rate Limit").item.json.user_id` (string): returned by the worker, not suggested by the editor.
- `$("Rate Limit").item.json.action` (string): returned by the worker, not suggested by the editor.

How it works: Computes a throttling key and passes the payload through `out` with the limit as metadata; no limit is enforced, because the engine never reads it.

1. Resolves the config; `limit` defaults to 10 and `window_seconds` to 60.
2. If the original `key_expr` text contains `{{`, the resolved value is used as the key (converted to a string). Otherwise `key_expr` is evaluated as JSONata against the payload (`user_id`); a falsy result or no `key_expr` gives `global`.
3. A JSONata error is ignored and the key stays `global`.
4. Returns the payload unchanged through `out` with `meta.rate_limit` `{ key, limit, window }`. The engine ignores it: every execution passes.

Ports at runtime:

- `out`: Always. Data: `{"user_id":"u-42","action":"export"}`
- `throttled`: Never emitted: no counter is kept.
- `error`: Never emitted.

Config behaviour in the code:

- `limit`: Only echoed in `meta.rate_limit`; `window_seconds` is echoed as `window`.

Notes and limits:

- Not implemented: there is no shared counter, so `throttled` never fires. Rate-limit at the called service or space calls with your own logic.
- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.

Example node:

```json
{
  "node_id": "node-limit-exports",
  "label": "Limit exports",
  "operator_slug": "flow.rate.limit",
  "operator_version": "1.0.0",
  "config": {
    "limit": 10,
    "window_seconds": 60,
    "key_expr": "{{ $json.user_id }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.rate.limit.md

## Split In Batches (`flow.split` 1.0.0)

Status: available

Splits an array into individual items or batches for parallel or iterative processing.

Ports: `out` (default), `done`, `error`

Config:

- `path` (string, expression): JSONata path to the array in the input payload (e.g. `data.items`). If empty, the root payload is treated as the array.
- `batch_size` (integer): Number of items to include in each emitted batch.

In expressions (later nodes read its output; use your node's label instead of "Split In Batches"):

- `$("Split In Batches").item.json.payload` (array): The batch of items. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Split In Batches").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Split In Batches").item.json.total` (number): returned by the worker, not suggested by the editor.

How it works: Fans out an array: the engine runs the nodes connected to `out` once per item (or batch), then signals `done` with the item count.

1. Resolves `path`. A `{{ }}` that returns an array or object (`{{ $json.items }}`) is used as is; plain text is evaluated as JSONata against the payload (`data.items`); an empty `path` uses the whole payload.
2. Recovers an object with numeric keys (`{ "0": {...}, "1": {...} }`) as an array in key order; an empty object becomes `[]`.
3. Fails when the value is not an array.
4. An empty array leaves directly through `done` with `{}`; nothing goes through `out`.
5. Otherwise returns the array with `meta.split` and `meta.batch_size`. The engine queues every node connected to `out` once per item (`batch_size` 1) or per slice of `batch_size` items, each with that item or slice as payload.
6. Then queues the nodes connected to `done` with `{ total_items }`, the number of items.

Ports at runtime:

- `out`: Once per item (or batch array when `batch_size` > 1). The payload is the item itself. Data: `{"order_id":"ord_1","total":10}`
- `done`: After all items were queued. With an empty array the payload is `{}`. Data: `{"total_items":3}`
- `error`: The value at `path` is not an array, or JSONata failed. Data: `{"ok":false,"errors":["Target at path 'data.items' is not an array. Got: object. Keys found: [id, name]"],"port":"error"}`

Errors:

- `Target at path '<path|root>' is not an array. Got: <type>. Keys found: [<keys>]` → `error`: `path` points to an object, string or nothing. Check the path against the real payload.
- `<JSONata message>` → `error`: Invalid JSONata in `path`; the message is in `data.error`.

Config behaviour in the code:

- `batch_size`: With a value above 1 each `out` payload is an array slice, but `done` still reports the number of items, so a `flow.join` downstream never fires.

Notes and limits:

- Every node execution counts towards the engine limit of 100 steps per run; past it the run fails with `Max step ceiling reached (100)`. Items are processed one after another in queue order, not in parallel.
- `done` is queued right after the items reach their first node, so nodes on `done` can run before the item branches finish. Only `flow.join` waits for every item.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-each-order",
  "label": "Each order",
  "operator_slug": "flow.split",
  "operator_version": "1.0.0",
  "config": {
    "path": "{{ $json.orders }}",
    "batch_size": 1
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.split.md

## Switch (Route) (`flow.switch` 1.0.0)

Status: available

Routes the execution flow to one of multiple ports based on a matching condition.

Ports: `default` (default), `error`

Config:

- `cases` (array, required): Define the conditions and their corresponding output ports.
- `first_match` (boolean): If enabled, only the first matching port is activated. If disabled, all matching ports are activated (multicast).

In expressions (later nodes read its output; use your node's label instead of "Switch (Route)"):

- `$("Switch (Route)").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Switch (Route)").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Switch (Route)").item.json.amount` (number): returned by the worker, not suggested by the editor.
- `$("Switch (Route)").item.json.status` (string): returned by the worker, not suggested by the editor.

How it works: Evaluates routing cases in order and sends the unchanged payload through the port named by the first matching case, or through `default`.

1. Resolves the config: `{{ }}` in each case `expr` are evaluated by the Expression Engine.
2. If `cases` is not an array, the payload goes to `default`.
3. Skips a case whose `port` is empty or whose resolved `expr` is falsy (`false`, `0`, `""`, `undefined`).
4. A boolean `expr` is used as is; any other value is evaluated as JSONata against the payload (`amount > 1000`).
5. Collects the port of each truthy case and stops at the first one when `first_match` is true (default).
6. Sends the payload through the first matched port with `meta.matched` listing the matches, or through `default` when none matched.

Ports at runtime:

- `default`: No case matched, or `cases` is not an array. A matching case sends the same payload through the port named in that case instead. Data: `{"order_id":"ord_125","amount":40,"status":"active"}`
- `error`: A case could not be compiled or evaluated as JSONata. Data: `{"ok":false,"errors":["Switch evaluation error: <JSONata message>"],"port":"error"}`

Errors:

- `Switch evaluation error: <JSONata message>` → `error`: A case `expr` is invalid JSONata. Cases after an earlier match are not evaluated when `first_match` is true.
- `Switch evaluation error: path.charAt is not a function` → `error`: A case `{{ }}` returned a non-zero number, an object or an array. Return a boolean.

Config behaviour in the code:

- `cases`: Each case is `{ expr, port }`. The case port is a free name (`^[a-z0-9_-]+$`) that must match the `from.port` of an edge; a matched port without an edge ends the branch. The definition example `$json.amount > 1000` without `{{ }}` never matches, because `$json` is not bound in JSONata: write `amount > 1000` or `{{ $json.amount > 1000 }}`.
- `first_match`: With false, every case is evaluated and listed in `meta.matched`, but only the first matched port fires: there is no multicast.

Notes and limits:

- An edge whose `from.port` is `*` receives the payload whatever port fires.
- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-route-order",
  "label": "Route order",
  "operator_slug": "flow.switch",
  "operator_version": "1.0.0",
  "config": {
    "cases": [
      {
        "expr": "{{ $json.amount > 1000 }}",
        "port": "high_value"
      },
      {
        "expr": "status = \"on_hold\"",
        "port": "on_hold"
      }
    ],
    "first_match": true
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.switch.md

## Try / Catch (`flow.try` 1.0.0)

Status: available

Defines a scope for error handling.

Ports: `do` (default)

In expressions (later nodes read its output; use your node's label instead of "Try / Catch"):

- `$("Try / Catch").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Try / Catch").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Try / Catch").item.json.amount` (number): returned by the worker, not suggested by the editor.
- `$("Try / Catch").item.json.status` (string): returned by the worker, not suggested by the editor.

How it works: Opens an error scope: passes the payload unchanged through `do`, and the engine sends exceptions thrown by any node after it to the node connected to its `catch` edge.

1. Returns the resolved payload through `do` with `meta.scope` `try_start`.
2. The engine registers a scope whose catch node is the first node connected from this node with `from.port` `catch` (or none).
3. When a later node throws, the engine walks the graph backwards from it; if this try node is an ancestor and has a catch node, the engine queues the catch node instead of failing the run.
4. The catch node receives `{ error, source_node, source_operator }`; the failing node output is stored as `{ error, stack }`.

Ports at runtime:

- `do`: Always: the start of the protected branch. Data: `{"order_id":"ord_123","amount":1250,"status":"active"}`
- `error`: Only if resolving the config throws, which in practice does not happen. Data: `{"error":"<message>"}`

Notes and limits:

- Only thrown exceptions are caught. Most nodes report failures as an envelope on their own `error` port (for example `data.transform` or `flow.if`); those follow that port and never reach the catch node. Thrown failures include an operator that cannot be resolved, invalid `credential_bindings`, and workers that rethrow (such as `sommatic.app.execute`).
- `catch` is not a declared port of this node: the engine looks for an edge with `from.port` `catch`. Without it the scope is registered but exceptions still fail the run.
- The scope lasts until the run ends and covers every node that has the try node as an ancestor, including the catch branch: an exception inside the catch node is routed to it again until the 100-step limit fails the run.

Example node:

```json
{
  "node_id": "node-try-sync",
  "label": "Try sync",
  "operator_slug": "flow.try",
  "operator_version": "1.0.0",
  "config": {}
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.try.md

## Wait / Delay (`flow.wait` 1.0.0)

Status: partial. `duration` mode really pauses the run, capped at 10 seconds; `timestamp` mode does not wait and continues immediately through `out`.

Pauses the execution flow for a specified duration or until a specific timestamp.

Ports: `out` (default), `error`

Config:

- `type` (string) one of `duration`, `timestamp`
- `duration_seconds` (integer): Number of seconds to wait (used when Type is "duration").
- `timestamp_expr` (string, expression): ISO-8601 Timestamp or expression evaluating to one (used when Type is "timestamp").

In expressions (later nodes read its output; use your node's label instead of "Wait / Delay"):

- `$("Wait / Delay").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Wait / Delay").item.json.ticket_id` (string): returned by the worker, not suggested by the editor.
- `$("Wait / Delay").item.json.due_at` (string): returned by the worker, not suggested by the editor.

How it works: Experimental. In `duration` mode it really sleeps, capped at 10 seconds, then continues; in `timestamp` mode it only computes the resume time and continues at once. The workflow is never suspended.

1. Resolves the config; `type` defaults to `duration`. When `duration_seconds` is absent the code uses 0, not the schema default 60.
2. `duration`: sets `resume_at` to now plus `duration_seconds` and sleeps `min(duration, 10 s)` inside the worker.
3. `timestamp`: if the original `timestamp_expr` contains `{{`, uses the resolved value; otherwise evaluates it as JSONata against the payload (`due_at`). Parses it with `new Date()` and computes `delay_ms`. It does not sleep.
4. Returns the payload unchanged through `out` with `meta` `{ action: "suspend", resume_at, delay_ms }`. The engine ignores `meta.action` and runs the next node right away.

Ports at runtime:

- `out`: After the capped sleep (`duration`) or at once (`timestamp`). Data: `{"ticket_id":"tk_9","due_at":"2026-12-01T09:00:00Z"}`
- `error`: Only when the worker throws unexpectedly; an invalid timestamp leaves through `out` (see errors). Data: `{"error":"<message>"}`

Errors:

- `Wait timestamp error: <message>` → `out`: `timestamp_expr` is not a valid date, or is a raw ISO string without `{{ }}` or quotes (JSONata cannot parse `2026-12-01T09:00:00Z`). The envelope has no port, so the engine routes it to `out` and the next node receives `{ ok: false, errors: [...] }` as its payload.

Config behaviour in the code:

- `timestamp_expr`: Use `{{ $json.due_at }}`, a JSONata path such as `due_at`, or a quoted literal `"2026-12-01T09:00:00Z"`. Without `timestamp_expr`, `timestamp` mode returns `resume_at: null` and `delay_ms: 0`.

Notes and limits:

- There is no durable timer: a wait longer than 10 seconds is cut to 10 seconds, and the node holds the run while it sleeps.
- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.

Example node:

```json
{
  "node_id": "node-wait-due",
  "label": "Wait until due",
  "operator_slug": "flow.wait",
  "operator_version": "1.0.0",
  "config": {
    "type": "timestamp",
    "timestamp_expr": "{{ $json.due_at }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.wait.md

## Time Window (`flow.window` 1.0.0)

Status: available

Aggregates events into time-based or count-based windows.

Ports: `out` (default), `error`

Config:

- `type` (string) one of `tumbling`, `sliding`
- `interval_seconds` (integer)
- `max_items` (integer): Force close window if buffer size reaches this limit.

In expressions (later nodes read its output; use your node's label instead of "Time Window"):

- `$("Time Window").item.json.window_items` (array)
- `$("Time Window").item.json.window_meta` (object)
- `$("Time Window").item.json.window_meta.start_time` (string)
- `$("Time Window").item.json.window_meta.end_time` (string)
- `$("Time Window").item.json.window_meta.count` (number): returned by the worker, not suggested by the editor.

How it works: Buffers the items that reach it during one run and emits them as one batch through `out` when the buffer reaches `max_items` or `interval_seconds` have passed since the first item.

1. The worker wraps the payload as `{ window_items: [payload], window_meta: { start_time, end_time } }` (ISO strings) and sets `meta.window` `{ type, interval, batch_size }` from `type` (default `tumbling`), `interval_seconds` (60) and `max_items` (100).
2. The engine intercepts it and appends that wrapper to an in-memory buffer for this node.
3. When the buffer holds `max_items` entries, or `interval_seconds` have passed since the first entry (checked only when an item arrives), the engine sends `{ window_items, window_meta: { start_time, end_time, count } }` through `out` (times in epoch milliseconds) and empties the buffer.
4. Otherwise nothing continues from the window for that item.

Ports at runtime:

- `out`: The window closed by count or time. Each entry of `window_items` is the worker wrapper, so the original payload is at `window_items[i].window_items[0]`. Data: `{"window_items":[{"window_items":[{"id":1}],"window_meta":{"start_time":"2026-11-26T15:00:00.000Z","end_time":"2026-11-26T15:00:00.000Z"}},{"window_items":[{"id":2}],"window_meta":{"start_time":"2026-11-26T15:00:00.150Z","end_time":"2026-11-26T15:00:00.150Z"}}],"window_meta":{"start_time":1795705200000,"end_time":1795705200150,"count":2}}`
- `error`: Only when the worker throws unexpectedly. Data: `{"error":"<message>"}`

Config behaviour in the code:

- `type`: Ignored: `sliding` behaves like `tumbling`.
- `interval_seconds`: A value of 0 closes the window on every item.

Notes and limits:

- The buffer lives in memory during one run only. Entries left when the run ends are discarded and never emitted.
- The example envelope is what the worker returns for one item; the engine intercepts it, and only the batch shown on `out` reaches the next node.
- Without a `flow.split` upstream the node sees one item per run, so with the defaults nothing is ever emitted; set `max_items` to the expected number of items, or `interval_seconds` to 0.

Example node:

```json
{
  "node_id": "node-batch-events",
  "label": "Batch events",
  "operator_slug": "flow.window",
  "operator_version": "1.0.0",
  "config": {
    "type": "tumbling",
    "interval_seconds": 60,
    "max_items": 2
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/flow.window.md
