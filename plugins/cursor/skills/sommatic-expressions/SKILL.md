---
name: sommatic-expressions
description: Use when writing {{ }} expressions in Sommatic AI node configuration (reading earlier nodes, building objects, dates, conditions, ids, query strings), JSONata in data.transform or flow nodes, or Handlebars in data.template. Has the full expression API (every variable and helper with signature, parameters, return value, errors and examples verified against the engine) and the JavaScript built-ins.
---

# Sommatic AI expressions

Expressions are JavaScript inside `{{ }}` in node configuration, evaluated in an isolated context with a 100 ms limit
per expression.

## References in this skill

- `references/api.md`: every variable and helper, grouped as the workflow editor groups them (Input Data, Input
  Access, Node Reference, Execution Context, Date & Time, Generators, Encoders, Validators, Helpers), with signature,
  parameters, return value, members, errors, JSONata form and examples with the value the deployed engine returned.
  Names marked RESERVED exist but hold a fixed value today (`$binary` `{}`, `$itemIndex`/`$runIndex` `0`, `$prevNode`
  `Start`, `$nodeVersion` `1`, `$env`/`$vars` `{}`, `$input.params`, `$execution.mode`, `$workflow.id`…): never base
  logic on them.
- `references/javascript.md`: the JavaScript built-ins available (Math, JSON, String, Number, Array, Object, Date,
  RegExp, Map, Set, Intl, global functions) and what does not exist (`require`, `process`, timers, network).
- Library references (every function): https://docs.sommatic.ai/en/expressions/lodash.md,
  https://docs.sommatic.ai/en/expressions/luxon.md, https://docs.sommatic.ai/en/expressions/jmespath.md,
  https://docs.sommatic.ai/en/expressions/jsonata-functions.md

Never use a name that is not in `references/api.md` or `references/javascript.md`: it throws `… is not defined`.

## Reading earlier nodes

Every node exposes its own API: the fields of its output, read with `$("Label").item.json.<path>`. The editor's
"Previous Nodes" list comes from each node's output contract and is sometimes wrong. Check the node's "In expressions"
list in the sommatic-node-reference skill: it marks paths the worker does not return (they read `undefined`) and fields
the worker returns that the editor does not suggest. Example: `workflow.trigger` (a chained workflow's entry point)
does not return `data`; the caller's fields arrive at the top level, next to `chain_context`.

## Pure or mixed

- **Pure**: the whole value is one `{{ … }}` → returns the real type (object, number, boolean, list, DateTime).
- **Mixed**: text with `{{ … }}` inside → always a string; objects are JSON-stringified; a failing part becomes
  `[ERROR: message]` inside the text and the node does not fail.
- **A pure field that fails keeps its original text** (`{{ … }}` unresolved) and the node receives that text: an
  `io.http` would send it literally; `flow.if` then tries to read it as JSONata and leaves through `error`. Guard reads
  with `?.`, `$ifEmpty` or a `try`/`catch` inside an immediately invoked function.
- Build objects in a pure field with parentheses: `{{ ({ id: $json.id, at: $now.toISO() }) }}` (without them the braces
  are a block and you get the last value).
- A value that starts and ends with an expression (`"{{ a }}.{{ b }}"`) fails: write one pure expression with
  concatenation instead: `{{ a + '.' + b }}`.

## Most used

```text
{{ $('Normalize input').item.json.correlation_id }}
{{ $('Approval').isExecuted }}
{{ $ifEmpty($json.body.priority, 'normal') }}
{{ (function(){ try { var c = $('Classify').item.json || {}; return (c.confidence || 0) >= 0.7; } catch (e) { return false; } })() }}
{{ $now.setZone('America/Bogota').toFormat('yyyy-LL-dd HH:mm') }}
{{ $jmespath($json.body, 'items[?qty > `0`].sku') }}
{{ encodeURIComponent($json.key) }}
Case {{ $execution.id }}
```

## Traps

- `$randomId()` needs an object: `$randomId({})` or `$randomId({ length: 8, prefix: 'ord-' })`.
- `$uuid` is a property: never `$uuid()`.
- `$toQueryString` sends `false`, `0` and `''` as `null`.
- `$isEmpty(5)` is `true` (numbers have no keys); use `$ifEmpty` for missing values.
- `$base64Encode` is URL-safe without padding.
- `$now` is in the server zone; `.setZone(…)` before formatting. In a mixed field a bare `$now` is quoted JSON.
- `DateTime` is not global: `$now.constructor.fromISO(text)`.
- `$('X')` returns `{ json: {} }` when node X did not run in this branch: check `.isExecuted`. Renaming a node breaks
  its readers.
- The config field `execution` (retry settings) is not `$execution`.
- Escape double quotes inside JSON config; prefer single quotes in expressions.

## Other languages

- JSONata (`data.transform`, and flow nodes when the value has no `{{ }}`): fields by name (`age >= 18`); sandbox
  variables and helpers need `$$` (`$$json.a`, `$$ifEmpty(a, 'x')`); `$()`, `_` and the methods of `$$now` are not
  available.
- Handlebars (`data.template`): built-in helpers only; renders against the payload.
- `code.js`: `$json`, `$input` (the payload itself), `console` (captured), `_`; returns `{ result, logs }`.

Docs: https://docs.sommatic.ai/en/expressions.md and https://docs.sommatic.ai/en/expressions/reference.md
