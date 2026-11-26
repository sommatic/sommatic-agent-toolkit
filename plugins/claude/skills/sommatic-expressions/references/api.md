# Expression API reference

Every variable and helper of `{{ }}` expressions. Each example was run against the deployed engine (commit 31e874b) over the example context at the end; the arrow shows what it returned.

## Input Data

### `$json` — `$json` → `object`

Source: Sommatic AI expression engine

The output of the node that routed to the current one. For the first node after a trigger, it is what the trigger delivered: a webhook trigger delivers the request as `{ body, headers, query, method }`. When several branches join into one node, `$json` is the output of the branch that arrived last; the [`flow.join`](https://docs.sommatic.ai/en/nodes/flow.join/) node is the way to combine branches.

`$json` changes from node to node. To read something from a node further back, use [`$('Node label')`](https://docs.sommatic.ai/en/expressions/reference/node-reference/#node-accessor).

- `{{ $json.body.email }}` → `"ana.perez@example.com"` (string)
- `{{ $json.body.items.length }}` → `3` (number)
- `{{ $json.headers['content-type'] }}` → `"application/json"` (string)
- `{{ $json.body.customer?.phone }}` → `undefined` (undefined)

- error `Cannot read properties of undefined (reading '<field>')`: A step of the path does not exist, for example `$json.body.customer.phone.number` when `phone` is missing. Use optional chaining (`?.`) or `$ifEmpty`.
- JSONata: `$$json.body.email`. Or the field names directly: JSONata reads the input as its context (body.email).

### `$binary` — `$binary` → `object` (RESERVED)

Reserved: The engine does not fill it yet: today it is always `{}`. Do not base logic on it.

Source: Sommatic AI expression engine

Meant for the files attached to the current item, one key per file with `{ data, mimeType, fileName }`. The engine does not fill it yet: it is always an empty object. Nodes that handle files today return them inside their output, so read files from `$json` (for example the attachments of an email trigger) or from the node that produced them with `$('…')`.

- `{{ $binary }}` → `{}` (object)
- `{{ Object.keys($binary).length }}` → `0` (number)

- JSONata: `$$binary`

### `$itemIndex` — `$itemIndex` → `number` (RESERVED)

Reserved: Each node execution handles one item: today it is always `0`.

Source: Sommatic AI expression engine

Meant to be the zero-based position of the item being processed when a node handles a batch. A node handles one item per execution, so it is always `0`. To work with the position of an element inside a list, use the index that `map`, `forEach` or `findIndex` give you, or iterate with `flow.split`.

- `{{ $itemIndex }}` → `0` (number)
- `{{ $json.body.items.map((item, index) => index + ': ' + item.sku) }}` → `["0: A-100","1: B-200","2: C-300"]` (list)

- JSONata: `$$itemIndex`

### `$runIndex` — `$runIndex` → `number` (RESERVED)

Reserved: The attempt number is not passed to expressions: today it is always `0`, also on retries.

Source: Sommatic AI expression engine

Meant to count the attempts of the current node (0 on the first, 1 on the first retry…). The engine does not pass the attempt number to expressions: it is `0` on every attempt, retries included. Retry behaviour is configured per node with its `execution` settings (`retryOnFail`, `maxTries`).

- `{{ $runIndex }}` → `0` (number)

- JSONata: `$$runIndex`

## Input Access

### `$input.item` — `$input.item` → `{ json, binary }`

Source: Sommatic AI expression engine

The input of the current node in item form: `json` is the same object as `$json` and `binary` is `$binary` (always `{}`). Useful when an expression is written in the item style of other tools.

- `{{ $input.item.json.body.order_id }}` → `"ord_1042"` (string)
- `{{ Object.keys($input.item) }}` → `["json","binary"]` (list)

- note: Inside a `code.js` node, `$input` is a different thing: the input object itself, without the `{ json }` wrapper. See [code nodes](https://docs.sommatic.ai/en/expressions/code-nodes/).
- JSONata: `$$input.item.json.body.order_id`

### `$input.all()` — `$input.all()` → `list`

Source: Sommatic AI expression engine

Returns the input items as a list of `{ json, binary }`. A node handles one item per execution, so the list always has exactly one element: `$input.all()[0].json` is `$json`. To work with the elements of a list in the data, use the list itself (`$json.body.items`).

- `{{ $input.all().length }}` → `1` (number)
- `{{ $input.all()[0].json.body.email }}` → `"ana.perez@example.com"` (string)

- JSONata: not available. Functions cannot be called from JSONata; read `$$input.item.json` instead.

### `$input.first()` — `$input.first()` → `{ json, binary }`

Source: Sommatic AI expression engine

Returns the first input item, `{ json, binary }`: the current item, since there is only one. Equivalent to `$input.all()[0]` and to `$input.item`.

- `{{ $input.first().json.body.customer.name }}` → `"Ana Pérez"` (string)

- JSONata: not available. Functions cannot be called from JSONata; read `$$input.item.json` instead.

### `$input.last()` — `$input.last()` → `{ json, binary }`

Source: Sommatic AI expression engine

Returns the last input item, `{ json, binary }`: the current item, since there is only one.

- `{{ $input.last().json.body.order_id }}` → `"ord_1042"` (string)

- JSONata: not available. Functions cannot be called from JSONata; read `$$input.item.json` instead.

### `$input.params` — `$input.params` → `object` (RESERVED)

Reserved: Not filled by the engine: today it is always `{}`.

Source: Sommatic AI expression engine

Meant to expose the configuration parameters of the node that produced the input. The engine does not pass them: it is always an empty object. To reuse a value from an earlier node's configuration, have that node return it in its output, or repeat it.

- `{{ $input.params }}` → `{}` (object)

- JSONata: `$$input.params`

### `$input.context` — `$input.context` → `object` (RESERVED)

Reserved: Not filled by the engine: today it is always `{}`.

Source: Sommatic AI expression engine

Meant to carry context data from the node that produced the input. The engine does not fill it: it is always an empty object. Data that must travel between nodes goes in their output, read with `$json` or `$('…')`.

- `{{ $input.context }}` → `{}` (object)

- JSONata: `$$input.context`

## Node Reference

### `$('Node label')` — `$(label)` → `NodeAccessor`

Source: Sommatic AI expression engine

`$` is a function. It takes the label of a node (the name shown on the canvas) and returns an accessor to the output that node produced in this execution. A node without a label is found by its `node_id`. Only nodes that already ran have an output; for any other name, the accessor still exists and returns an empty item, so a read gives `undefined` instead of an error.

The lookup is by text: renaming a node breaks every expression that reads it, and when two nodes share a label the one placed later in the workflow wins. Give nodes short, stable, unique labels.

- param `label` (string): The node's label, exactly as written (case and spaces count). Its `node_id` when it has no label.
- returns `NodeAccessor`: An object with the members below.
- `$('X').item` ({ json }): The node's output as an item: `item.json` is what the node returned. `{ json: {} }` when the node did not run.
- `$('X').first()` ({ json }): Same as `.item`.
- `$('X').last()` ({ json }): Same as `.item` (a node produces one item).
- `$('X').all()` (list): A list with the node's item, or an empty list when the node did not run.
- `$('X').params` (object) (reserved): Reserved: the configuration of that node is not exposed; always `{}`.
- `$('X').context` (object) (reserved): Reserved: always `{}`.
- `$('X').isExecuted` (boolean): `true` when the node already ran in this execution.

- `{{ $('Normalize input').item.json.correlation_id }}` → `"c-7f3a"` (string)
- `{{ $('Webhook Receiver').item.json.body.email }}` → `"ana.perez@example.com"` (string)
- `{{ $('Classify').item.json.confidence >= 0.8 }}` → `true` (boolean)
- `{{ $('Approval').isExecuted }}` → `false` (boolean)
- `{{ $('Approval').item.json.decision }}` → `undefined` (undefined)
- `{{ $('Classify').all().length }}` → `1` (number)

- note: The node's output is exactly what it returned through its port (`data` of the envelope), not the envelope itself: `$('X').item.json.ok` does not exist.
- note: A node on a branch that did not run is not an error. Check `.isExecuted` when the difference matters, for example after a `flow.if`.
- JSONata: not available. Not available: $ and $$ mean the context in JSONata. Read the node in a JavaScript expression instead.

### `$prevNode` — `$prevNode` → `object` (RESERVED)

Reserved: The engine does not pass the previous node: today it is always `{ name: 'Start', runIndex: 0, outputIndex: 0 }`.

Source: Sommatic AI expression engine

Meant to describe the node that routed to the current one. The engine does not pass it, so it always holds the same fixed values. To know which node produced the input, read its output with `$('label')` and check `.isExecuted`.

- `$prevNode.name` (string) (reserved): Meant to be the previous node's name. Today always `'Start'`.
- `$prevNode.runIndex` (number) (reserved): Meant to be the attempt of the previous node. Today always `0`.
- `$prevNode.outputIndex` (number) (reserved): Meant to be the output port it used. Today always `0`.

- `{{ $prevNode }}` → `{"name":"Start","runIndex":0,"outputIndex":0}` (object)

- JSONata: `$$prevNode.name`

### `Chain entry point` — `$('Chain Entry Point').item.json` → `{ …data, chain_context }`

Source: Sommatic AI expression engine

A workflow called by another one through [`workflow.chain`](https://docs.sommatic.ai/en/nodes/workflow.chain/) starts at a [`workflow.trigger`](https://docs.sommatic.ai/en/nodes/workflow.trigger/) node (named here `Chain Entry Point`; use your node's label). Its output is the `data` the caller sent, spread at the top level, plus `chain_context`, which identifies the caller. The node right after the trigger reads it as `$json`; any later node reads it with `$('Chain Entry Point')`.

Inside a chained workflow, `$execution.id` is the id of the **root** run of the chain, so messages and tasks show the same reference across every workflow; `$execution.run_flow_instance_result_id` is the id of this hop.

- `$('Chain Entry Point').item.json.<field>` (any): Each field of the `data` object the caller sent, at the top level.
- `…chain_context.caller_flow_definition_id` (string | null): Definition id of the calling workflow. `accepted_caller_ids` of the trigger is checked against it.
- `…chain_context.caller_flow_instance_id` (string | null): Flow instance id of the calling run.
- `…chain_context.caller_flow_slug` (string | null): Slug of the calling workflow.
- `…chain_context.caller_node_id` (string | null): `node_id` of the `workflow.chain` node that made the call.
- `…chain_context.correlation_id` (string): Id of this call (`chain-` + 20 characters), new on every call.
- `…chain_context.root_flow_instance_result_id` (string | null): Result id of the root run of the chain, the same in every hop (it is also `$execution.id`).

- `{{ $json.order_id }}` → `"ord_1042"` (string) (chained-workflow context)
- `{{ $('Chain Entry Point').item.json.chain_context.caller_flow_slug }}` → `"order-intake"` (string) (chained-workflow context)
- `{{ $('Chain Entry Point').item.json.data }}` → `undefined` (undefined) (chained-workflow context)
- `{{ $('Chain Entry Point').item.json.chain_context.correlation_id }}` → `"chain-7Hq2Lw9sKd3pXa1mZr4t"` (string) (chained-workflow context)
- `{{ $execution.id }}` → `"fir-root-xxxx"` (string) (chained-workflow context)
- `{{ $execution.run_flow_instance_result_id }}` → `"fir-hop-xxxx"` (string) (chained-workflow context)

- note: The label `Chain Entry Point` is an example: `$('…')` takes the label you gave the `workflow.trigger` node.
- note: `chain_context` keeps travelling only if you pass it on: a `workflow.chain` node builds a new one for the next hop and carries the root id forward on its own.
- JSONata: `$$json.chain_context.caller_flow_slug`

## Execution Context

### `$execution` — `$execution` → `object`

Source: Sommatic AI expression engine

The identity of the run. Write `$execution.id` in messages, tasks and logs so anyone can trace a case back to its run. When the run was started by [`workflow.chain`](https://docs.sommatic.ai/en/nodes/workflow.chain/), `id` is the id of the root run, so every workflow of the chain shares it; `run_flow_instance_result_id` keeps the id of this specific run.

- `$execution.id` (string): The principal id of the run: the result id of the root run of the chain, or of this run when there is no chain.
- `$execution.flow_instance_result_id` (string | null): The principal result id (the same value as `id`).
- `$execution.root_flow_instance_result_id` (string | null): The result id of the root run of a chain.
- `$execution.run_flow_instance_result_id` (string | null): The result id of this run, also inside a chain.
- `$execution.flow_instance_id` (string | null): The id of the flow instance.
- `$execution.flow_definition_id` (string | null): The id of the workflow definition.
- `$execution.flow_version_id` (string | null): The id of the published version that runs.
- `$execution.flow_slug` (string | null): The workflow slug.
- `$execution.mode` (string) (reserved): Reserved: meant to tell a test run from a production one; today always `'manual'`.
- `$execution.resumeUrl` (undefined) (reserved): Reserved: meant for resuming a paused run; today always `undefined`.
- `$execution.customData` (object) (reserved): Reserved: always `{}`.

- `Case received. Reference: {{ $execution.id }}` → `"Case received. Reference: fir-xxxx"` (string)
- `{{ ({ run: $execution.id, workflow: $execution.flow_slug, version: $execution.flow_version_id }) }}` → `{"run":"fir-xxxx","workflow":"order-intake","version":"fv-xxxx"}` (object)
- `{{ $execution.mode }}` → `"manual"` (string)

- note: A field the run does not have is `null`. The ids are opaque text: compare them, never parse them.
- note: A node's own `execution` configuration field (its retry settings) has nothing to do with `$execution`.
- JSONata: `$$execution.id`

### `$workflow` — `$workflow` → `object`

Source: Sommatic AI expression engine

The workflow being executed. Use `slug` and `version`; `id`, `name` and `active` are reserved and hold fixed values today (for the id of the definition, read `$execution.flow_definition_id`).

- `$workflow.slug` (string | null): The workflow slug.
- `$workflow.version` (string | null): Identifies the version that runs (today, the id of the published version). Treat it as an opaque value, not as a number.
- `$workflow.id` (string) (reserved): Reserved: today always `'unknown'`. Use `$execution.flow_definition_id`.
- `$workflow.name` (string) (reserved): Reserved: today always `'Untitled'`.
- `$workflow.active` (boolean) (reserved): Reserved: today always `false`.

- `{{ $workflow.slug + '@' + $workflow.version }}` → `"order-intake@fv-xxxx"` (string)
- `{{ $workflow }}` → `{"id":"unknown","name":"Untitled","active":false,"slug":"order-intake","version":"fv-xxxx"}` (object)

- JSONata: `$$workflow.slug`

### `$node` — `$node` → `object`

Source: Sommatic AI expression engine

Metadata of the node being executed. It is not a way to read other nodes: for that, use [`$('Node label')`](#node-accessor).

- `$node.id` (string): The node's `node_id`.
- `$node.label` (string | null): The node's label, as shown on the canvas.
- `$node.name` (string | null): The same value as `label`.

- `Created by {{ $node.label }} in {{ $workflow.slug }}` → `"Created by Notify customer in order-intake"` (string)
- `{{ $node.id }}` → `"node-notify"` (string)

- JSONata: `$$node.label`

### `$env` — `$env` → `object` (RESERVED)

Reserved: The engine does not fill it yet: today it is always `{}`.

Source: Sommatic AI expression engine

Meant for variables declared for the environment a workflow runs in. The engine does not fill it yet: it is always an empty object, and it never exposes the service's own environment. Pass environment-specific values through the trigger input or through a [Git Sync environment](https://docs.sommatic.ai/en/git-sync/environments-and-tokens/), and secrets through a credential bound to the node.

- `{{ $env }}` → `{}` (object)
- `{{ $ifEmpty($env.API_BASE_URL, 'https://api.example.com') }}` → `"https://api.example.com"` (string)

- JSONata: `$$env`

### `$vars` — `$vars` → `object` (RESERVED)

Reserved: Not filled: today it is always `{}`.

Source: Sommatic AI expression engine

Reserved for workflow variables. It is always an empty object. Never put secrets in variables: bind a credential to the node instead.

- `{{ $vars }}` → `{}` (object)

- JSONata: `$$vars`

### `$nodeVersion` — `$nodeVersion` → `number` (RESERVED)

Reserved: Today always `1`.

Source: Sommatic AI expression engine

Meant to be the version of the operator that runs the current node. It is always `1`, whatever the node's `operator_version`. The operator version is part of the node definition in the workflow file.

- `{{ $nodeVersion }}` → `1` (number)

- JSONata: `$$nodeVersion`

## Date & Time

### `$now` — `$now` → `DateTime`

Source: Luxon · DateTime

A [Luxon](https://docs.sommatic.ai/en/expressions/luxon/) `DateTime` taken when the node starts resolving its configuration: every expression of one node sees the same moment. It is in the server's time zone, so set the zone you need before formatting or comparing calendar days.

In a pure field, `$now` keeps its type and the node receives a `DateTime`; in a mixed field it is inserted as quoted JSON text. Format it yourself (`toISO()`, `toFormat(…)`) whenever the result goes into text.

- `$now.toISO()` (string): ISO 8601 date and time with the zone offset.
- `$now.toISODate()` (string): The date only: `yyyy-MM-dd`.
- `$now.toFormat(format)` (string): Text with Luxon tokens: `yyyy` year, `LL` month, `dd` day, `HH` hour, `mm` minutes, `ss` seconds.
- `$now.toMillis()` (number): Milliseconds since 1970-01-01 UTC.
- `$now.toSeconds()` (number): Seconds since 1970-01-01 UTC, with decimals.
- `$now.setZone(zone)` (DateTime): The same moment seen in another IANA zone, such as `America/Bogota` or `UTC`.
- `$now.plus({ days, hours, minutes… })` (DateTime): A later moment.
- `$now.minus({ days, hours, minutes… })` (DateTime): An earlier moment.
- `$now.startOf(unit)` (DateTime): The start of the `year`, `month`, `week`, `day`, `hour` or `minute`.
- `$now.endOf(unit)` (DateTime): The last millisecond of that unit.
- `$now.diff(other, unit)` (Duration): The time between two dates; read it with `.as('days')` or `.toObject()`.
- `$now.weekday` (number): Day of the week, 1 (Monday) to 7 (Sunday). Also `year`, `month`, `day`, `hour`, `minute`.
- `$now.constructor` (DateTime class): The `DateTime` class itself, to parse dates: `$now.constructor.fromISO(text)`, `.fromFormat(text, format)`, `.fromMillis(ms)`.

- `{{ $now.toISO() }}` → `"2026-11-26T14:30:00.000Z"` (string)
- `{{ $now.setZone('America/Bogota').toFormat('yyyy-LL-dd HH:mm') }}` → `"2026-11-26 09:30"` (string)
- `{{ $now.plus({ days: 3 }).toISODate() }}` → `"2026-11-29"` (string)
- `{{ $now.toMillis() }}` → `1795703400000` (number)
- `{{ $now.diff($now.constructor.fromISO($json.body.created_at), 'hours').as('hours') }}` → `29.25` (number)
- `{{ $now.setZone('America/Bogota').weekday >= 6 }}` → `false` (boolean)
- `Sent at {{ $now }}` → `"Sent at \"2026-11-26T14:30:00.000Z\""` (string)

- note: The full list of DateTime methods, getters and static constructors is in the [Luxon reference](https://docs.sommatic.ai/en/expressions/luxon/).
- note: `DateTime` is not a global name: reach the class through `$now.constructor`.
- JSONata: not available. Not usable: $$now arrives as an object whose methods JSONata cannot call. Use the JSONata functions $now() and $fromMillis().

### `$today` — `$today` → `DateTime`

Source: Luxon · DateTime

Midnight of the current day in the server's time zone: `$now.startOf('day')`. To get the start of the day in another zone, use `$now.setZone(zone).startOf('day')`; converting `$today` would give midnight of the server's day, seen from that zone.

- `{{ $today.toISODate() }}` → `"2026-11-26"` (string)
- `{{ $today.plus({ days: 30 }).toISODate() }}` → `"2026-12-26"` (string)
- `{{ $now.setZone('America/Bogota').startOf('day').toISO() }}` → `"2026-11-26T00:00:00.000-05:00"` (string)

- JSONata: not available. Not usable from JSONata, for the same reason as $now.

## Generators

### `$uuid` — `$uuid` → `string`

Source: uuid · v4

A random UUID version 4, 36 characters in the `8-4-4-4-12` hexadecimal layout. It is a property, not a function: write `$uuid`, not `$uuid()`. Every read produces a new value, even twice in the same expression.

- `{{ $uuid }}` → `"d5d1221a-b9bc-4f05-ac90-de73b5841ca9"` (string) (random)
- `{{ 'msg-' + $uuid }}` → `"msg-c2e2e36c-61ac-46c7-8d1c-952afe5e313e"` (string) (random)

- error `$uuid is not a function`: It was called as `$uuid()`. Remove the parentheses.
- note: When several nodes need the same id, generate it once (for example in a `data.transform`) and read it from that node with `$('…')`.
- JSONata: `$$uuid`

### `$randomId` — `$randomId({ length, prefix })` → `string`

Source: Link Loom SDK · utilities.generator.id

Returns `prefix` followed by `length` random hexadecimal characters (`0-9`, `a-f`). Use it for human-friendly references; for a standard identifier use `$uuid`.

- param `options` (object): Always pass an object, even an empty one: `$randomId()` without it fails.
- param `options.length` (number, optional, default 15): How many random characters (up to 512).
- param `options.prefix` (string, optional, default 'id-'): Text placed before them.
- returns `string`: `prefix` + `length` hexadecimal characters.

- `{{ $randomId({ length: 8, prefix: 'ord-' }) }}` → `"ord-70fb73b5"` (string) (random)
- `{{ $randomId({}) }}` → `"id-fe83456fd23b165"` (string) (random)
- `{{ $randomId() }}` → throws `Cannot destructure property 'length' of 'undefined' as it is undefined.`

- error `Cannot destructure property 'length' of 'undefined' as it is undefined.`: It was called without the options object. Pass `{}` at least.
- JSONata: `$$randomId({ "length": 8, "prefix": "ord-" })`

## Encoders

### `$base64Encode` — `$base64Encode(value)` → `string`

Source: Link Loom SDK · utilities.encoder.base64.encode

Encodes `value` with the URL-safe Base64 alphabet (`-` and `_` instead of `+` and `/`) and without `=` padding. A string is encoded as UTF-8; any other value is serialized as JSON first. Empty values (`''`, `null`, `undefined`, `0`, `false`) give an empty string.

- param `value` (string | object): The text or value to encode.
- returns `string`: URL-safe Base64 text without padding.

- `{{ $base64Encode('Sommatic') }}` → `"U29tbWF0aWM"` (string)
- `{{ $base64Encode({ order: $json.body.order_id }) }}` → `"eyJvcmRlciI6Im9yZF8xMDQyIn0"` (string)
- `{{ $base64Encode('') }}` → `""` (string)

- note: Some services require standard Base64 with padding (for example a `Basic` authorization header). Convert the result: `{{ (function(){ var b = $base64Encode(text).replace(/-/g, '+').replace(/_/g, '/'); return b + '==='.slice((b.length + 3) % 4); })() }}`, or bind a credential to the node instead of building the header.
- JSONata: `$$base64Encode(body.order_id)`

### `$base64Decode` — `$base64Decode(text)` → `string`

Source: Link Loom SDK · utilities.encoder.base64.decode

Decodes standard or URL-safe Base64, with or without padding, and returns the result as UTF-8 text. It never fails: characters outside the alphabet are skipped. To get an object back from encoded JSON, parse the text with `JSON.parse`.

- param `text` (string): Base64 text.
- returns `string`: The decoded text; an empty string for an empty value.

- `{{ $base64Decode('U29tbWF0aWM') }}` → `"Sommatic"` (string)
- `{{ JSON.parse($base64Decode('eyJvcmRlciI6Im9yZF8xMDQyIn0')) }}` → `{"order":"ord_1042"}` (object)

- note: Binary content (a PDF, an image) does not survive the conversion to text: decode it in a code node or let the node that handles the file do it.
- JSONata: `$$base64Decode(body.state)`

### `$toQueryString` — `$toQueryString(object)` → `string`

Source: Link Loom SDK · utilities.encoder.object.toQueryString

Builds a query string from an object, percent-encoding keys and values. Nested objects and lists use brackets (`filter[status]`, `ids[0]`), also encoded. The result starts with `?`, ready to append to a URL; anything that is not an object gives an empty string.

- param `object` (object): The parameters, one key per parameter.
- returns `string`: `?key=value&…`, or `''` when the argument is not an object.

- `https://api.example.com/orders{{ $toQueryString({ status: 'open', page: 2 }) }}` → `"https://api.example.com/orders?status=open&page=2"` (string)
- `{{ $toQueryString({ q: $json.body.customer.name, filter: { segment: 'gold' } }) }}` → `"?q=Ana%20P%C3%A9rez&filter%5Bsegment%5D=gold"` (string)
- `{{ $toQueryString({ ids: ['A-100', 'C-300'] }) }}` → `"?ids%5B0%5D=A-100&ids%5B1%5D=C-300"` (string)
- `{{ $toQueryString({ active: false, retries: 0 }) }}` → `"?active=null&retries=null"` (string)

- note: `false`, `0` and `''` become the text `null`. Send them as strings (`'false'`, `'0'`) or write that part of the URL yourself.
- JSONata: `$$toQueryString({ "status": "open" })`

## Validators

### `$isEmpty` — `$isEmpty(value)` → `boolean`

Source: Link Loom SDK · utilities.validator.object.isEmpty

Returns `true` when `value` has no own enumerable keys: `{}`, `[]`, `''`, `null` and `undefined`. It is a check on keys, not on content: it looks at the first level only (`{ a: {} }` is not empty) and returns `true` for numbers and booleans, which have no keys.

- param `value` (any): Usually an object or a list.
- returns `boolean`: `true` when there are no own keys.

- `{{ $isEmpty($json.query) }}` → `true` (boolean)
- `{{ $isEmpty($json.body.items) }}` → `false` (boolean)
- `{{ $isEmpty($('Approval').item.json) }}` → `true` (boolean)
- `{{ $isEmpty(5) }}` → `true` (boolean)

- note: For a missing or empty field, `$ifEmpty` reads better. Never use `$isEmpty` on numbers or booleans.
- JSONata: `$$isEmpty(query)`

## Helpers

### `$ifEmpty` — `$ifEmpty(value, fallback)` → `any`

Source: Sommatic AI expression engine

Returns `fallback` when `value` is `undefined`, `null`, an empty string `''`, an empty list or an object without keys. Any other value is returned as it is: `0`, `false` and a string of spaces are kept.

- param `value` (any): The value to check, usually a read that may be missing.
- param `fallback` (any): What to return when `value` is empty. Any type.
- returns `any`: `value` or `fallback`, with its own type.

- `{{ $ifEmpty($json.body.priority, 'normal') }}` → `"normal"` (string)
- `{{ $ifEmpty($json.body.customer.phone, 'no phone') }}` → `"no phone"` (string)
- `{{ $ifEmpty($('Approval').item.json.decision, 'pending') }}` → `"pending"` (string)
- `{{ $ifEmpty(0, 10) }}` → `0` (number)
- `{{ $ifEmpty([], ['none']) }}` → `["none"]` (list)

- note: To also replace `0` or `false`, use `||`: `{{ $json.body.retries || 3 }}`. To replace only `null` and `undefined`, use `??`.
- JSONata: `$$ifEmpty(body.priority, "normal")`

### `$slugify` — `$slugify(text)` → `string`

Source: lodash · kebabCase

Turns any text into kebab case (lodash `kebabCase`): lowercase words joined by hyphens, accents removed, punctuation dropped. Words are also split where the case changes and between letters and digits, so `helloWorld ABC123` becomes `hello-world-abc-123`.

- param `text` (any): Converted to text first: `null` becomes `'null'`.
- returns `string`: The slug; an empty string for empty text.

- `{{ $slugify('Hola Mundo Ñandú 2026') }}` → `"hola-mundo-nandu-2026"` (string)
- `{{ $slugify($json.body.customer.name) }}` → `"ana-perez"` (string)
- `{{ $slugify('helloWorld ABC123') }}` → `"hello-world-abc-123"` (string)

- note: Guard missing values first: `$slugify($ifEmpty($json.title, 'untitled'))`.
- JSONata: `$$slugify(body.customer.name)`

### `$jmespath` — `$jmespath(data, query)` → `any`

Source: jmespath · search

Runs a [JMESPath](https://docs.sommatic.ai/en/expressions/jmespath/) query over `data` and returns what it selects: a value, a list or an object. A query is often shorter than the JavaScript for deep responses: filters (`[?qty > \`0\`]`), projections (`[*].sku`) and functions (`length`, `sort_by`, `max_by`). Literals go between backticks inside the query.

- param `data` (any): The value to query, usually `$json` or a node's output.
- param `query` (string): A JMESPath expression. Write it between single quotes so the backticks and double quotes inside it need no escaping.
- returns `any`: What the query selects; `null` when nothing matches.

- `{{ $jmespath($json.body, 'items[?qty > `0`].sku') }}` → `["A-100","C-300"]` (list)
- `{{ $jmespath($json.body, 'length(items)') }}` → `3` (number)
- `{{ $jmespath($json.body, 'max_by(items, &price).sku') }}` → `"C-300"` (string)
- `{{ $jmespath($json.body, 'items[*].{ id: sku, units: qty }') }}` → `[{"id":"A-100","units":2},{"id":"B-200","units":0},{"id":"C-300","units":1}]` (list)
- `{{ $jmespath($json.body, 'shipping.address.city') }}` → `null` (null)
- `{{ $jmespath($json.body, 'items[?qty > 0]') }}` → throws `Invalid token (Number): "0"`

- error `Invalid token (<type>): "<value>"`: The query is not valid JMESPath, often a number or a string literal without backticks.
- JSONata: `$$jmespath($$json, "body.items[0].sku")`

### `_` — `_` → `lodash`

Source: lodash

The full [lodash](https://docs.sommatic.ai/en/expressions/lodash/) library. It is the shortest way to group, sum, pick, deduplicate and read deep paths with a default.

- `{{ _.sumBy($json.body.items, 'qty') }}` → `3` (number)
- `{{ _.uniq($json.body.tags) }}` → `["new","web"]` (list)
- `{{ _.get($json, 'body.shipping.city', 'unknown') }}` → `"unknown"` (string)
- `{{ _.pick($json.body, ['order_id', 'email']) }}` → `{"order_id":"ord_1042","email":"ana.perez@example.com"}` (object)
- `{{ _.keyBy($json.body.items, 'sku') }}` → `{"A-100":{"sku":"A-100","qty":2,"price":10.5},"B-200":{"sku":"B-200","qty":0,"price":4},"C-300":{"sku":"C-300","qty":1,"price":25}}` (object)

- note: Every function with its parameters, return value and examples is in the [lodash reference](https://docs.sommatic.ai/en/expressions/lodash/).
- JSONata: not available. Not available in JSONata, which has its own function library.

## Does not exist

- `$node["X"].json`: `$node` is only the current node. Read other nodes with `$('X').item.json`.
- `$items()`: `$input.all()` or `$('X').all()`.
- `$parameter`: The node's own configuration is not exposed to its expressions.
- `$config`: Service configuration is never exposed.
- `DateTime`: Not a global name. Use `$now.constructor`.
- `Several items per node`: Each node execution handles one item. Iterate with `flow.split` and `flow.join`, or with `map` inside one expression.

## Example context

Clock 2026-11-26T14:30:00.000Z, zone UTC.

```json
{
  "input": {
    "body": {
      "order_id": "ord_1042",
      "email": "ana.perez@example.com",
      "customer": {
        "name": "Ana Pérez",
        "segment": "gold"
      },
      "priority": "",
      "items": [
        {
          "sku": "A-100",
          "qty": 2,
          "price": 10.5
        },
        {
          "sku": "B-200",
          "qty": 0,
          "price": 4
        },
        {
          "sku": "C-300",
          "qty": 1,
          "price": 25
        }
      ],
      "tags": [
        "new",
        "web",
        "new"
      ],
      "created_at": "2026-11-25T09:15:00Z"
    },
    "headers": {
      "content-type": "application/json"
    },
    "query": {},
    "method": "POST"
  },
  "nodes": {
    "Webhook Receiver": {
      "node_id": "node-webhook",
      "executed": true
    },
    "Normalize input": {
      "node_id": "node-normalize",
      "executed": true,
      "output": {
        "correlation_id": "c-7f3a",
        "channel": "web"
      }
    },
    "Classify": {
      "node_id": "node-classify",
      "executed": true,
      "output": {
        "label": "billing",
        "confidence": 0.92
      }
    }
  },
  "run": {
    "$flow_instance_result_id": "fir-xxxx",
    "$flow_instance_id": "fi-xxxx",
    "$flow_definition_id": "fd-xxxx",
    "$flow_version_id": "fv-xxxx",
    "$flow_slug": "order-intake"
  },
  "node": {
    "node_id": "node-notify",
    "label": "Notify customer"
  }
}
```

Chained-workflow context (examples marked so): a workflow started by workflow.chain, its workflow.trigger labelled Chain Entry Point.

```json
{
  "input": {
    "order_id": "ord_1042",
    "customer_email": "ana.perez@example.com",
    "amount": 46,
    "chain_context": {
      "caller_flow_definition_id": "fd-caller-xxxx",
      "caller_flow_instance_id": "fi-caller-xxxx",
      "caller_flow_slug": "order-intake",
      "caller_node_id": "node-chain-billing",
      "correlation_id": "chain-7Hq2Lw9sKd3pXa1mZr4t",
      "root_flow_instance_result_id": "fir-root-xxxx"
    }
  },
  "nodes": {
    "Chain Entry Point": {
      "node_id": "node-chain-entry",
      "executed": true,
      "output": {
        "order_id": "ord_1042",
        "customer_email": "ana.perez@example.com",
        "amount": 46,
        "chain_context": {
          "caller_flow_definition_id": "fd-caller-xxxx",
          "caller_flow_instance_id": "fi-caller-xxxx",
          "caller_flow_slug": "order-intake",
          "caller_node_id": "node-chain-billing",
          "correlation_id": "chain-7Hq2Lw9sKd3pXa1mZr4t",
          "root_flow_instance_result_id": "fir-root-xxxx"
        }
      }
    }
  },
  "run": {
    "$flow_instance_result_id": "fir-hop-xxxx",
    "$flow_instance_id": "fi-hop-xxxx",
    "$flow_definition_id": "fd-billing-xxxx",
    "$flow_version_id": "fv-billing-xxxx",
    "$flow_slug": "billing-review",
    "$input": {
      "data": {
        "order_id": "ord_1042",
        "customer_email": "ana.perez@example.com",
        "amount": 46
      },
      "chain_context": {
        "caller_flow_definition_id": "fd-caller-xxxx",
        "caller_flow_instance_id": "fi-caller-xxxx",
        "caller_flow_slug": "order-intake",
        "caller_node_id": "node-chain-billing",
        "correlation_id": "chain-7Hq2Lw9sKd3pXa1mZr4t",
        "root_flow_instance_result_id": "fir-root-xxxx"
      }
    }
  },
  "node": {
    "node_id": "node-create-task",
    "label": "Create review task"
  }
}
```

The output API of every node (what $("Label").item.json.<path> reads, as the editor suggests it and as the worker returns it) is in the sommatic-node-reference skill and at https://docs.sommatic.ai/en/expressions/reference/previous-nodes.md
