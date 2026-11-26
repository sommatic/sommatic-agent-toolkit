# ai nodes

## Archive Decompression (`ai.archive.decompress` 1.0.0)

Status: available

Unpacks compressed archives into a structured array of files suitable for iteration with `flow.split` and downstream extraction nodes.

Ports: `extracted` (default), `empty`, `error`

Config:

- `max_depth` (number): Maximum depth of nested archive unpacking.

In expressions (later nodes read its output; use your node's label instead of "Archive Decompression"):

- `$("Archive Decompression").item.json.files` (array)
- `$("Archive Decompression").item.json.count` (number)
- `$("Archive Decompression").item.json.empty` (boolean)
- `$("Archive Decompression").item.json.method` (string)
- `$("Archive Decompression").item.json.metadata` (object)
- `$("Archive Decompression").item.json.metadata.max_depth_applied` (number): returned by the worker, not suggested by the editor.
- `$("Archive Decompression").item.json.metadata.total_size_bytes` (number): returned by the worker, not suggested by the editor.
- `$("Archive Decompression").item.json.metadata.skipped_unsafe` (number): returned by the worker, not suggested by the editor.

How it works: Unpacks one ZIP, TAR (gz/bz2) or 7z archive in a Python process and returns every file inside as base64, unpacking nested archives up to `max_depth`.

1. Reads `content_base64`, `file_path` and `name` from the node config, falling back to the upstream payload. Fails on `error` when neither `content_base64` nor `file_path` is present.
2. Chooses the format from the file name only: `name` for base64 input (default `archive`), the base name of `file_path` otherwise. `.zip`, `.tar`, `.tar.gz`, `.tgz`, `.tar.bz2` and `.7z` are recognised; any other name is tried as ZIP and then as TAR.
3. Walks every regular file. Entries whose path is absolute or contains a `..` segment are skipped and counted in `metadata.skipped_unsafe`.
4. An entry whose name ends in an archive extension is unpacked recursively while its depth is below `max_depth` (default 3); its files are named `<parent>/<inner path>`. If the nested archive cannot be opened, it is kept as a plain file.
5. Each file becomes `{ name, content_type, size, content_base64 }`; `content_type` is guessed from the extension only (`application/octet-stream` when unknown).
6. Routes to `empty` when no file was produced and to `extracted` otherwise.

Ports at runtime:

- `extracted`: At least one file was unpacked. Data: `{"files":[{"name":"invoices/2026-10.pdf","content_type":"application/pdf","size":48213,"content_base64":"JVBERi0xLjcK..."},{"name":"scans.zip/page-1.png","content_type":"image/png","size":120044,"content_base64":"iVBORw0KGgo..."}],"count":2,"empty":false,"method":"zipfile","metadata":{"max_depth_applied":3,"total_size_bytes":168257,"skipped_unsafe":0}}`
- `empty`: The archive opened but contained no usable file (only folders, or only unsafe entries). Data: `{"files":[],"count":0,"empty":true,"method":"zipfile","metadata":{"max_depth_applied":3,"total_size_bytes":0,"skipped_unsafe":1}}`
- `error`: No input was given, the archive could not be read (corrupt, encrypted, unsupported) or the script failed. Data: `{"error":"File is not a zip file","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the node config nor the upstream payload carries the file. Map `content_base64` (or `file_path`) from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the script (no trailing period) when only `file_path` was given and that file does not exist on the host.
- `File <entry> is encrypted, password required for extraction` → `error`: A password-protected ZIP entry stops the whole archive; entries are not skipped. Passwords are not supported.
- `py7zr is not installed; cannot handle 7z archives` → `error`: The 7z library is missing on the host. It is normally installed with the script's dependencies.
- `<parser exception message>` → `error`: The Python parser raised an exception (corrupt or unknown archive, e.g. a 7z sent without a `.7z` name). The message is passed through as `data.error`, with the script's stderr in `data.stderr`.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded the node timeout. Raise `execution.timeout_ms` or send a smaller file.
- `Python stdout exceeded MAX_STDOUT_BYTES (52428800 bytes)` → `error`: The result (text or base64 files) is larger than the 50 MB cap. Split the input upstream.
- `Python runtime not available (ENOENT)` → `error`: The host has no Python interpreter. A failed dependency install shows `PythonRunner failed: <message>` instead. Both are host problems, not workflow problems.

Config behaviour in the code:

- `content_base64, file_path, name`: Not declared in the config schema, but read from the node config first and then from the upstream payload. Usually you map them from the previous node with expressions.
- `max_depth`: Top-level entries are depth 0; a nested archive is opened only while its depth is below `max_depth`. With `0`, nested archives are returned as files.
- `execution`: Only `execution.timeout_ms` is read (fallback 300000 ms). `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail` and `alwaysOutputData` are ignored.

Notes and limits:

- Runs a Python script in a child process. The first run on a worker host creates a virtual environment and installs the script's pinned dependencies (it can take minutes and is not counted in the node timeout); later runs reuse it.
- `file_path` must point to a file on the local disk of the orchestrator host that runs the node; it is not a URL and is not fetched from storage.
- The script is killed after `execution.timeout_ms`; when that key is not set the code uses 300000 ms, not the schema default of 300000.
- The script's JSON answer is capped at 50 MB (52428800 bytes, configurable on the host). Because files travel as base64, large inputs or outputs can hit this cap.
- At most 5000 files are returned; extra entries are dropped silently. There is no limit on the unpacked size other than the 50 MB output cap.
- Format and MIME detection use file names only, not magic bytes. Always pass `name` with the right extension for base64 input, especially for 7z.
- Pair it with `flow.split` over `files` to process each file downstream.

Example node:

```json
{
  "node_id": "node-unpack-delivery",
  "label": "Unpack delivery",
  "operator_slug": "ai.archive.decompress",
  "operator_version": "1.0.0",
  "config": {
    "content_base64": "{{ $json.attachment.content_base64 }}",
    "name": "{{ $json.attachment.name }}",
    "max_depth": 2,
    "execution": {
      "timeout_ms": 300000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.archive.decompress.md

## Classify Text (`ai.classify` 1.0.0)

Status: partial. On success the worker returns no port, so the engine follows `out`, which this node does not declare: an edge drawn from its success port never fires. Until it is fixed, do not chain nodes after its success path.

Categorizes input text into one of a predefined set of labels.

Ports: `success` (default), `error`

Config:

- `labels` (array): List of categories to classify against.
- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.

In expressions (later nodes read its output; use your node's label instead of "Classify Text"):

- `$("Classify Text").item.json.label` (string): The best matching category.
- `$("Classify Text").item.json.confidence` (number): Score (0-1).
- `$("Classify Text").item.json.raw` (null): returned by the worker, not suggested by the editor.

How it works: Asks the model to pick exactly one label from `labels` for `text` and returns the matching label. Partial: on success it leaves through `out`, which is not a declared port.

1. Merges the upstream payload with the node config (config wins) and reads `labels` and `text`; throws `Missing 'labels'` or `Missing 'text'` when empty.
2. Sends a system prompt listing the labels and asking for the label name only, with `text` as the user message, at `temperature: 0`.
3. Trims the answer and compares it case-insensitively with `labels`. A match returns the label as written in `labels` with `confidence: 1`; anything else returns the raw answer with `confidence: 0`.
4. Returns `{ label, confidence, raw }` with no port, so the engine routes it to `out`.

Ports at runtime:

- `success`: Declared but never emitted. On success the engine follows `out`; an edge drawn from `success` never fires. The data shown is what `out` carries. Data: `{"label":"billing","confidence":1,"raw":null}`
- `error`: `labels` or `text` is missing, or the model call failed. Data: `{"error":"LLM Invocation Error: Provider not found. This may be caused by an invalid or missing LLM Provider (llm_provider_id)."}`

Errors:

- `Missing 'labels'` → `error`: `labels` is empty or absent.
- `Missing 'text'` → `error`: No `text` in the config or the upstream payload. Map it with an expression such as `{{ $json.body }}`.
- `[AiClassify] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.. This may be caused by an invalid or missing LLM Provider (llm_provider_id).` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>. This may be caused by an invalid or missing LLM Provider (llm_provider_id).` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>). This may be caused by an invalid or missing LLM Provider (llm_provider_id).` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms. This may be caused by an invalid or missing LLM Provider (llm_provider_id).` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `text`: Not declared in the config schema (it is in the input contract), but a `text` key in the config is read and wins over the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- Known defect: the success path returns no port, so the engine uses `out`, which the node does not declare. Do not chain nodes after its success path until it is fixed.
- `confidence` is not a model score: it is `1` when the answer matched a label and `0` otherwise. An unmatched answer is still returned as `label`.
- Every model error message gets the suffix `. This may be caused by an invalid or missing LLM Provider (llm_provider_id).`
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- `raw` is the provider's raw response in sync mode and `null` in stream mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-classify-ticket",
  "label": "Classify ticket",
  "operator_slug": "ai.classify",
  "operator_version": "1.0.0",
  "config": {
    "labels": [
      "billing",
      "technical",
      "sales"
    ],
    "text": "{{ $json.body }}",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.classify.md

## Registry-based Classifier (`ai.classify.registry` 1.0.0)

Status: available

Rule-based classifier that resolves the best-matching entry from a registry KnowledgeResource given a set of input signals, using a deterministic weighted-score algorithm.

Ports: `resolved` (default), `no_match`, `error`

Config:

- `knowledge_resource_id` (string, required): KnowledgeResource (resource_type: dataset) whose `content.structured_data` describes the registry: `{ version, default_entry?, entries: [{ slug, label, description?, match_rules: { labels, tags, keywords }, payload }] }`. Managed in the webapp at `/cognitive-assets/knowledge-resource/*`.
- `labels` (array): Classification labels to score against `match_rules.labels` of each entry. Typically set via expression, e.g. `["{{ $json.category }}.{{ $json.subcategory }}"]`. Each element must be an exact string to match (no regex, no partial). Can also be provided as a single string, which is coerced to a one-element array.
- `tags` (array): Tag/hint signals to score against `match_rules.tags`. Typically set to the upstream triage's `routing_hints` via expression, e.g. `"{{ $json.routing_hints }}"`. Exact string match.
- `text` (string): Text used for case-insensitive substring matching against `match_rules.keywords`. Typically the normalized input text, e.g. `"{{ $json.text }}"`.

In expressions (later nodes read its output; use your node's label instead of "Registry-based Classifier"):

- `$("Registry-based Classifier").item.json.entry` (object): Winning registry entry with its opaque payload and match diagnostics.
- `$("Registry-based Classifier").item.json.entry.slug` (string)
- `$("Registry-based Classifier").item.json.entry.label` (string)
- `$("Registry-based Classifier").item.json.entry.description` (string | null)
- `$("Registry-based Classifier").item.json.entry.payload` (object): Opaque data declared on the entry; consumers read this via expressions.
- `$("Registry-based Classifier").item.json.entry.match` (object)
- `$("Registry-based Classifier").item.json.entry.match.score` (number)
- `$("Registry-based Classifier").item.json.entry.match.matched_reasons` (array): Human-readable reasons for audit, e.g. `["label:foo(5)", "tag:bar(3)", "keyword:baz(1)"]`. Empty when the default fallback is used.
- `$("Registry-based Classifier").item.json.entry.match.is_default` (boolean): True when no entry scored > 0 and the registry's `default_entry` fired.
- `$("Registry-based Classifier").item.json.registry_version` (integer | null): Value of `structured_data.version` from the registry, for traceability.
- `$("Registry-based Classifier").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Deterministic, model-free router: scores every entry of a registry dataset against the given labels, tags and text with weighted rules and returns the best entry with its payload.

1. Merges the upstream payload with the node config (config wins); throws `Missing 'knowledge_resource_id'` when it is empty. `labels` and `tags` accept an array (non-strings are dropped) or a single string.
2. Loads the knowledge resource and reads `content.structured_data`: `entries` must be an array; `default_entry` and `version` are optional.
3. For each entry adds the `weight` of every `match_rules.labels` value present in `labels`, every `match_rules.tags` value present in `tags` (both exact, case-sensitive) and every `match_rules.keywords` value found in `text` (case-insensitive substring). A missing or non-numeric weight counts as 1; negative weights subtract.
4. Keeps entries with a score above 0 and picks the highest; ties go to the entry listed first.
5. With no scoring entry, returns `default_entry` with `is_default: true` and score 0 when it names an existing slug; otherwise routes to `no_match`.

Ports at runtime:

- `resolved`: An entry scored above 0, or the registry's `default_entry` was used. Data: `{"port":"resolved","entry":{"slug":"refund-request","label":"Refund request","description":"Customer asks for money back.","payload":{"queue":"finance","sla_hours":24},"match":{"score":8,"matched_reasons":["label:billing.refund(5)","keyword:reembolso(3)"],"is_default":false}},"registry_version":3}`
- `no_match`: No entry scored above 0 (or the registry is empty) and there is no valid `default_entry`. The output has no `entry`. Data: `{"port":"no_match","registry_version":3}`
- `error`: The resource id is missing, the resource cannot be loaded or its structure is invalid. Data: `{"error":"Invalid registry: 'content.structured_data.entries' must be an array"}`

Errors:

- `Missing 'knowledge_resource_id'` → `error`: No registry dataset is selected.
- `Invalid registry: 'content.structured_data.entries' must be an array` → `error`: The resource has no `structured_data` or its `entries` is not an array. Fix the dataset content.
- `Knowledge resource not found: <knowledge_resource_id>` → `error`: The id does not match any knowledge resource. A deleted resource fails with `Knowledge resource "<name>" has been deleted. Update the node config to reference an active resource.`

Config behaviour in the code:

- `labels, tags, text`: Read from the config first and then from the upstream payload. Matching is literal: no regex, no trimming, and labels and tags are case-sensitive. Non-string items are dropped, so an array element whose expression resolves to an array is lost; to pass a whole upstream list, set the key to a single expression such as `{{ $json.routing_hints }}` (it resolves to the array at runtime).
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- No model is called; the result depends only on the registry and the inputs, so the same inputs always give the same entry.
- The worker returns `port` inside its result, so `$json.port` is `resolved` or `no_match` downstream. `registry_version` is `null` when `version` is not a number.
- `entry.payload` is copied as-is from the registry (an empty object when absent); read routing data from it with expressions such as `{{ $json.entry.payload.queue }}`.
- The knowledge resource is read from the backend on every run (10 s timeout). A resource whose status is not `active` is used anyway, with a warning in the log.

Example node:

```json
{
  "node_id": "node-route-request",
  "label": "Route request",
  "operator_slug": "ai.classify.registry",
  "operator_version": "1.0.0",
  "config": {
    "knowledge_resource_id": "<knowledge_resource_id>",
    "labels": [
      "{{ $json.category }}.{{ $json.subcategory }}"
    ],
    "tags": [
      "{{ $json.channel }}",
      "{{ $json.priority }}"
    ],
    "text": "{{ $json.text }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.classify.registry.md

## Triage Classifier (`ai.classify.triage` 1.0.0)

Status: available

Performs hierarchical intake triage with policy-driven decision rules.

Ports: `success` (default), `error`

Config:

- `knowledge_resource_id` (string, required): Knowledge resource (type: taxonomy) containing the categories and subcategories for triage.
- `general_considerations` (array): High-level rules that should always be considered during triage.
- `decision_rules` (array): Explicit decision/routing rules (specificity, precedence, exceptions).
- `routing_hints_catalog` (array): Allowed routing hints that the model may suggest (optional).
- `confidence_threshold` (number): If confidence is below this threshold, the output will be flagged as needs_review.
- `language` (string): Language used for notes/justification and interpretation. Example: "es", "en".
- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter (Azure OpenAI, Azure Foundry, OpenAI, AWS Bedrock, Google Vertex, Link Loom Cloud, Generic). Managed in the webapp at `/cognitive-assets/llm-provider/*`.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` opens a short HTTP request and blocks until the full response arrives (ideal for fast inferences: classification, short generation). `stream` consumes tokens via SSE as they arrive (required for long generations or outputs that would exceed the HTTP timeout). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or, in stream mode, the idle timeout between chunks). Default 30000 for sync, 600000 for stream.
- `llm_retry_max_attempts` (integer): Total attempts for the LLM call on transient failures (HTTP 5xx, 429, network/timeout). 1 disables retry. Falls back to execution.maxTries, then 3. Hard-capped at 5.
- `llm_retry_backoff_ms` (integer): Base delay for exponential backoff between LLM retries (wait = base * 2^(attempt-1) + jitter, capped by llm_retry_max_wait_ms). Falls back to execution.waitBetweenTries, then 1500.
- `llm_retry_max_wait_ms` (integer): Ceiling for a single backoff wait between LLM retries. Hard-capped at 30000.

In expressions (later nodes read its output; use your node's label instead of "Triage Classifier"):

- `$("Triage Classifier").item.json.category` (string): Selected primary category.
- `$("Triage Classifier").item.json.subcategory` (string | null): Selected subcategory when applicable, else null.
- `$("Triage Classifier").item.json.confidence` (number): Confidence score (0-1) for the selected category.
- `$("Triage Classifier").item.json.probabilities` (object): Probability distribution across categories. Values should sum approximately to 1.
- `$("Triage Classifier").item.json.routing_hints` (array): Suggested routing targets / hints to guide downstream workflows.
- `$("Triage Classifier").item.json.notes` (string): Concise 1-2 line explanation referencing key signals and rules.
- `$("Triage Classifier").item.json.justification` (string): Longer justification explaining reasoning and rule precedence.
- `$("Triage Classifier").item.json.needs_review` (boolean): True when confidence is below confidence_threshold, output validation is weak, or a taxonomy hierarchy gate failed.
- `$("Triage Classifier").item.json.gate_failed` (array): Hierarchy gates that the input did NOT satisfy. A category or subcategory in the taxonomy may declare a `gate` ({ requires_any_regex, forbids_any_regex, on_fail }); when the input text does not satisfy it, the chosen subcategory is nulled and needs_review is forced. Empty array when no gate failed.
- `$("Triage Classifier").item.json.raw` (object): Raw provider response for audit/debug (optional).
- `$("Triage Classifier").item.json.probabilities.Billing` (number): returned by the worker, not suggested by the editor.
- `$("Triage Classifier").item.json.probabilities.Technical` (number): returned by the worker, not suggested by the editor.
- `$("Triage Classifier").item.json.probabilities.Sales` (number): returned by the worker, not suggested by the editor.
- `$("Triage Classifier").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Classifies an intake item into one category and subcategory of a taxonomy resource with the model, then normalises the answer: probabilities, confidence, routing hints, taxonomy gates and a `needs_review` flag. Retries transient model failures.

1. Merges the upstream payload with the node config (config wins). Loads categories from `knowledge_resource_id` (`content.structured_data.categories`); without it, falls back to an inline `taxonomy.categories`.
2. Builds the input: `text` when it is a non-empty string; otherwise lines `Channel:`, `Sender:`, `Subject:` and `Body:` from `channel`, `sender`, `subject` and `body` (or `body.data.email.body`).
3. Sends a system prompt with every category, its definition and its flattened subcategory tree, plus `general_considerations`, `decision_rules` and `routing_hints_catalog`, asking for strict JSON, at `temperature: 0`.
4. Calls the model with bounded retries on HTTP 5xx, 429 and errors without a status (exponential backoff with jitter).
5. Parses the answer as JSON (code fences removed, first `{` to last `}` as fallback). Matches `category` case-insensitively to the taxonomy (an unknown name is kept as is) and keeps `subcategory` only if it belongs to that category.
6. Applies taxonomy gates: a category or subcategory may declare `gate.requires_any_regex` / `gate.forbids_any_regex` (case-insensitive). A failed gate nulls the subcategory (unless `on_fail.null_subcategory: false`), may set `on_fail.set_category` / `set_subcategory`, records it in `gate_failed` and forces `needs_review: true`.
7. Fills missing probabilities with 0, rescales them to sum 1, sets `confidence` to the chosen category's probability, keeps only catalog routing hints, and routes to `success`.

Ports at runtime:

- `success`: The model answered valid JSON with a category. `needs_review` tells you whether a human should check it. Data: `{"category":"Billing","subcategory":"Refund","confidence":0.82,"probabilities":{"Billing":0.82,"Technical":0.12,"Sales":0.06},"routing_hints":["finance-queue"],"notes":"Explicit refund request with an order number.","justification":"The sender asks to reverse a charge on a paid order. Billing is more specific than Sales because no new purchase is discussed.","needs_review":false,"gate_failed":[],"raw":null,"port":"success"}`
- `error`: Input or taxonomy is missing, the model call failed after its retries, or the answer was not usable JSON. Data: `{"error":"Model did not return valid JSON output"}`

Errors:

- `Missing input content (text/subject/body)` → `error`: None of `text`, `channel`, `sender`, `subject` or `body` has content.
- `No categories found for triage classification. Ensure the linked knowledge resource contains at least one category.` → `error`: The taxonomy resource has no `structured_data.categories`.
- `Model did not return valid JSON output` → `error`: The answer could not be parsed as a JSON object. `Missing 'category' in output` means the JSON had no category.
- `Knowledge resource not found: <knowledge_resource_id>` → `error`: The id does not match any knowledge resource. A deleted resource fails with `Knowledge resource "<name>" has been deleted. Update the node config to reference an active resource.`
- `[TriageClassifier] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `llm_retry_max_attempts`: Total attempts, hard-capped at 5. When unset: 1 if `execution.retryOnFail` is `false`, else `execution.maxTries`, else 3.
- `llm_retry_backoff_ms`: Base wait, doubled on each retry plus up to 250 ms of jitter. When unset it uses `execution.waitBetweenTries`, else 1500.
- `llm_retry_max_wait_ms`: Ceiling for one wait, default 20000, hard-capped at 30000.
- `execution`: Unlike other nodes, `retryOnFail`, `maxTries` and `waitBetweenTries` are used here as the fallback retry policy for the model call.
- `taxonomy`: Not declared. Legacy inline taxonomy `{ categories: [...] }`, used only when `knowledge_resource_id` is empty.
- `text, subject, body, sender, channel`: Not in the config schema, but read from the config first and then from the upstream payload.
- `confidence_threshold`: Used only when the model omits `needs_review`: then `needs_review` is `confidence < confidence_threshold`. A model-provided `needs_review` wins, except that a failed gate always forces `true`.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.

Notes and limits:

- Missing `llm_provider_id` and other errors without an HTTP status are also retried, so a configuration error costs every attempt and its waits before failing.
- `gate_failed` entries are `{ level, name, reason }`; `reason` is a fixed Spanish string such as `requires_any_regex: ninguno coincidió` or `forbids_any_regex coincidió: <pattern>`. Invalid regex patterns are ignored.
- `language` (default `es`) only sets the language line of the prompt.
- The worker returns its fields at the top level instead of inside `data`, so the engine stores the whole return value as the node output: `port` and `raw` appear in `$json` next to the result fields.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- The knowledge resource is read from the backend on every run (10 s timeout). A resource whose status is not `active` is used anyway, with a warning in the log.

Example node:

```json
{
  "node_id": "node-triage-intake",
  "label": "Triage intake",
  "operator_slug": "ai.classify.triage",
  "operator_version": "1.0.0",
  "config": {
    "knowledge_resource_id": "<knowledge_resource_id>",
    "subject": "{{ $json.subject }}",
    "body": "{{ $json.body }}",
    "sender": "{{ $json.from }}",
    "channel": "email",
    "general_considerations": [
      "Prefer the most specific category."
    ],
    "decision_rules": [
      "Refund requests are Billing, even when they mention a product."
    ],
    "routing_hints_catalog": [
      "finance-queue",
      "support-queue"
    ],
    "confidence_threshold": 0.7,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync",
    "llm_retry_max_attempts": 3
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.classify.triage.md

## Compare Texts (`ai.compare` 1.0.0)

Status: available

Semantic text comparison powered by LLM.

Ports: `match` (default), `no_match`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `comparison_mode` (string) one of `similarity`, `diff`, `contradiction`, `dedup`: The type of comparison to perform.
- `threshold` (number): Match threshold for dedup mode (0-1). Scores at or above this value route to the match port.
- `language` (string): Output language code (e.g., "en", "es").

In expressions (later nodes read its output; use your node's label instead of "Compare Texts"):

- `$("Compare Texts").item.json.score` (number): Similarity or match score (0-1).
- `$("Compare Texts").item.json.assessment` (string): Human-readable assessment of the comparison.
- `$("Compare Texts").item.json.details` (object): Mode-specific detailed results.
- `$("Compare Texts").item.json.is_match` (boolean): Whether the texts match (dedup/similarity).
- `$("Compare Texts").item.json.differences` (array): List of semantic differences (diff mode).
- `$("Compare Texts").item.json.contradictions` (array): List of factual contradictions (contradiction mode).
- `$("Compare Texts").item.json.details.overlaps` (array): returned by the worker, not suggested by the editor.
- `$("Compare Texts").item.json.details.gaps` (array): returned by the worker, not suggested by the editor.
- `$("Compare Texts").item.json.raw` (null): returned by the worker, not suggested by the editor.
- `$("Compare Texts").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Compares `text_a` and `text_b` with the model in one of four modes (similarity, diff, contradiction, dedup) and routes to `match` or `no_match`.

1. Merges the upstream payload with the node config (config wins); throws `Missing 'text_a'` or `Missing 'text_b'` when empty.
2. Builds a mode-specific system prompt asking for strict JSON, and a user message `Context:` (optional) + `Text A:` + `Text B:`; calls the model at `temperature: 0`.
3. Parses the answer as JSON (code fences removed, first `{` to last `}` as fallback); an unparseable answer goes to `error` with `raw_content`.
4. Picks the port: `similarity` and `dedup` → `match` when `score >= threshold`; `diff` → `match` when `differences` is empty; `contradiction` → `match` when `contradictions` is empty.
5. Returns `score`, `assessment`, `details`, `is_match`, `differences`, `contradictions`, `raw` and `port` at the top level.

Ports at runtime:

- `match`: The mode's match rule holds (see operation). An unknown `comparison_mode` uses the similarity prompt but always routes here. Data: `{"score":0.91,"assessment":"Both texts describe the same refund policy.","details":{"overlaps":["30-day window","original payment method"],"gaps":[]},"is_match":true,"differences":[],"contradictions":[],"raw":null,"port":"match"}`
- `no_match`: The score is below `threshold` (similarity, dedup), or differences or contradictions were found (diff, contradiction). Data: `{"score":0.4,"assessment":"Text B changes the refund window.","details":{},"is_match":false,"differences":[{"category":"changed","description":"Refund window goes from 30 to 14 days."}],"contradictions":[],"raw":null,"port":"no_match"}`
- `error`: A text is missing, the model call failed, or the answer was not JSON. Data: `{"error":"Failed to parse comparison result from LLM output.","raw_content":"The texts are mostly similar."}`

Errors:

- `Missing 'text_a'` → `error`: `text_a` (or `text_b`) is empty.
- `Failed to parse comparison result from LLM output.` → `error`: The answer was not a JSON object; the trimmed answer is in `data.raw_content`.
- `[AiCompare] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `threshold`: Applies to `similarity` as well as `dedup` (default 0.8), and is written into the dedup prompt. Ignored by `diff` and `contradiction`.
- `text_a, text_b, context`: Not in the config schema, but read from the config first and then from the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- In `diff` and `contradiction` modes the score direction is 1 = identical / consistent. `is_match` comes from the model when given (dedup), otherwise it mirrors the chosen port.
- A missing `score` counts as 0 for routing and is returned as `null`.
- The worker returns its fields at the top level instead of inside `data`, so the engine stores the whole return value as the node output: `port` and `raw` appear in `$json` next to the result fields.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-compare-policy",
  "label": "Compare policy versions",
  "operator_slug": "ai.compare",
  "operator_version": "1.0.0",
  "config": {
    "text_a": "{{ $json.previous_policy }}",
    "text_b": "{{ $json.new_policy }}",
    "comparison_mode": "similarity",
    "threshold": 0.85,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.compare.md

## Check Compliance (`ai.compliance.check` 1.0.0)

Status: available

Evaluate content against compliance policies, regulatory rules, or business guidelines.

Ports: `compliant` (default), `non_compliant`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `knowledge_resource_id` (string, required): REQUIRED: Knowledge Resource containing the compliance rules/policy to check against.
- `check_mode` (string) one of `full`, `quick`: Full: deep analysis of all rules. Quick: critical violations only.
- `severity_levels` (array): Severity classification for violations.
- `language` (string)

In expressions (later nodes read its output; use your node's label instead of "Check Compliance"):

- `$("Check Compliance").item.json.compliant` (boolean): Whether the content passes all checks.
- `$("Check Compliance").item.json.violations` (array): List of violations found.
- `$("Check Compliance").item.json.violation_count` (number): Total number of violations.
- `$("Check Compliance").item.json.risk_level` (string): Overall risk assessment.
- `$("Check Compliance").item.json.summary` (string): Human-readable compliance summary.

How it works: Audits `text` against the rules of a policy knowledge resource with the model and routes to `compliant` or `non_compliant` with the list of violations.

1. Merges the upstream payload with the node config (config wins) and reads `text` (falling back to `input`) and `document_type`. Fails when `knowledge_resource_id` is empty.
2. Loads the policy: `content.structured_data.rules` (or `.policies`) as a rule list, each rendered as `- **<name>** [<severity>]: <description>` (severity default `major`); otherwise `content.text` as free text. Fails if both are empty.
3. Sends an auditor system prompt (all rules for `check_mode: "full"`, only critical and major for `"quick"`) with the severity levels and a strict JSON format; `text` is the user message; `temperature: 0`.
4. Parses the answer as JSON; it must contain a boolean `compliant`. Each violation's `severity` is lower-cased and replaced by `major` when it is not in `severity_levels`.
5. Recomputes `compliant` itself: true only when no violation has a severity other than `info`. Routes to `compliant` or `non_compliant`.

Ports at runtime:

- `compliant`: No violations, or only `info` ones (they stay in `violations`). Data: `{"compliant":true,"violations":[],"violation_count":0,"risk_level":"none","summary":"The contract meets all payment and data rules."}`
- `non_compliant`: At least one violation above `info`. Data: `{"compliant":false,"violations":[{"rule":"Payment terms","severity":"major","description":"The contract sets payment at 90 days; the policy allows at most 60.","location":"Clause 7: \"payment within ninety (90) days\"","remediation":"Change the payment term to 60 days or fewer."}],"violation_count":1,"risk_level":"medium","summary":"One major violation on payment terms."}`
- `error`: Policy or text is missing, the model call failed or the answer was not valid. Data: `{"error":"Model did not return valid compliance check output."}`

Errors:

- `A Knowledge Resource with compliance rules is required. Link a policy document in the node configuration.` → `error`: `knowledge_resource_id` is empty.
- `Knowledge Resource has no policy content. Add rules as text or structured_data.rules array.` → `error`: The resource has neither `content.text` nor a `structured_data.rules` / `policies` array.
- `Model did not return valid compliance check output.` → `error`: The answer was not JSON or had no boolean `compliant`.
- `Knowledge resource not found: <knowledge_resource_id>` → `error`: The id does not match any knowledge resource. A deleted resource fails with `Knowledge resource "<name>" has been deleted. Update the node config to reference an active resource.`
- `[AiComplianceCheck] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `text, document_type`: Not in the config schema, but read from the config first and then from the upstream payload. `document_type` adds `The document is a <type>.` to the prompt. The `context` input is ignored.
- `severity_levels`: Listed in the prompt and used to validate answers; unknown severities become `major`. Only the literal `info` is excluded from the compliance decision.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- When `text` is empty, the worker falls back to `input`, which at runtime is always the whole upstream payload object. The missing-text check therefore never fires and the object is sent to the model as the message. Always map `text` explicitly.
- `risk_level` and `summary` come from the model; when `risk_level` is missing it is `none` (compliant) or `medium` (non-compliant).
- The worker returns `raw` next to `data`; the engine keeps only `data` as the node output, so `raw` is not available downstream.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- The knowledge resource is read from the backend on every run (10 s timeout). A resource whose status is not `active` is used anyway, with a warning in the log.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-check-contract",
  "label": "Check contract",
  "operator_slug": "ai.compliance.check",
  "operator_version": "1.0.0",
  "config": {
    "knowledge_resource_id": "<knowledge_resource_id>",
    "text": "{{ $json.text }}",
    "document_type": "contract",
    "check_mode": "full",
    "severity_levels": [
      "critical",
      "major",
      "minor",
      "info"
    ],
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "stream",
    "timeout_ms": 120000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.compliance.check.md

## Compose Content (`ai.compose` 1.0.0)

Status: available

AI-powered content composition for structured business communications.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives (ideal for fast generations). `stream` consumes tokens via SSE (required for long generations that would exceed the HTTP timeout). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or, in stream mode, the idle timeout between chunks). Default 30000 for sync, 600000 for stream.
- `content_type` (string) one of `email`, `response`, `report`, `notification`, `custom`: The type of content to generate.
- `tone` (string) one of `professional`, `friendly`, `formal`, `urgent`, `empathetic`: The tone to apply to generated content.
- `language` (string): Output language code (e.g., "en", "es").
- `template_id` (string): PromptTemplate ID for custom content generation.
- `knowledge_resource_id` (string): Optional knowledge resource ID for brand voice or style guidelines.

In expressions (later nodes read its output; use your node's label instead of "Compose Content"):

- `$("Compose Content").item.json.content` (string): The generated content body.
- `$("Compose Content").item.json.subject` (string): Generated subject line (email mode).
- `$("Compose Content").item.json.metadata` (object): Generation metadata (mode, tone, model).
- `$("Compose Content").item.json.metadata.content_type` (string): returned by the worker, not suggested by the editor.
- `$("Compose Content").item.json.metadata.tone` (string): returned by the worker, not suggested by the editor.
- `$("Compose Content").item.json.metadata.llm_provider_id` (string): returned by the worker, not suggested by the editor.
- `$("Compose Content").item.json.metadata.title` (null): returned by the worker, not suggested by the editor.
- `$("Compose Content").item.json.raw` (null): returned by the worker, not suggested by the editor.
- `$("Compose Content").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Writes an email, customer response, report section or notification with the model from `parameters`, or fills a stored prompt template in `custom` mode; optionally appends brand-voice guidelines.

1. Merges the upstream payload with the node config (config wins); throws `Missing 'parameters'` when `parameters` is not an object.
2. Builds the system prompt. For `email`, `response`, `report` and `notification` it inserts fixed fields of `parameters` (`subject`, `key_points`, `ticket`, `resolution`, `data`, `template`, `event`, `audience`), the `tone` and a JSON output format; an unknown type uses the email prompt.
3. For `custom`, fetches the prompt template `template_id` from the backend and replaces each `{{ key }}` with the matching `parameters` value; the template becomes the whole system prompt.
4. With `knowledge_resource_id`, appends `## Brand Voice / Style Guidelines` and the resource content; a failed fetch is only logged.
5. The user message holds `Recipient:`, `Context:` and every other `parameters` key as `key: value`; calls the model at `temperature: 0.5`.
6. Parses the answer as JSON for `content`, `subject` and `title`; if it is not JSON, the whole answer becomes `content` and `subject` is `null`. Routes to `success`.

Ports at runtime:

- `success`: The model answered. Invalid JSON is not an error: the raw answer is used as `content`. Data: `{"content":"Hello Ana,\n\nYour refund for order 4521 was approved and will reach your card within 5 business days.\n\nBest regards,\nSupport","subject":"Your refund was approved","metadata":{"content_type":"email","tone":"friendly","llm_provider_id":"wf-llm-provider-xxxx","title":null},"raw":null,"port":"success"}`
- `error`: `parameters` is missing, the template cannot be loaded, or the model call failed. Data: `{"error":"Missing 'parameters'"}`

Errors:

- `Missing 'parameters'` → `error`: `parameters` is absent or not an object, even for `custom` mode.
- `Missing 'template_id' for custom content type` → `error`: `content_type` is `custom` and `template_id` is empty.
- `Prompt Template <template_id> not found` → `error`: The backend returned no template for that id. A template without `template_body`, `content` or `template` fails with `Template <template_id> has no content`; an HTTP error surfaces as `Request failed with status code <status>`.
- `[Compose] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `parameters, context, recipient`: Not in the config schema (they are in the input contract), but read from the config first and then from the upstream payload.
- `tone, language`: Ignored in `custom` mode, where the template is the whole system prompt. `tone` is not written into the `report` prompt either.
- `knowledge_resource_id`: Appends the resource's `content` (or `body`, or `text`) as-is. When `content` is an object, it is inserted as `[object Object]`; store the guidelines so that the value is plain text.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- The prompt-template request in `custom` mode has no timeout of its own.
- The worker returns its fields at the top level instead of inside `data`, so the engine stores the whole return value as the node output: `port` and `raw` appear in `$json` next to the result fields.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0.5` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-compose-reply",
  "label": "Compose reply",
  "operator_slug": "ai.compose",
  "operator_version": "1.0.0",
  "config": {
    "content_type": "email",
    "tone": "friendly",
    "language": "en",
    "parameters": {
      "subject": "Your refund was approved",
      "key_points": "{{ $json.resolution_summary }}",
      "order_id": "{{ $json.order_id }}"
    },
    "recipient": "{{ $json.customer_name }}",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.compose.md

## AI Decision (`ai.decision` 1.0.0)

Status: available

Intelligent routing node that replaces complex flow.switch chains with a single AI-powered decision point.

Ports: `default` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `decisions` (array, required): Define each decision as a named output with criteria. Each becomes a workflow port.
- `default_port` (string): Port to use when no decision matches with sufficient confidence.
- `include_reasoning` (boolean): Include detailed reasoning in the output.
- `confidence_threshold` (number): Minimum confidence to route to a decision. Below this, routes to default port.
- `knowledge_resource_id` (string): Optional: load decision criteria from a Knowledge Resource.
- `language` (string)

In expressions (later nodes read its output; use your node's label instead of "AI Decision"):

- `$("AI Decision").item.json.decision` (string): The selected decision label.
- `$("AI Decision").item.json.port` (string): The output port to route to.
- `$("AI Decision").item.json.confidence` (number): Confidence score 0-1.
- `$("AI Decision").item.json.reasoning` (string): Explanation for the decision.
- `$("AI Decision").item.json.alternatives` (array): Other decisions considered with their confidence.

How it works: Lets the model choose one of your configured decisions for `text` and routes to that decision's `port_id`; low confidence or an unknown answer goes to the default port.

1. Merges the upstream payload with the node config (config wins) and reads `text` (falling back to `input`) and `context`.
2. Collects decisions from `decisions` and from `content.structured_data.decisions` of `knowledge_resource_id` (both are used); an item needs `port_id` and `description`, `label` defaults to `port_id`. Fails when none remain.
3. Sends a router system prompt with each decision, the default port, the threshold and a strict JSON format; the user message is `text`, prefixed by `Context: <JSON>` when `context` is set; `temperature: 0`.
4. Parses the answer as JSON; it must contain a string `port`. An unknown port is matched case-insensitively to the decisions, else replaced by `default_port`.
5. Forces `default_port` when `confidence` (0 if missing) is below `confidence_threshold`, and routes to the selected port.

Ports at runtime:

- `default`: No decision matched, the confidence was below the threshold or the model named an unknown port (with `default_port` left as `default`). When a decision wins, the node leaves through that decision's `port_id` instead, which is a dynamic port named after your config. Data: `{"decision":"","port":"default","confidence":0.41,"reasoning":"The message does not clearly match any decision.","alternatives":[]}`
- `error`: No decisions are configured, the model call failed or the answer had no `port`. Data: `{"error":"Model did not return valid decision output."}`

Errors:

- `No decisions defined. Configure at least one decision with port_id, label, and criteria.` → `error`: No item in `decisions` or in the resource has both `port_id` and `description`.
- `Model did not return valid decision output.` → `error`: The answer was not JSON or had no string `port`.
- `[AiDecision] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `decisions`: Each `port_id` becomes an output port of the node: draw edges from those port ids. Items without `description` are dropped silently.
- `default_port`: Default `default`. If you rename it, draw the fallback edge from the new name; the declared `default` port is then never used.
- `knowledge_resource_id`: Adds decisions from the resource on top of `decisions`; a failed fetch is only logged.
- `text, context`: Not in the config schema, but read from the config first and then from the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- When `text` is empty, the worker falls back to `input`, which at runtime is always the whole upstream payload object. The missing-text check therefore never fires and the object is sent to the model as the message. Always map `text` explicitly.
- `data.port` always equals the port the node left through. `reasoning` is `null` when `include_reasoning` is `false`; `alternatives` is passed through from the model.
- The worker returns `raw` next to `data`; the engine keeps only `data` as the node output, so `raw` is not available downstream.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-route-message",
  "label": "Route message",
  "operator_slug": "ai.decision",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.body }}",
    "decisions": [
      {
        "port_id": "billing",
        "label": "Billing question",
        "description": "Charges, invoices, refunds or payment methods."
      },
      {
        "port_id": "technical",
        "label": "Technical issue",
        "description": "Errors, outages or something that does not work."
      }
    ],
    "default_port": "default",
    "confidence_threshold": 0.6,
    "include_reasoning": true,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.decision.md

## Deep Entity Extraction (`ai.deep.extract` 1.0.0)

Status: available

Extract entities from large documents (100+ pages) using Hierarchical Map-Reduce with context propagation.

Ports: `success` (default), `none_found`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. Use a record pointing to a high-quality reasoning model (e.g. gpt-4o, gpt-5.4) for complex legal documents.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (recommended for deep extraction over long documents where any of the 3 phases can run >30s). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for each of the 3 LLM phases (profile, chunk extract, consolidate) to complete. Default 30000 for sync, 600000 for stream.
- `document_type` (string) one of `legal_sentence`, `contract`, `invoice_set`, `report`, `custom`: Predefined extraction profiles optimized for specific document types.
- `entity_types` (array): Filter standard entity types to extract. Leave empty for all.
- `custom_entities` (array): Define custom entity types with name, description, and examples.
- `knowledge_resource_id` (string): Optional: load entity definitions from a Knowledge Resource.
- `language` (string): Language of the document.
- `chunk_size` (number): Target chunk size. Documents are split into chunks of this size for processing.
- `max_pages` (number): Safety limit for maximum pages to process.

In expressions (later nodes read its output; use your node's label instead of "Deep Entity Extraction"):

- `$("Deep Entity Extraction").item.json.entities` (array): Consolidated, deduplicated entities.
- `$("Deep Entity Extraction").item.json.document_profile` (object): Document analysis (type, parties, structure).
- `$("Deep Entity Extraction").item.json.entity_counts` (object): Count per entity type.
- `$("Deep Entity Extraction").item.json.unique_entities` (object): Entities grouped by type.
- `$("Deep Entity Extraction").item.json.confidence_summary` (object): Average confidence per type and overall.
- `$("Deep Entity Extraction").item.json.phases_completed` (number): Number of processing phases completed (1-3).
- `$("Deep Entity Extraction").item.json.document_profile.document_type` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.jurisdiction` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.court_name` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.judge_name` (null): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.case_number` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.parties_plaintiff` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.parties_defendant` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.parties_third_parties` (null): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.document_date` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.key_dates` (array): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.sentence_type` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.document_profile.document_structure` (string): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.entity_counts.PERSON` (number): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.entity_counts.ORG` (number): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.unique_entities.PERSON` (array): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.unique_entities.ORG` (array): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.confidence_summary.PERSON` (number): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.confidence_summary.ORG` (number): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.relationships` (array): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.stats` (object): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.stats.total_chunks` (number): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.stats.raw_entities` (number): returned by the worker, not suggested by the editor.
- `$("Deep Entity Extraction").item.json.stats.consolidated_entities` (number): returned by the worker, not suggested by the editor.

How it works: Extracts named entities from long documents in three model phases: a document profile from the first and last pages, per-chunk extraction with a rolling context of entities already found, and a final consolidation with roles and relationships.

1. Merges the upstream payload with the node config (config wins) and reads `text` (falling back to `input`). Builds the entity type list: the standard types (filtered by `entity_types`), plus `custom_entities`, plus `structured_data.entity_types` of `knowledge_resource_id`.
2. Phase 1: if the text has more than 10 pages (split on `--- PAGE <n> ---` markers), keeps the first and last 5; sends at most 30000 characters to get a JSON profile with the fields of the `document_type` profile. Invalid JSON gives an empty profile.
3. Phase 2: splits the text into chunks of about `chunk_size` characters (page markers first, then near paragraph or sentence breaks) and calls the model once per chunk with the profile and up to 50 previously found entities. Entities of other types, or whose text clearly looks like another type (dates, money, emails, phones, company suffixes), are dropped; a chunk with invalid JSON yields nothing.
4. If no entity was found, routes to `none_found` with `phases_completed: 2`.
5. Phase 3: groups entities by type and normalised text. With fewer than 10 unique entities they are returned directly; otherwise the top 200 by mentions go to a consolidation call that merges duplicates, assigns roles and relationships and ranks them.
6. Counts entities per type, groups them in `unique_entities`, averages confidence per type and routes to `success`.

Ports at runtime:

- `success`: At least one entity was found and consolidated. Data: `{"entities":[{"text":"Laura Gómez","type":"PERSON","normalized":"Laura Gómez","confidence":0.97,"mentions":12,"role":"plaintiff","relevance":"high"},{"text":"Northwind Logistics","type":"ORG","normalized":"Northwind Logistics","confidence":0.95,"mentions":8,"role":"defendant","relevance":"high"}],"document_profile":{"document_type":"Judgment","jurisdiction":"Labour","court_name":"Labour Court No. 3","judge_name":null,"case_number":"2025-00418","parties_plaintiff":"Laura Gómez","parties_defendant":"Northwind Logistics","parties_third_parties":null,"document_date":"2026-03-14","key_dates":["2025-06-02","2026-03-14"],"sentence_type":"First instance","document_structure":"Background, considerations, ruling"},"entity_counts":{"PERSON":1,"ORG":1},"unique_entities":{"PERSON":[{"text":"Laura Gómez","type":"PERSON","normalized":"Laura Gómez","confidence":0.97,"mentions":12,"role":"plaintiff","relevance":"high"}],"ORG":[{"text":"Northwind Logistics","type":"ORG","normalized":"Northwind Logistics","confidence":0.95,"mentions":8,"role":"defendant","relevance":"high"}]},"confidence_summary":{"PERSON":0.97,"ORG":0.95},"relationships":[{"entity_a":"Laura Gómez","relation":"sues","entity_b":"Northwind Logistics"}],"phases_completed":3,"stats":{"total_chunks":3,"raw_entities":64,"consolidated_entities":2}}`
- `none_found`: No chunk returned a valid entity. `relationships` and `stats` are not included. Data: `{"entities":[],"document_profile":{"document_type":"Report","author":null,"organization":null,"date":null,"subject":"Quarterly review","key_findings":null},"entity_counts":{},"unique_entities":{},"confidence_summary":{},"phases_completed":2}`
- `error`: Any model call failed (profile, a chunk or consolidation), or the input was not text. Data: `{"error":"LLM Invocation Error: empty response from backend (Request failed with status code 500)"}`

Errors:

- `text.split is not a function` → `error`: `text` was empty, so the worker took the upstream payload object as text. Map `text` to the document string.
- `[DeepExtract] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `document_type`: Selects the persona, profile fields and extraction focus: `legal_sentence` (default), `contract`, `invoice_set`, `report` or `custom`; unknown values use `custom`.
- `entity_types`: Filters only the standard types (PERSON, ORG, LOCATION, DATE, MONEY, ID, EMAIL, PHONE, CASE_NUMBER, LEGAL_REFERENCE); custom and resource types are always added.
- `max_pages`: Declared but ignored: there is no page limit in the code.
- `language`: Default `es`. Sets the response language line of every phase prompt.
- `timeout_ms`: Applies to each model call separately, and only in stream mode (idle timeout between chunks).
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- Cost grows with document length: 1 profile call + 1 call per chunk + 1 consolidation call when there are 10 or more unique entities. Calls run one after another.
- If the consolidation answer is not valid JSON, the pre-consolidated list is returned instead, with items shaped `{ type, text, mentions, confidence, contexts }`. `confidence_summary` holds per-type averages only, with no overall value.
- Feed it text with `--- PAGE <n> ---` markers (as produced by `ai.multimodal.extract.text.cascade-pipeline`) so profiling and chunking follow page boundaries.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-deep-entities",
  "label": "Extract parties",
  "operator_slug": "ai.deep.extract",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.text }}",
    "document_type": "legal_sentence",
    "entity_types": [
      "PERSON",
      "ORG",
      "MONEY",
      "DATE"
    ],
    "language": "en",
    "chunk_size": 40000,
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "stream",
    "timeout_ms": 120000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.deep.extract.md

## DOCX Text Extraction (`ai.docx.extract.text` 1.0.0)

Status: available

Extracts text from Microsoft Word (.docx) documents by traversing the Office Open XML Wordprocessing structure with python-docx.

Ports: `extracted` (default), `empty`, `error`

In expressions (later nodes read its output; use your node's label instead of "DOCX Text Extraction"):

- `$("DOCX Text Extraction").item.json.text` (string)
- `$("DOCX Text Extraction").item.json.chars` (number)
- `$("DOCX Text Extraction").item.json.empty` (boolean)
- `$("DOCX Text Extraction").item.json.method` (string)
- `$("DOCX Text Extraction").item.json.metadata` (object)
- `$("DOCX Text Extraction").item.json.metadata.paragraphs_count` (number): returned by the worker, not suggested by the editor.
- `$("DOCX Text Extraction").item.json.metadata.tables_count` (number): returned by the worker, not suggested by the editor.

How it works: Extracts the text of one DOCX file with python-docx: paragraphs as plain lines and tables as Markdown tables.

1. Reads `content_base64` and `file_path` from the node config, falling back to the upstream payload; fails on `error` when both are missing. `content_base64` wins when both are set.
2. Walks the document body in order. Each non-empty paragraph is added trimmed; each top-level table is converted to a Markdown table whose first row is the header.
3. Joins all parts with blank lines into `text` and counts `chars`.
4. Routes to `empty` when the text is empty, otherwise to `extracted`.

Ports at runtime:

- `extracted`: The document produced some text. Data: `{"text":"Service agreement\n\nThe parties agree as follows.\n\n| Item | Amount |\n| --- | --- |\n| Setup | 1200 |","chars":92,"empty":false,"method":"python-docx","metadata":{"paragraphs_count":14,"tables_count":1}}`
- `empty`: The document has no text (for example, only images). Data: `{"text":"","chars":0,"empty":true,"method":"python-docx","metadata":{"paragraphs_count":0,"tables_count":0}}`
- `error`: No input was given, the file is not a valid DOCX or the script failed. Data: `{"error":"File is not a zip file","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the node config nor the upstream payload carries the file. Map `content_base64` (or `file_path`) from the previous node.
- `<parser exception message>` → `error`: The Python parser raised an exception (the file is not a DOCX: legacy `.doc`, PDF or corrupt data). The message is passed through as `data.error`, with the script's stderr in `data.stderr`.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded the node timeout. Raise `execution.timeout_ms` or send a smaller file.
- `Python stdout exceeded MAX_STDOUT_BYTES (52428800 bytes)` → `error`: The result (text or base64 files) is larger than the 50 MB cap. Split the input upstream.
- `Python runtime not available (ENOENT)` → `error`: The host has no Python interpreter. A failed dependency install shows `PythonRunner failed: <message>` instead. Both are host problems, not workflow problems.

Config behaviour in the code:

- `content_base64, file_path`: Not declared in the config schema, but read from the node config first and then from the upstream payload. Usually you map them from the previous node with expressions.
- `execution`: Only `execution.timeout_ms` is read (fallback 120000 ms). `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail` and `alwaysOutputData` are ignored.

Notes and limits:

- Runs a Python script in a child process. The first run on a worker host creates a virtual environment and installs the script's pinned dependencies (it can take minutes and is not counted in the node timeout); later runs reuse it.
- `file_path` must point to a file on the local disk of the orchestrator host that runs the node; it is not a URL and is not fetched from storage.
- The script is killed after `execution.timeout_ms`; when that key is not set the code uses 120000 ms, not the schema default of 300000.
- Headings and list items come out as plain lines, without Markdown markers. Text inside table cells appears twice: once in the Markdown table and again as separate lines after it.
- Only `.docx` (Office Open XML) is supported; headers, footers, comments and embedded images are not read.

Example node:

```json
{
  "node_id": "node-read-contract",
  "label": "Read contract",
  "operator_slug": "ai.docx.extract.text",
  "operator_version": "1.0.0",
  "config": {
    "content_base64": "{{ $json.content_base64 }}",
    "execution": {
      "timeout_ms": 120000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.docx.extract.text.md

## Email Parsing (`ai.email.parse` 1.0.0)

Status: available

Parses raw email files into a normalized structured object with headers, body, and attachments, ready for classification or extraction pipelines.

Ports: `extracted` (default), `empty`, `error`

Config:

- `format` (string) one of `msg`, `eml`: Override format detection. Leave empty to auto-detect.

In expressions (later nodes read its output; use your node's label instead of "Email Parsing"):

- `$("Email Parsing").item.json.format` (string)
- `$("Email Parsing").item.json.subject` (string)
- `$("Email Parsing").item.json.from` (string)
- `$("Email Parsing").item.json.to` (array)
- `$("Email Parsing").item.json.cc` (array)
- `$("Email Parsing").item.json.received_at` (string)
- `$("Email Parsing").item.json.body` (string)
- `$("Email Parsing").item.json.attachments` (array)
- `$("Email Parsing").item.json.chars` (number)
- `$("Email Parsing").item.json.empty` (boolean)
- `$("Email Parsing").item.json.method` (string)
- `$("Email Parsing").item.json.metadata` (object)
- `$("Email Parsing").item.json.metadata.attachments_count` (number): returned by the worker, not suggested by the editor.

How it works: Parses one Outlook MSG or RFC 822 EML message into headers, a plain-text body and its attachments as base64 files.

1. Reads `content_base64` and `file_path` from the node config, falling back to the upstream payload; fails on `error` when both are missing. A `file_path` that exists on the host wins over `content_base64`.
2. Picks the format: `format` from the config if set; otherwise `.msg`/`.eml` from the file name, then the OLE signature of the first bytes (MSG); anything else is parsed as EML.
3. Extracts subject, sender, `to` and `cc` lists, date and body. The plain-text body is preferred; when it is missing, the HTML body is converted to text (or kept as raw HTML if conversion yields nothing).
4. Each attachment becomes `{ name, content_type, size, content_base64 }`; nameless attachments are called `attachment`.
5. Routes to `empty` when the body is empty and there are no attachments, otherwise to `extracted`.

Ports at runtime:

- `extracted`: The message has a body or at least one attachment. Data: `{"format":"eml","subject":"Invoice 2026-10","from":"Billing <billing@example.com>","to":["ap@example.org"],"cc":[],"received_at":"2026-11-20 14:03:11+00:00","body":"Please find the October invoice attached.","attachments":[{"name":"invoice-2026-10.pdf","content_type":"application/pdf","size":48213,"content_base64":"JVBERi0xLjcK..."}],"chars":41,"empty":false,"method":"email-eml","metadata":{"attachments_count":1}}`
- `empty`: The message has neither body text nor attachments. Data: `{"format":"msg","subject":"","from":"","to":[],"cc":[],"received_at":"","body":"","attachments":[],"chars":0,"empty":true,"method":"email-msg","metadata":{"attachments_count":0}}`
- `error`: No input was given, the file could not be parsed or the script failed. Data: `{"error":"Either content_base64 or file_path is required","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the node config nor the upstream payload carries the file. Map `content_base64` (or `file_path`) from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the script (no trailing period) when only `file_path` was given and the file does not exist on the host.
- `<parser exception message>` → `error`: The Python parser raised an exception (an MSG forced as EML or the reverse, or a damaged file). The message is passed through as `data.error`, with the script's stderr in `data.stderr`.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded the node timeout. Raise `execution.timeout_ms` or send a smaller file.
- `Python stdout exceeded MAX_STDOUT_BYTES (52428800 bytes)` → `error`: The result (text or base64 files) is larger than the 50 MB cap. Split the input upstream.
- `Python runtime not available (ENOENT)` → `error`: The host has no Python interpreter. A failed dependency install shows `PythonRunner failed: <message>` instead. Both are host problems, not workflow problems.

Config behaviour in the code:

- `content_base64, file_path`: Not declared in the config schema, but read from the node config first and then from the upstream payload. Usually you map them from the previous node with expressions.
- `format`: Read from the node config only (not from the payload). Forcing the wrong format makes the parser fail.
- `execution`: Only `execution.timeout_ms` is read (fallback 120000 ms). `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail` and `alwaysOutputData` are ignored.

Notes and limits:

- Runs a Python script in a child process. The first run on a worker host creates a virtual environment and installs the script's pinned dependencies (it can take minutes and is not counted in the node timeout); later runs reuse it.
- `file_path` must point to a file on the local disk of the orchestrator host that runs the node; it is not a URL and is not fetched from storage.
- The script is killed after `execution.timeout_ms`; when that key is not set the code uses 120000 ms, not the schema default of 300000.
- The script's JSON answer is capped at 50 MB (52428800 bytes, configurable on the host). Because files travel as base64, large inputs or outputs can hit this cap.
- For MSG, `to` and `cc` are split on `;`, `from` is the sender string and attachment `content_type` is guessed from the name. For EML, addresses are formatted as `Name <email>` and `content_type` comes from the message.
- `received_at` is the message date as text, in the format the parser gives; it is not normalised to ISO 8601.
- Pair it with `flow.split` over `attachments` to process each attachment downstream.

Example node:

```json
{
  "node_id": "node-parse-email",
  "label": "Parse email",
  "operator_slug": "ai.email.parse",
  "operator_version": "1.0.0",
  "config": {
    "content_base64": "{{ $json.content_base64 }}",
    "format": "eml",
    "execution": {
      "timeout_ms": 120000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.email.parse.md

## Generate Embeddings (`ai.embed` 1.0.0)

Status: partial. On success the worker returns no port, so the engine follows `out`, which this node does not declare: an edge drawn from its success port never fires. Until it is fixed, do not chain nodes after its success path.

Converts text into high-dimensional vector embeddings.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string, required): The `id` of a `LlmProviderModel` record configured for embeddings (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend endpoint `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` (operation: embedding). Embedding is sync-only — streaming does not apply. Managed in the webapp at `/cognitive-assets/llm-provider/*`.
- `timeout_ms` (integer): Maximum time to wait for the embedding call to complete. Default 30000.

In expressions (later nodes read its output; use your node's label instead of "Generate Embeddings"):

- `$("Generate Embeddings").item.json.embeddings` (array): Vector(s) representing the input text.
- `$("Generate Embeddings").item.json.raw` (null): returned by the worker, not suggested by the editor.

How it works: Turns one text into an embedding vector through an embedding-capable provider record. Partial: on success it leaves through `out`, which is not a declared port.

1. Takes the text from the upstream payload: `$json.input`, else `$json.text`. Throws `Missing 'input'` when neither is set.
2. Sends one embedding request through the backend with `llm_provider_id`.
3. Returns `{ embeddings, raw }` with no port, so the engine routes it to `out`. `embeddings` is the single vector (array of numbers), or `null` if the backend answer had none.

Ports at runtime:

- `success`: Declared but never emitted. On success the engine follows `out`; an edge drawn from `success` never fires. The data shown is what `out` carries. Data: `{"embeddings":[0.0123,-0.0456,0.0789,0.0012],"raw":null}`
- `error`: No text was found, the input was not a string or the embedding call failed. Data: `{"error":"Missing 'input'"}`

Errors:

- `Missing 'input'` → `error`: The upstream payload has neither `input` nor `text`. A value configured on the node is not used (see config).
- `LlmInvocationClientService.invokeEmbedding: input (string) is required.` → `error`: The text is not a string, for example an array of strings. Only one string per run is supported; use `flow.split` for lists.
- `[AiEmbed] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick a provider record with embedding capability.
- `LLM Invocation Error (embedding): <backend message>` → `error`: The backend rejected the call (unknown provider record, provider without embeddings, provider error). An HTTP failure shows `LLM Invocation Error (embedding): empty response from backend (<transport error>)`.

Config behaviour in the code:

- `input`: Cannot be set on the node: the runtime replaces any configured `input` with the upstream payload. Shape the previous node's output so that `$json.input` or `$json.text` holds the string, e.g. with `data.transform`.
- `timeout_ms`: Passed to the client but not applied to the HTTP request; the platform's default request timeout governs.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- Known defect: the success path returns no port, so the engine uses `out`, which the node does not declare. Do not chain nodes after its success path until it is fixed.
- The input contract allows an array, but only a single string works; the output is one vector, not a list of vectors.
- Embeddings are always synchronous; `invocation_mode` does not apply. `raw` is the provider's raw response when the backend returns it.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-embed-chunk",
  "label": "Embed chunk",
  "operator_slug": "ai.embed",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "wf-llm-provider-xxxx",
    "timeout_ms": 30000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.embed.md

## Enrich Data (`ai.enrich` 1.0.0)

Status: available

Enrich records by adding computed, inferred, or standardized fields using an LLM.

Ports: `success` (default), `partial`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `enrichment_mode` (string, required) one of `categorize`, `standardize`, `infer`, `augment`: Strategy to apply: categorize, standardize, infer missing values, or augment with computed fields.
- `input_fields` (array): Which fields from the input record to read.
- `output_fields` (array, required): Fields to add or compute in the enriched record.
- `knowledge_resource_id` (string): Optional: reference data or lookup tables for enrichment.
- `language` (string): Language of the input data.

In expressions (later nodes read its output; use your node's label instead of "Enrich Data"):

- `$("Enrich Data").item.json.enriched_record` (object): Original record merged with new fields.
- `$("Enrich Data").item.json.added_fields` (array): List of field names successfully added.
- `$("Enrich Data").item.json.confidence_per_field` (object): Confidence score (0-1) for each added field.
- `$("Enrich Data").item.json.enriched_record.company` (string): returned by the worker, not suggested by the editor.
- `$("Enrich Data").item.json.enriched_record.title` (string): returned by the worker, not suggested by the editor.
- `$("Enrich Data").item.json.enriched_record.industry` (string): returned by the worker, not suggested by the editor.
- `$("Enrich Data").item.json.enriched_record.seniority` (string): returned by the worker, not suggested by the editor.
- `$("Enrich Data").item.json.confidence_per_field.industry` (number): returned by the worker, not suggested by the editor.
- `$("Enrich Data").item.json.confidence_per_field.seniority` (number): returned by the worker, not suggested by the editor.

How it works: Adds the requested `output_fields` to a JSON `record` with the model (categorize, standardize, infer or augment) and routes to `success` when every field was added, or `partial` otherwise.

1. Merges the upstream payload with the node config (config wins) and reads `record`, which must be an object; `output_fields` must be non-empty.
2. Keeps only the `input_fields` keys of the record when `input_fields` is set; otherwise sends the whole record, pretty-printed, as the user message.
3. With `knowledge_resource_id`, appends the resource `content` as JSON under `Reference data for lookup:`; a failed fetch is only logged.
4. Sends a mode instruction listing each output field as `- name (type): description` and a strict JSON format; `temperature: 0.1`.
5. Parses the answer as JSON; it must contain `enriched_record`. Routes to `success` when every `output_fields` name is in `added_fields`, else to `partial`.

Ports at runtime:

- `success`: The model reported every requested field in `added_fields`. Data: `{"enriched_record":{"company":"Northwind Logistics","title":"Head of Operations","industry":"Logistics","seniority":"Director"},"added_fields":["industry","seniority"],"confidence_per_field":{"industry":0.93,"seniority":0.81}}`
- `partial`: At least one requested field is missing from `added_fields`. Data: `{"enriched_record":{"company":"Northwind Logistics","title":"Head of Operations","industry":"Logistics"},"added_fields":["industry"],"confidence_per_field":{"industry":0.93}}`
- `error`: The record or output fields are missing, the model call failed or the answer had no `enriched_record`. Data: `{"error":"Model did not return valid enrichment output."}`

Errors:

- `Missing or invalid input record.` → `error`: `record` is absent or not an object.
- `At least one output field must be defined.` → `error`: `output_fields` is empty.
- `Model did not return valid enrichment output.` → `error`: The answer was not JSON or had no `enriched_record`.
- `[AiEnrich] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `record`: Not in the config schema (it is in the input contract), but read from the config first and then from the upstream payload.
- `enrichment_mode`: An unknown value uses the `categorize` instruction.
- `input_fields`: Filters what the model sees, but the model is asked to return the original fields in `enriched_record`; fields you filtered out are not merged back by the code.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- `enriched_record` is whatever the model returns; the code does not merge it with the input record or check field types. The `context` input is ignored.
- The worker returns `raw` next to `data`; the engine keeps only `data` as the node output, so `raw` is not available downstream.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0.1` only takes effect in sync mode.
- The knowledge resource is read from the backend on every run (10 s timeout). A resource whose status is not `active` is used anyway, with a warning in the log.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-enrich-lead",
  "label": "Enrich lead",
  "operator_slug": "ai.enrich",
  "operator_version": "1.0.0",
  "config": {
    "record": "{{ $json.lead }}",
    "enrichment_mode": "augment",
    "input_fields": [
      "company",
      "title"
    ],
    "output_fields": [
      {
        "name": "industry",
        "type": "string",
        "description": "Industry of the company."
      },
      {
        "name": "seniority",
        "type": "string",
        "description": "Seniority implied by the job title."
      }
    ],
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.enrich.md

## Extract Entities (`ai.entity.extract` 1.0.0)

Status: available

Extract named entities from text using LLM-powered recognition.

Ports: `success` (default), `none_found`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `extraction_mode` (string, required) one of `standard`, `custom`, `all`: Standard extracts common types. Custom uses your definitions. All combines both.
- `entity_types` (array): Filter which standard types to extract. Leave empty for all.
- `custom_entities` (array): Define custom entity types with name, description, and examples.
- `knowledge_resource_id` (string): Optional: load custom entity definitions from a Knowledge Resource.
- `language` (string): Language of the input text.
- `deduplicate` (boolean): Merge duplicate entity mentions into unique entries.

In expressions (later nodes read its output; use your node's label instead of "Extract Entities"):

- `$("Extract Entities").item.json.entities` (array): Extracted entities with type, text, and confidence.
- `$("Extract Entities").item.json.entity_counts` (object): Count per entity type.
- `$("Extract Entities").item.json.unique_entities` (object): Deduplicated entities grouped by type.
- `$("Extract Entities").item.json.entity_counts.PERSON` (number): returned by the worker, not suggested by the editor.
- `$("Extract Entities").item.json.entity_counts.EMAIL` (number): returned by the worker, not suggested by the editor.
- `$("Extract Entities").item.json.unique_entities.PERSON` (array): returned by the worker, not suggested by the editor.
- `$("Extract Entities").item.json.unique_entities.EMAIL` (array): returned by the worker, not suggested by the editor.
- `$("Extract Entities").item.json.total` (number): returned by the worker, not suggested by the editor.
- `$("Extract Entities").item.json.unique_total` (number): returned by the worker, not suggested by the editor.

How it works: Extracts named entities of standard and/or custom types from `text` in one model call, filters unknown types and groups duplicate mentions.

1. Merges the upstream payload with the node config (config wins), reads `text` (falling back to `input`) and `context`, and defaults `invocation_mode` to `stream` when it is not set.
2. Builds the type list by `extraction_mode`: `standard` uses PERSON, ORG, LOCATION, DATE, MONEY, EMAIL, PHONE, URL and ID (filtered by `entity_types`); `custom` uses `custom_entities` plus `structured_data.entity_types` of `knowledge_resource_id`; `all` uses both. Fails when the list is empty.
3. Sends a system prompt listing the types and a strict JSON format; the user message is `text`, prefixed by `Context:` when set; `temperature: 0`.
4. Parses the answer as JSON; `entities` must be an array. Drops entities whose type is not in the list (case-insensitive).
5. With `deduplicate` (default true), groups mentions by type and normalised text, counting `mentions` and keeping the highest confidence. Routes to `success` when at least one entity remains, else `none_found`.

Ports at runtime:

- `success`: At least one entity of a configured type was found. Data: `{"entities":[{"text":"Ana Ruiz","type":"PERSON","normalized":"Ana Ruiz","confidence":0.98},{"text":"ana.ruiz@example.com","type":"EMAIL","normalized":"ana.ruiz@example.com","confidence":0.99},{"text":"Ms. Ruiz","type":"PERSON","normalized":"Ana Ruiz","confidence":0.9}],"entity_counts":{"PERSON":2,"EMAIL":1},"unique_entities":{"PERSON":[{"text":"Ana Ruiz","type":"PERSON","normalized":"Ana Ruiz","confidence":0.98,"mentions":2}],"EMAIL":[{"text":"ana.ruiz@example.com","type":"EMAIL","normalized":"ana.ruiz@example.com","confidence":0.99,"mentions":1}]},"total":3,"unique_total":2}`
- `none_found`: The model found no entity of a configured type. Data: `{"entities":[],"entity_counts":{},"unique_entities":{},"total":0,"unique_total":0}`
- `error`: No entity types are configured, the model call failed or the answer had no `entities` array. Data: `{"error":"Model did not return valid entity extraction output."}`

Errors:

- `No entity types defined. Configure standard types, custom entities, or a Knowledge Resource.` → `error`: For example `extraction_mode: "custom"` without `custom_entities` and without a resource, or an `entity_types` filter that matches no standard type.
- `Model did not return valid entity extraction output.` → `error`: The answer was not JSON or `entities` was not an array.
- `[AiEntityExtract] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `invocation_mode`: Defaults to `stream` in code, not `sync` as the schema says, so long texts do not hit the sync request timeout. Set `sync` explicitly to opt out.
- `knowledge_resource_id`: Read only when `extraction_mode` is `custom` or `all`; a failed fetch is only logged.
- `deduplicate`: With `false`, `unique_entities` is `null` and `unique_total` is 0; `entities` always keeps every mention.
- `text, context`: Not in the config schema (it is in the input contract), but read from the config first and then from the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- When `text` is empty, the worker falls back to `input`, which at runtime is always the whole upstream payload object. The missing-text check therefore never fires and the object is sent to the model as the message. Always map `text` explicitly.
- Because stream mode is the default, `temperature: 0` is usually not applied and `raw` is not available.
- The worker returns `raw` next to `data`; the engine keeps only `data` as the node output, so `raw` is not available downstream.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- The knowledge resource is read from the backend on every run (10 s timeout). A resource whose status is not `active` is used anyway, with a warning in the log.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-extract-contacts",
  "label": "Extract contacts",
  "operator_slug": "ai.entity.extract",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.body }}",
    "extraction_mode": "standard",
    "entity_types": [
      "PERSON",
      "EMAIL",
      "PHONE"
    ],
    "deduplicate": true,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "stream",
    "timeout_ms": 120000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.entity.extract.md

## Extract Data (`ai.extract` 1.0.0)

Status: partial. On success the worker returns no port, so the engine follows `out`, which this node does not declare: an edge drawn from its success port never fires. Until it is fixed, do not chain nodes after its success path.

Extracts structured data (JSON) from unstructured text using an LLM.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `schema` (string, required): JSON Schema object defining the structure to extract.

In expressions (later nodes read its output; use your node's label instead of "Extract Data"):

- `$("Extract Data").item.json.data` (object): The extracted JSON object. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Extract Data").item.json.customer_name` (string): returned by the worker, not suggested by the editor.
- `$("Extract Data").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Extract Data").item.json.amount` (number): returned by the worker, not suggested by the editor.
- `$("Extract Data").item.json.currency` (string): returned by the worker, not suggested by the editor.

How it works: Sends the whole upstream payload to the model with your `schema` and returns the JSON object the model extracts. Partial: on success it leaves through `out`, which is not a declared port.

1. Reads `schema` (or `structure`) from the node config; throws `Missing 'schema'` when empty.
2. Takes the input as the whole upstream payload object, serialised with `JSON.stringify`.
3. Sends a system prompt that embeds `schema` and asks for JSON only, with the serialised payload as the user message, at `temperature: 0`.
4. Removes code fences and parses the answer with strict `JSON.parse` (no partial recovery). The parsed value becomes the node output on `out`.

Ports at runtime:

- `success`: Declared but never emitted. On success the engine follows `out`; an edge drawn from `success` never fires. The data shown is what `out` carries. Data: `{"customer_name":"Ana Ruiz","order_id":"4521","amount":129.9,"currency":"USD"}`
- `error`: `schema` is missing, the model call failed or the answer was not valid JSON. Data: `{"error":"LLM output was not valid JSON"}`

Errors:

- `Missing 'schema'` → `error`: Neither `schema` nor `structure` is set.
- `LLM output was not valid JSON` → `error`: The answer had text around the JSON or was malformed. Tighten the schema description or use `ai.legal.extract.structured-multi-pass`, which retries with corrections.
- `[AiExtract] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `model_id`: The schema lists `model_id` as required, but the worker never reads it; the provider comes from `llm_provider_id`. It appears in the example only to satisfy schema validation.
- `schema`: Inserted into the prompt as text. Store it as a string (a JSON Schema or a plain description); an object would be inserted as `[object Object]`. `structure` is an undeclared alias.
- `input`: Cannot be set on the node: the runtime replaces it with the upstream payload, so the model always receives the whole previous output. Trim that output upstream (e.g. with `data.transform`) to control what is sent.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- Known defect: the success path returns no port, so the engine uses `out`, which the node does not declare. Do not chain nodes after its success path until it is fixed.
- The output is the extracted object itself (not wrapped in `data`), and `raw` is dropped. The result is not validated against `schema`.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-extract-order",
  "label": "Extract order",
  "operator_slug": "ai.extract",
  "operator_version": "1.0.0",
  "config": {
    "model_id": "wf-llm-provider-xxxx",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "schema": "{\"type\":\"object\",\"properties\":{\"customer_name\":{\"type\":\"string\"},\"order_id\":{\"type\":\"string\"},\"amount\":{\"type\":\"number\"},\"currency\":{\"type\":\"string\"}}}",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.extract.md

## Generate Text (`ai.generate` 1.0.0)

Status: available

Leverages Large Language Models (LLMs) to generate natural language content.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `temperature` (number): Controls randomness. 0 = Deterministic, 1+ = Creative.

In expressions (later nodes read its output; use your node's label instead of "Generate Text"):

- `$("Generate Text").item.json.content` (string): Generated text.
- `$("Generate Text").item.json.usage` (object): Token usage statistics. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Generate Text").item.json.raw` (null): returned by the worker, not suggested by the editor.
- `$("Generate Text").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Sends `prompt` (and an optional `system_prompt`) to the model and returns the generated text as `content`.

1. Merges the upstream payload with the node config (config wins) and reads `prompt`, `system_prompt` and `temperature` (default 0.7). Throws `Missing 'prompt' parameter` when `prompt` is empty.
2. Builds the messages: a system message when `system_prompt` is set, then `prompt` as the user message.
3. Calls the model and returns the answer text unchanged as `content`, routing to `success`.

Ports at runtime:

- `success`: The model answered (an empty answer is still a success). Data: `{"content":"Thanks for reaching out. Your order ships tomorrow and should arrive within three business days.","raw":null,"port":"success"}`
- `error`: `prompt` is missing or the model call failed. Data: `{"error":"Missing 'prompt' parameter"}`

Errors:

- `Missing 'prompt' parameter` → `error`: No `prompt` in the config or the upstream payload.
- `[AiGenerate] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `model_id`: The schema lists `model_id` as required, but the worker never reads it; the provider comes from `llm_provider_id`. It appears in the example only to satisfy schema validation.
- `prompt, system_prompt`: Not in the config schema (it is in the input contract), but read from the config first and then from the upstream payload.
- `history`: Listed in the input contract but ignored: only `system_prompt` and `prompt` are sent.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- Token usage is not returned, although the output contract lists `usage`.
- The worker returns its fields at the top level instead of inside `data`, so the engine stores the whole return value as the node output: `port` and `raw` appear in `$json` next to the result fields.
- `raw` is the provider's raw response in sync mode and `null` in stream mode.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so `temperature` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-draft-answer",
  "label": "Draft answer",
  "operator_slug": "ai.generate",
  "operator_version": "1.0.0",
  "config": {
    "model_id": "wf-llm-provider-xxxx",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "system_prompt": "You are a concise customer support agent.",
    "prompt": "Answer this customer message: {{ $json.body }}",
    "temperature": 0.3,
    "invocation_mode": "stream",
    "timeout_ms": 60000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.generate.md

## HTML Text Extraction (`ai.html.extract.text` 1.0.0)

Status: available

Extracts the main readable content from HTML or XHTML documents using trafilatura with content-boundary detection.

Ports: `extracted` (default), `empty`, `error`

Config:

- `favor_precision` (boolean): Trade recall for precision. Turn off if content is getting truncated.

In expressions (later nodes read its output; use your node's label instead of "HTML Text Extraction"):

- `$("HTML Text Extraction").item.json.text` (string)
- `$("HTML Text Extraction").item.json.chars` (number)
- `$("HTML Text Extraction").item.json.empty` (boolean)
- `$("HTML Text Extraction").item.json.method` (string)
- `$("HTML Text Extraction").item.json.metadata` (object)
- `$("HTML Text Extraction").item.json.metadata.input_chars` (number): returned by the worker, not suggested by the editor.

How it works: Extracts the main readable text of an HTML document with trafilatura, dropping navigation, scripts, comments and other boilerplate; tables are kept.

1. Reads `content` (raw HTML string), `content_base64` and `file_path` from the node config, falling back to the upstream payload; fails on `error` when all three are missing.
2. Uses the first source present in this order: `content`, `content_base64` (decoded as UTF-8), `file_path`.
3. Runs trafilatura with comments excluded, tables included, no formatting and `favor_precision` from the config (default `true`).
4. Routes to `empty` when no text was extracted, otherwise to `extracted`.

Ports at runtime:

- `extracted`: Main text was found. Data: `{"text":"Release notes\nThe new version adds export to CSV.","chars":48,"empty":false,"method":"trafilatura","metadata":{"input_chars":18342}}`
- `empty`: trafilatura found no main content (very short pages, pages that are mostly navigation). Data: `{"text":"","chars":0,"empty":true,"method":"trafilatura","metadata":{"input_chars":412}}`
- `error`: No input was given or the script failed. Data: `{"error":"content, content_base64, or file_path is required.","stderr":""}`

Errors:

- `content, content_base64, or file_path is required.` → `error`: None of the three sources was found in the config or the upstream payload.
- `Either content, content_base64, or file_path is required` → `error`: Raised by the script when only `file_path` was given and the file does not exist on the host.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded the node timeout. Raise `execution.timeout_ms` or send a smaller file.
- `Python stdout exceeded MAX_STDOUT_BYTES (52428800 bytes)` → `error`: The result (text or base64 files) is larger than the 50 MB cap. Split the input upstream.
- `Python runtime not available (ENOENT)` → `error`: The host has no Python interpreter. A failed dependency install shows `PythonRunner failed: <message>` instead. Both are host problems, not workflow problems.

Config behaviour in the code:

- `content, content_base64, file_path`: Not declared in the config schema, but read from the node config first and then from the upstream payload. Usually you map them from the previous node with expressions.
- `favor_precision`: Only `false` turns it off; any other value, including a missing key, keeps precision mode. Turn it off when real content is being cut.
- `execution`: Only `execution.timeout_ms` is read (fallback 60000 ms). `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail` and `alwaysOutputData` are ignored.

Notes and limits:

- Runs a Python script in a child process. The first run on a worker host creates a virtual environment and installs the script's pinned dependencies (it can take minutes and is not counted in the node timeout); later runs reuse it.
- `file_path` must point to a file on the local disk of the orchestrator host that runs the node; it is not a URL and is not fetched from storage.
- The script is killed after `execution.timeout_ms`; when that key is not set the code uses 60000 ms, not the schema default of 300000.
- The node does not fetch URLs; give it HTML that an upstream node already downloaded.

Example node:

```json
{
  "node_id": "node-clean-page",
  "label": "Clean page",
  "operator_slug": "ai.html.extract.text",
  "operator_version": "1.0.0",
  "config": {
    "content": "{{ $json.body }}",
    "favor_precision": true,
    "execution": {
      "timeout_ms": 60000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.html.extract.text.md

## Detect Intent (`ai.intent` 1.0.0)

Status: available

Detects user intent from text input and extracts relevant parameters for downstream routing.

Ports: `detected` (default), `unknown`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `intents` (array): Define the intents to detect. Each needs a name and description.
- `allow_multiple` (boolean): Allow detecting multiple intents in a single input.
- `confidence_threshold` (number): Flag as needs_review when confidence falls below this threshold.
- `knowledge_resource_id` (string): Load intent catalog from a Knowledge Resource instead of inline config.
- `language` (string): Output language code (e.g., "en", "es").

In expressions (later nodes read its output; use your node's label instead of "Detect Intent"):

- `$("Detect Intent").item.json.primary_intent` (string): The detected primary intent name or "unknown".
- `$("Detect Intent").item.json.confidence` (number): Confidence score (0-1) for the primary intent.
- `$("Detect Intent").item.json.all_intents` (array): Probability distribution across all catalog intents.
- `$("Detect Intent").item.json.parameters` (object): Extracted key-value parameters relevant to the intent.
- `$("Detect Intent").item.json.routing_hint` (string): Suggested next action or routing target.
- `$("Detect Intent").item.json.needs_review` (boolean): True when confidence is below the threshold.
- `$("Detect Intent").item.json.parameters.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Detect Intent").item.json.raw` (null): returned by the worker, not suggested by the editor.
- `$("Detect Intent").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Detects the user's intent in `text` against an intent catalog (inline and/or from a knowledge resource) and routes to `detected` or `unknown`, with extracted parameters.

1. Merges the upstream payload with the node config (config wins) and reads `text`, `context` and `channel`; throws `Missing 'text'` when `text` is empty.
2. Collects intents from `intents` (items need `name`) and adds those in `content.structured_data.intents` of `knowledge_resource_id` whose name is not already present (case-insensitive). Fails when none remain.
3. Sends a classifier system prompt with the catalog, the threshold and a strict JSON format; the user message joins `Channel:`, `Context:` and `text`; `temperature: 0`.
4. Parses the answer as JSON. `primary_intent` is matched case-insensitively to the catalog; any other value becomes `unknown`. Every catalog intent missing from `all_intents` is added with confidence 0.
5. `needs_review` is the model's value or, when missing, `confidence < confidence_threshold`. Routes to `detected` unless the intent is `unknown`.

Ports at runtime:

- `detected`: The primary intent is a catalog intent, whatever its confidence. Check `needs_review` for low confidence. Data: `{"primary_intent":"track_order","confidence":0.92,"all_intents":[{"intent":"track_order","confidence":0.92},{"intent":"cancel_order","confidence":0.05},{"intent":"refund","confidence":0.03}],"parameters":{"order_id":"4521"},"routing_hint":"order-status-flow","needs_review":false,"raw":null,"port":"detected"}`
- `unknown`: The model answered `unknown`, no intent, or a name outside the catalog. Data: `{"primary_intent":"unknown","confidence":0.2,"all_intents":[{"intent":"track_order","confidence":0.1},{"intent":"cancel_order","confidence":0.05},{"intent":"refund","confidence":0.05}],"parameters":{},"routing_hint":null,"needs_review":true,"raw":null,"port":"unknown"}`
- `error`: `text` or the catalog is missing, the model call failed or the answer was not JSON. Data: `{"error":"Model did not return valid JSON output"}`

Errors:

- `Missing 'text'` → `error`: No `text` in the config or the upstream payload.
- `No intents found. Provide intents in the config or link a Knowledge Resource with an intent catalog.` → `error`: Neither `intents` nor the resource provides an intent with a `name`. If there are no inline intents and the resource fetch fails, that fetch error is returned instead.
- `Model did not return valid JSON output` → `error`: The answer could not be parsed as a JSON object.
- `[AiIntent] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `confidence_threshold`: Does not change the port: a low-confidence catalog intent still goes to `detected`. It only sets `needs_review` when the model omits it.
- `text, context, channel`: Not in the config schema (it is in the input contract), but read from the config first and then from the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- The model is asked for `reasoning`, but it is not returned. `parameters` is passed through from the model as an object.
- The worker returns its fields at the top level instead of inside `data`, so the engine stores the whole return value as the node output: `port` and `raw` appear in `$json` next to the result fields.
- `raw` is the provider's raw response in sync mode and `null` in stream mode.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- The knowledge resource is read from the backend on every run (10 s timeout). A resource whose status is not `active` is used anyway, with a warning in the log.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-detect-intent",
  "label": "Detect intent",
  "operator_slug": "ai.intent",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.message }}",
    "channel": "chat",
    "intents": [
      {
        "name": "track_order",
        "description": "The user wants to know where an order is",
        "examples": "where is my order, tracking number"
      },
      {
        "name": "cancel_order",
        "description": "The user wants to cancel an order"
      },
      {
        "name": "refund",
        "description": "The user asks for money back"
      }
    ],
    "allow_multiple": false,
    "confidence_threshold": 0.7,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.intent.md

## Extract Key Phrases (`ai.keyphrases` 1.0.0)

Status: available

Extracts the most important phrases, terms, and concepts from text with relevance scoring.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `max_phrases` (number): Maximum number of key phrases to extract.
- `include_scores` (boolean): Include relevance scores for each phrase.
- `language` (string): Language of the input text.

In expressions (later nodes read its output; use your node's label instead of "Extract Key Phrases"):

- `$("Extract Key Phrases").item.json.phrases` (array): Extracted phrases with relevance score and optional category.
- `$("Extract Key Phrases").item.json.top_phrase` (string): The most important phrase.

How it works: Asks the model for the most important key phrases of `text`, each with relevance and category, and returns them with the top phrase.

1. Merges the upstream payload with the node config (config wins) and reads `text` (falling back to `input`).
2. Sends a system prompt asking for the top `max_phrases` phrases (default 10) in `language`, scored when `include_scores` is not `false`, as strict JSON; `text` is the user message; `temperature: 0`.
3. Parses the answer as JSON; `phrases` must be an array. `top_phrase` is the model's value or, when missing, the first phrase. Routes to `success`.

Ports at runtime:

- `success`: The model returned a `phrases` array. Data: `{"phrases":[{"phrase":"late delivery","relevance":0.95,"category":"topic"},{"phrase":"refund request","relevance":0.88,"category":"action"},{"phrase":"Northwind Logistics","relevance":0.7,"category":"entity"}],"top_phrase":"late delivery"}`
- `error`: The model call failed or the answer had no `phrases` array. Data: `{"error":"Model did not return valid key phrase extraction output."}`

Errors:

- `Model did not return valid key phrase extraction output.` → `error`: The answer was not JSON or `phrases` was not an array.
- `[AiKeyphrases] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `max_phrases`: Only written into the prompt; the code does not cut the list, so the model may return more or fewer phrases.
- `text`: Not in the config schema (it is in the input contract), but read from the config first and then from the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- When `text` is empty, the worker falls back to `input`, which at runtime is always the whole upstream payload object. The missing-text check therefore never fires and the object is sent to the model as the message. Always map `text` explicitly.
- Phrases are passed through as the model returns them; their order, `relevance` and `category` are not validated.
- The worker returns `raw` next to `data`; the engine keeps only `data` as the node output, so `raw` is not available downstream.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-key-phrases",
  "label": "Key phrases",
  "operator_slug": "ai.keyphrases",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.body }}",
    "max_phrases": 5,
    "include_scores": true,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.keyphrases.md

## Detect Language (`ai.language` 1.0.0)

Status: available

Detects the language or languages present in a text with confidence scores.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.

In expressions (later nodes read its output; use your node's label instead of "Detect Language"):

- `$("Detect Language").item.json.primary_language` (string): Full name of the detected language.
- `$("Detect Language").item.json.primary_language_code` (string): ISO 639-1 code of the primary language.
- `$("Detect Language").item.json.confidence` (number): Confidence score (0-1) for the primary language.
- `$("Detect Language").item.json.all_languages` (array): All detected languages with codes, confidence, and percentage.
- `$("Detect Language").item.json.is_multilingual` (boolean): True if multiple languages were detected.

How it works: Asks the model which language(s) `text` is written in and returns the primary language with its ISO 639-1 code, confidence and the share of each language.

1. Merges the upstream payload with the node config (config wins) and reads `text` (falling back to `input`).
2. Sends a fixed system prompt asking for strict JSON with ISO 639-1 codes; `text` is the user message; `temperature: 0`.
3. Parses the answer as JSON; it must contain `primary_language`. Returns the fields as given by the model (`all_languages` defaults to `[]`, `is_multilingual` to `false`) and routes to `success`.

Ports at runtime:

- `success`: The model returned a `primary_language`. Data: `{"primary_language":"Spanish","primary_language_code":"es","confidence":0.97,"all_languages":[{"language":"Spanish","code":"es","confidence":0.97,"percentage":90},{"language":"English","code":"en","confidence":0.85,"percentage":10}],"is_multilingual":true}`
- `error`: The model call failed or the answer had no `primary_language`. Data: `{"error":"Model did not return valid language detection output."}`

Errors:

- `Model did not return valid language detection output.` → `error`: The answer was not JSON or had no `primary_language`.
- `[AiLanguage] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `text`: Not in the config schema (it is in the input contract), but read from the config first and then from the upstream payload.
- `timeout_ms`: Stream mode only: idle timeout between chunks, default 600000. In sync mode it is not applied to the request.
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- When `text` is empty, the worker falls back to `input`, which at runtime is always the whole upstream payload object. The missing-text check therefore never fires and the object is sent to the model as the message. Always map `text` explicitly.
- The whole text is sent to the model. For a cheap, model-free detection on extracted documents, `ai.multimodal.extract.text.cascade-pipeline` already reports `metadata.language`.
- The worker returns `raw` next to `data`; the engine keeps only `data` as the node output, so `raw` is not available downstream.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- `timeout_ms` only takes effect in stream mode, as the idle time allowed between chunks (default 600000). In sync mode the value is logged but not applied to the HTTP request, so the platform's default request timeout governs.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- No automatic retries: the engine does not honour `execution.retryOnFail`, `maxTries` or `waitBetweenTries` for this node; a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-detect-language",
  "label": "Detect language",
  "operator_slug": "ai.language",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.body }}",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "sync"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.language.md

## Structured Multi-Pass Extraction (`ai.legal.extract.structured-multi-pass` 1.0.0)

Status: available

Extract a declared set of fields from a document and, for EVERY field, return value + self-assessed confidence + textual provenance, with schema validation and retry.

Ports: `extracted` (default), `low_confidence`, `error`

Config:

- `llm_provider_id` (string, required): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or the SSE stream endpoint for stream mode. Use a high-quality reasoning model for complex legal documents.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (recommended for long documents where a pass may run >30s). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for each LLM call (including retries). Default 30000 for sync, 600000 for stream.
- `pass_label` (string): Human-readable identifier for this extraction pass (e.g. `identification`, `procedural-timeline`). Stamped into each field's provenance so downstream merge/scoring nodes can tell which pass produced each value.
- `field_schema` (array, required): The fields this pass must extract. Each item declares one field. This is the contract the LLM is instructed to fill and the result is validated against.
- `system_instructions` (string): Domain doctrine and rules for this pass (taxonomies, regime rules, detection guidance). Embedded verbatim into the system prompt. This is where extraction knowledge lives instead of a RAG node.
- `prompt_template_id` (string): Optional `CognitiveInfrastructurePromptTemplateModel.id`. When set, its `system_instructions` are prepended to the inline `system_instructions`. Non-fatal: if the template cannot be resolved, the inline instructions are used.
- `confidence_threshold` (number): Fields with self-assessed confidence below this value are flagged and route output to `low_confidence`.
- `max_retries` (number): How many times to re-invoke the model with a correction message when schema validation fails or JSON is unparseable.
- `language` (string): Language of the document and the response.

In expressions (later nodes read its output; use your node's label instead of "Structured Multi-Pass Extraction"):

- `$("Structured Multi-Pass Extraction").item.json.fields` (object): Per-field result: `{ value, confidence, provenance: { pass, source } }` keyed by field name.
- `$("Structured Multi-Pass Extraction").item.json.pass_label` (string): The pass that produced these fields.
- `$("Structured Multi-Pass Extraction").item.json.overall_confidence` (number): Mean self-assessed confidence across declared fields.
- `$("Structured Multi-Pass Extraction").item.json.low_confidence_fields` (array): Field names with confidence below the threshold.
- `$("Structured Multi-Pass Extraction").item.json.validation` (object): Schema validation result `{ valid, errors[] }`.
- `$("Structured Multi-Pass Extraction").item.json.field_count` (number): Number of declared fields in this pass.
- `$("Structured Multi-Pass Extraction").item.json.fields.case_number` (object): returned by the worker, not suggested by the editor.
- `$("Structured Multi-Pass Extraction").item.json.fields.ruling_date` (object): returned by the worker, not suggested by the editor.
- `$("Structured Multi-Pass Extraction").item.json.fields.awarded_amount` (object): returned by the worker, not suggested by the editor.
- `$("Structured Multi-Pass Extraction").item.json.validation.valid` (boolean): returned by the worker, not suggested by the editor.
- `$("Structured Multi-Pass Extraction").item.json.validation.errors` (array): returned by the worker, not suggested by the editor.

How it works: Extracts a declared set of fields from a document with the model, returning value, self-assessed confidence and a provenance quote per field; validates types, required fields and allowed values, and retries with a correction message.

1. Merges the upstream payload with the node config (config wins). `text` (or `input`) must be a non-empty string and `field_schema` must hold at least one item with a `name`; otherwise it returns `error`.
2. Builds the instructions from `system_instructions`; with `prompt_template_id`, the template's `system_instructions` (or `template_body`) is put before them. A missing template is only logged.
3. Sends a system prompt listing every field with type, required flag, `strong_signals`, `do_not_confuse_with` and allowed values, and asks for `{ fields: { <name>: { value, confidence, provenance } } }`. The user message is `# DOCUMENT` + `text`, preceded by up to 8000 characters of the JSON `context` from prior passes; `temperature: 0`.
4. Normalises each declared field: confidence clamped to 0–1, provenance cut to 200 characters as `{ pass, source }`. A bare value gets confidence 0.5 (0 when null); a missing field becomes `null` with confidence 0. Undeclared keys are dropped.
5. Validates required fields, types (`number`, `boolean`, `array`, `object`; `string` and `date` always pass) and `enum`. On invalid JSON or validation errors it calls the model again with the errors as a correction message, up to `max_retries` extra times (default 1).
6. Averages field confidence into `overall_confidence`, lists fields below `confidence_threshold`, and routes to `low_confidence` when validation failed or any field is below the threshold, else to `extracted`.

Ports at runtime:

- `extracted`: Validation passed and every field is at or above `confidence_threshold`. Data: `{"fields":{"case_number":{"value":"2025-00418","confidence":0.96,"provenance":{"pass":"identification","source":"Case No. 2025-00418"}},"ruling_date":{"value":"2026-03-14","confidence":0.9,"provenance":{"pass":"identification","source":"Issued on 14 March 2026"}},"awarded_amount":{"value":18500,"confidence":0.82,"provenance":{"pass":"identification","source":"orders payment of 18,500"}}},"pass_label":"identification","overall_confidence":0.8933333333333332,"low_confidence_fields":[],"validation":{"valid":true,"errors":[]},"field_count":3}`
- `low_confidence`: Some field is below the threshold, or validation still failed after the retries. The last parsed fields are returned so a reviewer can complete them. Data: `{"fields":{"case_number":{"value":"2025-00418","confidence":0.96,"provenance":{"pass":"identification","source":"Case No. 2025-00418"}},"ruling_date":{"value":null,"confidence":0,"provenance":{"pass":"identification","source":null}}},"pass_label":"identification","overall_confidence":0.48,"low_confidence_fields":["ruling_date"],"validation":{"valid":false,"errors":["Missing required field: ruling_date"]},"field_count":2}`
- `error`: No text, no field schema, every attempt returned unparseable JSON, or a model call failed. Data: `{"error":"Extraction produced no usable fields.","validation":{"valid":false,"errors":["LLM did not return parseable JSON"]}}`

Errors:

- `Missing 'text' to extract from.` → `error`: `text` is empty or not a string (the upstream payload object is not accepted as text here).
- `No field schema provided. Set 'field_schema' (array of field definitions).` → `error`: `field_schema` is not an array or has no item with a `name`.
- `Extraction produced no usable fields.` → `error`: Every attempt returned text that could not be parsed as JSON; `data.validation` holds the last error.
- `[LegalExtractStructuredMultipass] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). The legacy 'model_id' alias is no longer supported — update the node config to use 'llm_provider_id'.` → `error`: `llm_provider_id` is empty or not a string. Pick an LLM provider record with chat capability.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call: unknown or inactive provider record, provider error, quota or content filter. Check the provider record and the backend logs.
- `LLM Invocation Error: empty response from backend (<transport error>)` → `error`: Sync mode: the HTTP call to the backend failed (network error, non-2xx status or timeout). Long prompts often hit the request timeout; switch to `invocation_mode: "stream"`.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: Stream mode: no chunk arrived within `timeout_ms`. A failed stream request shows `RemoteApiService.stream: HTTP <status> — <body>` instead.

Config behaviour in the code:

- `field_schema`: Each item: `name` (required), `type` (default `string`), `description`, `required` (only `true` counts), `strong_signals`, `do_not_confuse_with`, `enum`. `enum` is compared with strict equality.
- `max_retries`: Extra attempts after the first (default 1, so up to 2 model calls). Each retry resends the document with only the latest correction, not the previous answer.
- `prompt_template_id`: Fetched from the backend with a 10 s timeout; if it is missing or the fetch fails, only `system_instructions` is used.
- `text, context`: Not in the config schema, but read from the config first and then from the upstream payload. `context` must be an object; it is sent as JSON, cut to 8000 characters.
- `timeout_ms`: Applies to each model call separately, and only in stream mode (idle timeout between chunks).
- `execution`: Declared but ignored: neither the worker nor the engine reads `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail`, `alwaysOutputData` or `timeout_ms` from this block.

Notes and limits:

- Chain several passes by giving each its own `pass_label` and `field_schema`, and pass earlier results as `context`; `provenance.pass` records which pass produced each value.
- Confidence and provenance are the model's own claims; the code does not check that the quote exists in the document.
- `language` defaults to `es` and only sets the response language line.
- The model call goes through the Sommatic AI backend, which resolves the provider record named by `llm_provider_id` (endpoint, credentials, deployment); the orchestrator never holds provider keys. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it as server-sent events and joins the chunks.
- In stream mode the backend endpoint does not apply sampling settings, so the fixed `temperature: 0` only takes effect in sync mode.
- Validation retries are the only retries: a failed model call (network, provider) is not retried and goes to `error`.

Example node:

```json
{
  "node_id": "node-extract-ruling",
  "label": "Extract ruling data",
  "operator_slug": "ai.legal.extract.structured-multi-pass",
  "operator_version": "1.0.0",
  "config": {
    "text": "{{ $json.text }}",
    "pass_label": "identification",
    "field_schema": [
      {
        "name": "case_number",
        "type": "string",
        "required": true,
        "description": "Case reference number.",
        "strong_signals": "Case No., file number"
      },
      {
        "name": "ruling_date",
        "type": "date",
        "required": true,
        "description": "Date the ruling was issued."
      },
      {
        "name": "awarded_amount",
        "type": "number",
        "description": "Total amount ordered to be paid.",
        "do_not_confuse_with": "amounts claimed by the parties"
      }
    ],
    "system_instructions": "Read amounts as plain numbers without thousands separators.",
    "confidence_threshold": 0.7,
    "max_retries": 1,
    "language": "en",
    "llm_provider_id": "wf-llm-provider-xxxx",
    "invocation_mode": "stream",
    "timeout_ms": 120000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.legal.extract.structured-multi-pass.md

## Multimodal Text Extraction (`ai.multimodal.extract.text` 1.0.0)

Status: available

Format-agnostic dispatcher that accepts a single file, detects its MIME type, and routes it to the appropriate extractor, returning a unified text output.

Ports: `extracted` (default), `empty`, `error`

In expressions (later nodes read its output; use your node's label instead of "Multimodal Text Extraction"):

- `$("Multimodal Text Extraction").item.json.text` (string)
- `$("Multimodal Text Extraction").item.json.chars` (number)
- `$("Multimodal Text Extraction").item.json.empty` (boolean)
- `$("Multimodal Text Extraction").item.json.method` (string)
- `$("Multimodal Text Extraction").item.json.metadata` (object)
- `$("Multimodal Text Extraction").item.json.metadata.content_type_detected` (string): returned by the worker, not suggested by the editor.
- `$("Multimodal Text Extraction").item.json.metadata.title` (string): returned by the worker, not suggested by the editor.

How it works: Converts one file to Markdown-like text with MarkItDown (PDF text layer, Office files, HTML, CSV, JSON, XML, plain text) and flags results with too little text as `empty`.

1. Reads `content_base64`, `file_path`, `name` and `content_type` from the node config, falling back to the upstream payload; fails on `error` when neither `content_base64` nor `file_path` is present.
2. Uses `file_path` when that file exists on the host; otherwise writes the base64 bytes to a temp file named after `name` (default `input.bin`, unsafe characters replaced by `_`).
3. Records the MIME type: `content_type` if given, otherwise detected from the file bytes. It is reported only; MarkItDown picks the converter from the file itself.
4. Converts the file and trims the text. `empty` is `true` when the text has fewer than 10 letters or digits.
5. Routes to `empty` or `extracted` accordingly.

Ports at runtime:

- `extracted`: The conversion produced at least 10 letters or digits. Data: `{"text":"## Sheet1\n| Region | Total |\n| --- | --- |\n| North | 1200 |","chars":56,"empty":false,"method":"markitdown:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","metadata":{"content_type_detected":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","title":""}}`
- `empty`: The text has fewer than 10 letters or digits: scanned PDFs without a text layer, images, unsupported files. The (possibly short) text is still returned. Data: `{"text":"","chars":0,"empty":true,"method":"markitdown:application/pdf","metadata":{"content_type_detected":"application/pdf","title":""}}`
- `error`: No input was given, MarkItDown failed on the file or the script failed. Data: `{"error":"Python timed out after 180000ms","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the node config nor the upstream payload carries the file. Map `content_base64` (or `file_path`) from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the script when only `file_path` was given and the file does not exist on the host.
- `<parser exception message>` → `error`: The Python parser raised an exception (unsupported or damaged file). The message is passed through as `data.error`, with the script's stderr in `data.stderr`.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded the node timeout. Raise `execution.timeout_ms` or send a smaller file.
- `Python stdout exceeded MAX_STDOUT_BYTES (52428800 bytes)` → `error`: The result (text or base64 files) is larger than the 50 MB cap. Split the input upstream.
- `Python runtime not available (ENOENT)` → `error`: The host has no Python interpreter. A failed dependency install shows `PythonRunner failed: <message>` instead. Both are host problems, not workflow problems.

Config behaviour in the code:

- `content_base64, file_path, name, content_type`: Not declared in the config schema, but read from the node config first and then from the upstream payload. Usually you map them from the previous node with expressions.
- `name`: For base64 input, `name` becomes the temp file name, and its extension is what lets MarkItDown route the file. Without it the file is `input.bin`.
- `execution`: Only `execution.timeout_ms` is read (fallback 180000 ms). `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail` and `alwaysOutputData` are ignored.

Notes and limits:

- Runs a Python script in a child process. The first run on a worker host creates a virtual environment and installs the script's pinned dependencies (it can take minutes and is not counted in the node timeout); later runs reuse it.
- `file_path` must point to a file on the local disk of the orchestrator host that runs the node; it is not a URL and is not fetched from storage.
- The script is killed after `execution.timeout_ms`; when that key is not set the code uses 180000 ms, not the schema default of 300000.
- No OCR engine is configured: scanned PDFs and images do not get their text recognised and usually end on `empty`. Use `ai.multimodal.extract.text.cascade-pipeline` for scanned content.
- One file per run; use `flow.split` upstream to process several files.

Example node:

```json
{
  "node_id": "node-read-attachment",
  "label": "Read attachment",
  "operator_slug": "ai.multimodal.extract.text",
  "operator_version": "1.0.0",
  "config": {
    "content_base64": "{{ $json.content_base64 }}",
    "name": "{{ $json.name }}",
    "execution": {
      "timeout_ms": 180000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.multimodal.extract.text.md

## Multimodal Cascade Text Extraction (`ai.multimodal.extract.text.cascade-pipeline` 1.0.0)

Status: available

Multi-stage text extraction pipeline with quality-driven fallback, adaptive preprocessing, and per-segment error recovery.

Ports: `extracted` (default), `partial`, `empty`, `error`

Config:

- `ocr_lang` (string): Tesseract language for OCR pages (e.g. "spa", "eng", "spa+eng"). Also used as a prior for language detection.
- `ocr_dpi` (integer): Base render DPI for pages that require OCR.
- `ocr_max_dpi` (integer): DPI used to re-render a single low-confidence page during escalation (capped at 450).
- `ocr_preprocess` (string) one of `none`, `auto`, `always`: none = no preprocessing; auto = deskew + Otsu only on low-confidence pages (recommended); always = preprocess every OCR page.
- `ocr_psm` (integer): Page-segmentation mode. 6 = single uniform block (dense single-column text); 3/4 for multi-column layouts.
- `ocr_conf_threshold` (number): Mean word-confidence (0-100) below which a page is escalated (re-render + preprocess).
- `ocr_page_quality_threshold` (number): Per-page quality score (0-1) the embedded text layer must reach to be trusted without OCR.
- `language` (string): Deprecated — use ocr_lang. Kept for backward compatibility.

In expressions (later nodes read its output; use your node's label instead of "Multimodal Cascade Text Extraction"):

- `$("Multimodal Cascade Text Extraction").item.json.text` (string)
- `$("Multimodal Cascade Text Extraction").item.json.chars` (number)
- `$("Multimodal Cascade Text Extraction").item.json.empty` (boolean)
- `$("Multimodal Cascade Text Extraction").item.json.method` (string)
- `$("Multimodal Cascade Text Extraction").item.json.quality_score` (number): 0-1 quality assessment.
- `$("Multimodal Cascade Text Extraction").item.json.metadata` (object): Rich metadata: language, pages/sheets/slides, fallback_reason, etc.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.pages` (number): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.pages_text_layer` (number): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.pages_ocred` (number): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.pages_failed` (number): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.segment_quality` (array): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.fallback_reason` (string): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.ocr_language` (string): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.language` (string): returned by the worker, not suggested by the editor.
- `$("Multimodal Cascade Text Extraction").item.json.metadata.language_confidence` (number): returned by the worker, not suggested by the editor.

How it works: Extracts text from one file with a per-format extractor; PDFs are read page by page, trusting the text layer when its quality is good and running Tesseract OCR on the other pages. Adds a quality score and language detection.

1. Reads `content_base64`, `file_path`, `source_url`, `name`, `content_type` and `download_timeout_ms` from the node config, falling back to the upstream payload. Priority: `content_base64`, then `file_path`, then `source_url`.
2. With only `source_url`, streams a GET download to a temp folder (file named after `name`, or a random name), with `download_timeout_ms` (default 120000). The folder is deleted when the node ends.
3. Detects the MIME type: `content_type` if given, otherwise from the file bytes, then from the extension. Routes to an extractor: PDF, image (PNG, JPEG, TIFF, BMP, WEBP), DOCX, XLSX, PPTX, HTML, or plain text for `text/*` and anything unknown.
4. PDF: for each page, keeps the text layer when it has at least 20 non-space characters and a quality score of at least `ocr_page_quality_threshold`; otherwise renders the page at `ocr_dpi` and runs OCR. With `ocr_preprocess: "auto"`, a page whose mean word confidence is below `ocr_conf_threshold` (or whose quality is below 0.5) is re-rendered at `ocr_max_dpi`, deskewed and binarised, and the better pass is kept. Each page is prefixed with `--- PAGE <n> ---`.
5. Images get OCR with the same escalation rule (without re-rendering). Office, HTML and plain text use their own readers.
6. Scores the final text (0–1, from character entropy, share of letters and digits, and punctuation density) into `quality_score`, and detects the language on the first 2000 characters when the text has at least 20 characters.
7. Routes to `empty` when the text is empty; to `partial` when `metadata.fallback_reason` is set and `quality_score` is below 0.5; otherwise to `extracted`.

Ports at runtime:

- `extracted`: Text was extracted and, if OCR was used, its quality is at least 0.5. Data: `{"text":"--- PAGE 1 ---\nResolution 118 of 2026\n\n--- PAGE 2 ---\nArticle 1. The board approves the budget.","chars":92,"empty":false,"method":"pdf_per_page_cascade","metadata":{"pages":2,"pages_text_layer":1,"pages_ocred":1,"pages_failed":0,"segment_quality":[{"page":1,"source":"text_layer","score":0.912,"mean_conf":null,"dpi_used":null},{"page":2,"source":"ocr","score":0.871,"mean_conf":88.4,"dpi_used":300,"escalated":false}],"fallback_reason":"partial_ocr","ocr_language":"spa","language":"en","language_confidence":0.999},"quality_score":0.884}`
- `partial`: Only for PDFs where at least one page needed OCR (`fallback_reason` is `empty_text_layer` or `partial_ocr`) and the final `quality_score` is below 0.5. Images and other formats never reach this port. Data: `{"text":"--- PAGE 1 ---\nRe5olut1on 1l8 ,, 2O26","chars":36,"empty":false,"method":"pdf_per_page_cascade","metadata":{"pages":1,"pages_text_layer":0,"pages_ocred":1,"pages_failed":0,"segment_quality":[{"page":1,"source":"ocr","score":0.41,"mean_conf":42.7,"dpi_used":400,"escalated":true}],"fallback_reason":"empty_text_layer","ocr_language":"spa","language":"en","language_confidence":0.71},"quality_score":0.43}`
- `empty`: The extractor returned no text. For PDFs this only happens with zero pages, because every page adds its `--- PAGE <n> ---` marker. Data: `{"text":"","chars":0,"empty":true,"method":"image_ocr_tesseract","metadata":{"language":"spa","mean_conf":0,"preprocessed":true},"quality_score":0}`
- `error`: No source was given, the download failed, the file could not be read or the script failed. Data: `{"error":"Request failed with status code 404"}`

Errors:

- `One of `content_base64`, `file_path`, or `source_url` is required.` → `error`: No source was found in the config or the upstream payload.
- `Request failed with status code <status>` → `error`: The `source_url` download answered with a non-2xx status, or timed out (`timeout of <ms>ms exceeded`). Here `data` has only `error`, no `stderr`.
- `Either content_base64 or file_path is required` → `error`: Raised by the script when only `file_path` was given and the file does not exist on the host.
- `<parser exception message>` → `error`: The Python parser raised an exception (damaged Office file or unreadable image; a PDF page that fails is recorded in `segment_quality` with `source: "failed"` instead). The message is passed through as `data.error`, with the script's stderr in `data.stderr`.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded the node timeout. Raise `execution.timeout_ms` or send a smaller file.
- `Python stdout exceeded MAX_STDOUT_BYTES (52428800 bytes)` → `error`: The result (text or base64 files) is larger than the 50 MB cap. Split the input upstream.
- `Python runtime not available (ENOENT)` → `error`: The host has no Python interpreter. A failed dependency install shows `PythonRunner failed: <message>` instead. Both are host problems, not workflow problems.

Config behaviour in the code:

- `content_base64, file_path, source_url, name, content_type, download_timeout_ms`: Not declared in the config schema (they are in the input contract), but read from the node config first and then from the upstream payload.
- `ocr_lang`: Tesseract language code(s), e.g. `spa`, `eng` or `spa+eng`; falls back to `language`, then `spa`. It is not used as a prior by the language detector.
- `ocr_max_dpi`: Capped at 450. The escalation pass renders at the larger of `ocr_max_dpi` and `ocr_dpi`.
- `ocr_preprocess`: `none`: single plain OCR pass. `auto`: escalate only low-confidence pages. `always`: preprocess every OCR page (no escalation pass).
- `execution`: Only `execution.timeout_ms` is read (fallback 300000 ms). `retryOnFail`, `maxTries`, `waitBetweenTries`, `continueOnFail` and `alwaysOutputData` are ignored.

Notes and limits:

- Runs a Python script in a child process. The first run on a worker host creates a virtual environment and installs the script's pinned dependencies (it can take minutes and is not counted in the node timeout); later runs reuse it.
- `file_path` must point to a file on the local disk of the orchestrator host that runs the node; it is not a URL and is not fetched from storage.
- The script is killed after `execution.timeout_ms`; when that key is not set the code uses 300000 ms, not the schema default of 300000.
- The script's JSON answer is capped at 50 MB (52428800 bytes, configurable on the host). Because files travel as base64, large inputs or outputs can hit this cap.
- `source_url` accepts any URL the host can reach, without authentication headers; use a pre-signed or public link. Prefer it over `content_base64` for large files to keep base64 out of the workflow state.
- OCR runs one page at a time on a single thread, so long scanned PDFs take time; raise `execution.timeout_ms` for them. During test runs, per-page progress is reported to the canvas.
- For images, `metadata.language` starts as the OCR language and is replaced by the detected language when the text has at least 20 characters.
- Legacy `.doc`, `.xls` and `.ppt`, and any unrecognised type, are read as plain UTF-8 text, which usually yields garbage with a low `quality_score`.

Example node:

```json
{
  "node_id": "node-ocr-attachment",
  "label": "OCR attachment",
  "operator_slug": "ai.multimodal.extract.text.cascade-pipeline",
  "operator_version": "1.0.0",
  "config": {
    "source_url": "{{ $json.download_url }}",
    "name": "{{ $json.name }}",
    "ocr_lang": "spa+eng",
    "ocr_dpi": 300,
    "ocr_max_dpi": 400,
    "ocr_preprocess": "auto",
    "ocr_psm": 6,
    "ocr_conf_threshold": 60,
    "ocr_page_quality_threshold": 0.5,
    "execution": {
      "timeout_ms": 600000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.multimodal.extract.text.cascade-pipeline.md

## OCR - PDF to Text (`ai.ocr` 1.0.0)

Status: available

Extract text from PDF documents using OCR (Optical Character Recognition).

Ports: `extracted` (default), `empty`, `error`

Config:

- `mode` (string) one of `auto`, `text_extract`, `ocr_only`: Auto tries pdftotext first, falls back to OCR. Text Extract is fast for digital PDFs. OCR Only forces image-based recognition.
- `language` (string): Tesseract language code (e.g., spa, eng, fra, deu, por).
- `dpi` (number): Resolution for PDF-to-image conversion. Higher = better quality but slower.
- `page_range` (string, expression): Optional: process specific pages (e.g., "1-50"). Leave empty for all pages.

In expressions (later nodes read its output; use your node's label instead of "OCR - PDF to Text"):

- `$("OCR - PDF to Text").item.json.text` (string): Extracted text with page markers.
- `$("OCR - PDF to Text").item.json.pages` (number): Total pages processed.
- `$("OCR - PDF to Text").item.json.method` (string): Extraction method used (pdftotext or ocr).
- `$("OCR - PDF to Text").item.json.chars` (number): Total character count.
- `$("OCR - PDF to Text").item.json.empty` (boolean): True when no meaningful text was extracted.

How it works: Extracts text from a PDF or an image. PDFs go through `pdftotext` (Poppler) and/or Tesseract OCR depending on `mode`; images always go through Tesseract.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads `content_base64`, `file_path` and `content_type` from the config first, then from the incoming item. Without `content_base64` or `file_path` it returns `error`; a `file_path` that does not exist returns `File not found: <path>`.
3. Treats the input as an image when `content_type` starts with `image/` or `file_path` ends in .png, .jpg, .jpeg, .tif, .tiff, .bmp or .webp. Images are OCR-ed as a single page, whatever `mode` says.
4. For PDFs: `text_extract` runs `pdftotext -layout`; `ocr_only` renders pages at `dpi` and runs Tesseract with `language`; `auto` runs `pdftotext` and falls back to OCR when the average is 50 characters per page or fewer.
5. PDF text is joined with a `--- PAGE n ---` marker before each page. `method` says which path produced the result: `pdftotext` or `ocr`.
6. Returns `extracted` when `chars > 0` and `empty` is false, otherwise `empty`. Any failure (pdftotext or Python) returns `error` with `{ error }`.

Ports at runtime:

- `extracted`: Text was found. Data: `{"text":"--- PAGE 1 ---\nINVOICE 2026-118\nCustomer: Example Corp\n\n--- PAGE 2 ---\nTotal due: 3,400.00","pages":2,"method":"ocr","chars":90,"empty":false}`
- `empty`: The selected path produced no text. Same shape with `empty: true`. Data: `{"text":"","pages":0,"method":"pdftotext","chars":0,"empty":true}`
- `error`: Missing input, missing file or any extraction failure. Data: `{"error":"pdftotext failed: Command failed: pdftotext -layout …"}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the config nor the incoming item has `content_base64` or `file_path`. Map the file from the previous node.
- `File not found: <file_path>` → `error`: `file_path` does not exist on the orchestrator host.
- `pdftotext failed: <message>` → `error`: Poppler is not installed, the file is not a valid PDF (for example, a base64 image sent without `content_type`), or the run exceeded the timeout.
- `<Tesseract or pdf2image error>` → `error`: Tesseract or the `language` data pack is not installed on the host, or the PDF cannot be rendered.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded `execution.timeout_ms`. Raise it or process fewer pages.

Config behaviour in the code:

- `mode`: Applies to PDFs only. Images are always OCR-ed.
- `page_range`: Only the `N-M` form is applied, both by `pdftotext` and by OCR. Any other value processes all pages.
- `language`: Tesseract language code, default `spa`. It does not affect `pdftotext`.
- `content_type`: Not declared in the config schema; read from the config or the incoming item. Set it (e.g. `image/png`) when you send an image as `content_base64`: without it the bytes are treated as a PDF.
- `execution.timeout_ms`: Default 300000 ms. In `auto` mode it applies separately to `pdftotext` and to the OCR step, so the node can take up to twice the value.
- `content_base64 / file_path`: Not declared in the config schema, but read from the config before the incoming item. Use them to point at a file with an expression, e.g. `{{ $json.attachment.content_base64 }}`.

Notes and limits:

- Requires `pdftotext` (Poppler) and Tesseract with the language data for `language` on the orchestrator host.
- With `pdftotext`, blank pages are dropped and the remaining pages are numbered 1, 2, 3…, so page markers can differ from the real page numbers. `pages` counts non-blank pages.
- OCR output keeps a marker per rendered page, so a scanned PDF where Tesseract reads nothing still goes out through `extracted` with markers only. Image results have no markers.
- For a single engine with no preprocessing, this node is enough; for skewed or noisy scans use `ai.ocr.adaptive`.
- The extraction runs in a Python subprocess. On first use the orchestrator creates a virtual environment and installs the pinned requirements, which can take minutes; later runs reuse it.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-ocr",
  "label": "OCR document",
  "operator_slug": "ai.ocr",
  "operator_version": "1.0.0",
  "config": {
    "mode": "auto",
    "language": "eng",
    "dpi": 300,
    "page_range": "1-10",
    "execution": {
      "timeout_ms": 300000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.ocr.md

## OCR - Adaptive (`ai.ocr.adaptive` 1.0.0)

Status: available

Adaptive multi-engine OCR with intelligent preprocessing, table detection, and confidence scoring.

Ports: `extracted` (default), `empty`, `error`

Config:

- `language` (string): Tesseract language code (e.g., spa, eng, fra, deu, por). EasyOCR uses the same language mapping.
- `dpi` (number): Resolution for PDF-to-image conversion. Higher = better quality but slower.
- `page_range` (string, expression): Optional: process specific pages (e.g., "1-50"). Leave empty for all.
- `enable_table_detection` (boolean): Detect tables using morphological analysis and extract cell-level text.
- `enable_preprocessing` (boolean): Apply image preprocessing: binarization, deskew, noise removal.
- `engines` (array): OCR engines to combine. Confidence voting picks the best per page.

In expressions (later nodes read its output; use your node's label instead of "OCR - Adaptive"):

- `$("OCR - Adaptive").item.json.text` (string): Extracted text with page markers.
- `$("OCR - Adaptive").item.json.pages` (number): Total pages processed.
- `$("OCR - Adaptive").item.json.method` (string): Extraction method identifier (adaptive_multi_engine).
- `$("OCR - Adaptive").item.json.chars` (number): Total character count.
- `$("OCR - Adaptive").item.json.empty` (boolean): True when no meaningful text was extracted.
- `$("OCR - Adaptive").item.json.confidence_per_page` (array): Confidence score (0-100) for each page.
- `$("OCR - Adaptive").item.json.tables` (array): Detected tables (when enabled).
- `$("OCR - Adaptive").item.json.processing_stats` (object): Engine wins, avg confidence, preprocessing flag.
- `$("OCR - Adaptive").item.json.processing_stats.pytesseract_wins` (number): returned by the worker, not suggested by the editor.
- `$("OCR - Adaptive").item.json.processing_stats.easyocr_wins` (number): returned by the worker, not suggested by the editor.
- `$("OCR - Adaptive").item.json.processing_stats.avg_confidence` (number): returned by the worker, not suggested by the editor.
- `$("OCR - Adaptive").item.json.processing_stats.preprocessing_applied` (boolean): returned by the worker, not suggested by the editor.

How it works: OCR for scanned PDFs: renders each page, optionally cleans it (binarization, deskew), runs Tesseract and/or EasyOCR, and keeps the text of the engine with the higher confidence for that page. It can also detect ruled tables.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads `content_base64` or `file_path` from the config first, then from the incoming item. If neither is present it returns `error`.
3. Renders the PDF pages in `page_range` at `dpi` (PDF input only; images are not supported).
4. For each page: applies Otsu binarization, deskew (when the angle exceeds 0.5°) and a light cleanup if `enable_preprocessing` is not `false`.
5. Runs the enabled engines one after another on the page and keeps the text of the one with the higher confidence (0–100). Ties keep Tesseract.
6. With `enable_table_detection: true` and Tesseract enabled, finds ruled grids on the original page and reads each cell with Tesseract.
7. Joins the pages with `--- PAGE n ---` markers and returns per-page confidence, tables and engine statistics. Python failures return `error`; `empty: true` or `chars: 0` returns `empty`; anything else `extracted`.

Ports at runtime:

- `extracted`: At least one page was rendered. Check `confidence_per_page`: pages where nothing was read still count. Data: `{"text":"--- PAGE 1 ---\nCERTIFICATE OF DELIVERY\nReceived by: J. Doe\n\n--- PAGE 2 ---\nItem Qty\nPallet 4","pages":2,"method":"adaptive_multi_engine","chars":92,"empty":false,"confidence_per_page":[91.4,78.06],"tables":[{"page":2,"rows":[["Item","Qty"],["Pallet","4"]]}],"processing_stats":{"pytesseract_wins":1,"easyocr_wins":1,"avg_confidence":84.73,"preprocessing_applied":true}}`
- `empty`: No page was rendered. Because every page adds a marker, a document with pages never comes out here. Data: `{"text":"","pages":0,"method":"adaptive_multi_engine","chars":0,"empty":true,"confidence_per_page":[],"tables":[],"processing_stats":{"pytesseract_wins":0,"easyocr_wins":0,"avg_confidence":0,"preprocessing_applied":true}}`
- `error`: The input is missing or the script fails. `data` is `{ error }` or `{ error, stderr }`. Data: `{"error":"At least one engine must be enabled","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the config nor the incoming item has `content_base64` or `file_path`. Map the file from the previous node.
- `At least one engine must be enabled` → `error`: `engines` contains neither `pytesseract` nor `easyocr`. Other names are ignored.
- `<pdf2image, Tesseract or EasyOCR error>` → `error`: The input is not a PDF, Poppler or Tesseract (with the `language` data) is missing on the host, or EasyOCR does not support the language.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded `execution.timeout_ms`. Raise it or process fewer pages.
- `Python runtime not available (ENOENT)` → `error`: No Python interpreter is available on the orchestrator host.

Config behaviour in the code:

- `language`: Tesseract code, default `spa`. For EasyOCR it is mapped (spa→es, eng→en, fra→fr, deu→de, por→pt, ita→it, nld→nl, pol→pl, rus→ru, jpn→ja, chi_sim→ch_sim, chi_tra→ch_tra, kor→ko, ara→ar); other codes are passed unchanged.
- `page_range`: Only the `N-M` form is applied; any other value processes all pages.
- `engines`: Recognized values are `pytesseract` and `easyocr`. With one engine there is no voting.
- `enable_table_detection`: Ignored when `pytesseract` is not among the engines. Only grids drawn with lines are found.
- `execution.timeout_ms`: Timeout of the whole Python run. When unset the code uses 1200000 ms (20 min); the schema shows 300000.
- `content_base64 / file_path`: Not declared in the config schema, but read from the config before the incoming item. Use them to point at a file with an expression, e.g. `{{ $json.attachment.content_base64 }}`.

Notes and limits:

- The engines run sequentially on CPU, not in parallel; with both enabled each page is read twice. Expect seconds per page.
- Tesseract confidence is the mean of its word confidences; EasyOCR confidence is the mean of its detections × 100. EasyOCR joins its detections with spaces, so its text has no line breaks.
- `file_path` is a path on the orchestrator host. `content_base64` wins when both are present.
- The extraction runs in a Python subprocess. On first use the orchestrator creates a virtual environment and installs the pinned requirements, which can take minutes; later runs reuse it.
- The Python result is limited to 50 MB of output; above it the node leaves through `error`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-ocr-adaptive",
  "label": "Adaptive OCR",
  "operator_slug": "ai.ocr.adaptive",
  "operator_version": "1.0.0",
  "config": {
    "language": "eng",
    "dpi": 300,
    "page_range": "1-5",
    "enable_preprocessing": true,
    "enable_table_detection": true,
    "engines": [
      "pytesseract",
      "easyocr"
    ],
    "execution": {
      "timeout_ms": 1200000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.ocr.adaptive.md

## Parse Document (`ai.parse.document` 1.0.0)

Status: available

Parse and extract structured data from documents using an LLM.

Ports: `success` (default), `incomplete`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `document_type` (string, required) one of `invoice`, `receipt`, `resume`, `contract`, `form`, `custom`: Type of document to parse. Determines the extraction schema.
- `extraction_schema` (string): JSON schema defining the fields to extract (used in custom mode).
- `language` (string)
- `knowledge_resource_id` (string): Optional Knowledge Resource with additional extraction context or field definitions.

In expressions (later nodes read its output; use your node's label instead of "Parse Document"):

- `$("Parse Document").item.json.document_type` (string): The document type that was parsed.
- `$("Parse Document").item.json.data` (object): Extracted structured data.
- `$("Parse Document").item.json.completeness_score` (number): Ratio of non-null extracted fields (0-1).
- `$("Parse Document").item.json.missing_fields` (array): List of expected fields that could not be extracted.
- `$("Parse Document").item.json.data.vendor` (string): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.vendor_address` (string): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.invoice_number` (string): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.date` (string): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.due_date` (string): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.line_items` (array): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.subtotal` (number): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.tax` (number): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.total` (number): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.currency` (string): returned by the worker, not suggested by the editor.
- `$("Parse Document").item.json.data.payment_terms` (null): returned by the worker, not suggested by the editor.

How it works: Asks the LLM to fill a fixed template for the chosen document type (invoice, receipt, resume, contract, form) or your own template, from the document `text`. It measures how many top-level fields came back filled and routes by that score.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Picks the template for `document_type` (default `form`); for `custom` it parses `extraction_schema` as JSON.
4. If `knowledge_resource_id` is set, loads its text or structured data as extra extraction context. Input `metadata` is added to the prompt as JSON.
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. Parses the answer as JSON (temperature 0). Counts the template’s top-level keys that are not `null`, missing or an empty array: `completeness_score` = filled / total, rounded to 2 decimals.
7. Routes to `incomplete` when the score is below 0.7, otherwise to `success`.

Ports at runtime:

- `success`: `completeness_score` is 0.7 or higher. Data: `{"document_type":"invoice","data":{"vendor":"Example Supplies Ltd.","vendor_address":"12 Market St, Springfield","invoice_number":"INV-2026-0042","date":"2026-11-02","due_date":"2026-12-02","line_items":[{"description":"Printer paper A4","quantity":10,"unit_price":4.5,"total":45}],"subtotal":45,"tax":8.55,"total":53.55,"currency":"USD","payment_terms":null},"completeness_score":0.91,"missing_fields":["payment_terms"]}`
- `incomplete`: `completeness_score` is below 0.7. Same shape. Data: `{"document_type":"receipt","data":{"merchant":"Corner Café","date":null,"items":[],"subtotal":null,"tax":null,"total":7.2,"payment_method":null},"completeness_score":0.29,"missing_fields":["date","items","subtotal","tax","payment_method"]}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Missing input text for document parsing."}`

Errors:

- `Missing input text for document parsing.` → `error`: The incoming item has no `text`.
- `Missing extraction_schema for custom document type.` → `error`: `document_type` is `custom` but `extraction_schema` is empty.
- `extraction_schema is not valid JSON.` → `error`: `extraction_schema` is a string that does not parse as JSON.
- `Unknown document type: <document_type>` → `error`: `document_type` is not one of the listed values.
- `Model did not return valid document parsing output.` → `error`: The answer did not contain a JSON object. Try a model that follows JSON instructions better.
- `[AiParseDocument] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `extraction_schema`: Used as a template, not as JSON Schema: write the object you want back, with `null` values, e.g. `{"po_number": null, "items": [{"sku": null}]}`. Its top-level keys are the fields counted for completeness. A JSON Schema document would make the model fill `type` and `properties`.
- `knowledge_resource_id`: If the knowledge resource cannot be loaded, the failure is only logged and the node continues without it.
- `language`: Adds a reply-language line to the prompt when it is not `en`. It does not translate field names.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- Completeness only looks at top-level keys. A nested array with an item full of `null` values still counts as filled.
- The 0.7 threshold is fixed in code.
- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-parse-invoice",
  "label": "Parse invoice",
  "operator_slug": "ai.parse.document",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "invocation_mode": "sync",
    "document_type": "invoice",
    "language": "en"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.parse.document.md

## PDF Text Extraction (`ai.pdf.extract.text` 1.0.0)

Status: available

Extracts the embedded text layer from PDF documents using PyMuPDF.

Ports: `extracted` (default), `empty`, `error`

Config:

- `page_range` (string, expression): Optional: process specific pages (e.g., "1-50").

In expressions (later nodes read its output; use your node's label instead of "PDF Text Extraction"):

- `$("PDF Text Extraction").item.json.text` (string)
- `$("PDF Text Extraction").item.json.chars` (number)
- `$("PDF Text Extraction").item.json.empty` (boolean)
- `$("PDF Text Extraction").item.json.method` (string)
- `$("PDF Text Extraction").item.json.metadata` (object)
- `$("PDF Text Extraction").item.json.metadata.total_pages` (number): returned by the worker, not suggested by the editor.
- `$("PDF Text Extraction").item.json.metadata.pages_processed` (number): returned by the worker, not suggested by the editor.
- `$("PDF Text Extraction").item.json.metadata.pages_with_text` (number): returned by the worker, not suggested by the editor.
- `$("PDF Text Extraction").item.json.metadata.has_text_layer` (boolean): returned by the worker, not suggested by the editor.

How it works: Reads the embedded text layer of a PDF with PyMuPDF, page by page, without OCR. A PDF with no text on any page goes out through `empty` so you can route it to OCR.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads `content_base64` or `file_path` from the config first, then from the incoming item. If neither is present it returns `error`.
3. Runs the Python script with `content_base64`, `file_path` and `page_range`; it opens the PDF from the base64 bytes or from the path.
4. Extracts the text of each page in the range and joins the pages with a `--- PAGE n ---` marker before each one.
5. Sets `empty: true` when no page has text, and returns counts in `metadata`.
6. If the script fails it returns `error` with the Python message and stderr. Otherwise `empty: true` goes out through `empty` and any other result through `extracted`.

Ports at runtime:

- `extracted`: At least one page in the range has text. Data: `{"text":"--- PAGE 1 ---\nPurchase order 4471\nTotal: 1,250.00\n\n--- PAGE 2 ---\nTerms and conditions","chars":87,"empty":false,"method":"pymupdf_text_layer","metadata":{"total_pages":2,"pages_processed":2,"pages_with_text":2,"has_text_layer":true}}`
- `empty`: No page in the range has text (typically a scanned PDF). The shape is the same, with `empty: true`; `text` still holds the page markers. Data: `{"text":"--- PAGE 1 ---\n\n\n--- PAGE 2 ---","chars":31,"empty":true,"method":"pymupdf_text_layer","metadata":{"total_pages":2,"pages_processed":2,"pages_with_text":0,"has_text_layer":false}}`
- `error`: The input is missing or the script fails. `data` is `{ error }` or `{ error, stderr }`. Data: `{"error":"Python timed out after 120000ms","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the config nor the incoming item has `content_base64` or `file_path`. Map the file from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the Python script when `file_path` does not exist on the orchestrator host. Data also carries `stderr`.
- `<exception message from the Python library>` → `error`: The file could not be read as a PDF (corrupt, encrypted or another format). `data.stderr` has the details.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded `execution.timeout_ms`. Raise it or process fewer pages.
- `Python runtime not available (ENOENT)` → `error`: No Python interpreter is available on the orchestrator host.

Config behaviour in the code:

- `page_range`: Only the `N-M` form is applied (1-based, inclusive; the end is clamped to the last page). Any other value, such as `7` or `1,5,10-20`, processes all pages.
- `execution.timeout_ms`: Timeout of the Python subprocess. When unset the code uses 120000 ms (the schema shows 300000 as the default).
- `content_base64 / file_path`: Not declared in the config schema, but read from the config before the incoming item. Use them to point at a file with an expression, e.g. `{{ $json.attachment.content_base64 }}`.

Notes and limits:

- No OCR: scanned or image-only pages produce no text. Route `empty` to `ai.ocr` or `ai.ocr.adaptive`.
- `chars` counts the whole `text`, page markers included.
- The description mentions document metadata (title, author, producer); the code does not return it. `metadata` only has page counts.
- `file_path` is a path on the orchestrator host. `content_base64` wins when both are present.
- The extraction runs in a Python subprocess. On first use the orchestrator creates a virtual environment and installs the pinned requirements, which can take minutes; later runs reuse it.
- The Python result is limited to 50 MB of output; above it the node leaves through `error`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-pdf-text",
  "label": "Read PDF text",
  "operator_slug": "ai.pdf.extract.text",
  "operator_version": "1.0.0",
  "config": {
    "page_range": "1-20",
    "execution": {
      "timeout_ms": 120000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.pdf.extract.text.md

## PPTX Text Extraction (`ai.pptx.extract.text` 1.0.0)

Status: available

Extracts text from Microsoft PowerPoint (.pptx) presentations by traversing the Office Open XML Presentation structure with python-pptx.

Ports: `extracted` (default), `empty`, `error`

In expressions (later nodes read its output; use your node's label instead of "PPTX Text Extraction"):

- `$("PPTX Text Extraction").item.json.text` (string)
- `$("PPTX Text Extraction").item.json.chars` (number)
- `$("PPTX Text Extraction").item.json.empty` (boolean)
- `$("PPTX Text Extraction").item.json.method` (string)
- `$("PPTX Text Extraction").item.json.metadata` (object)
- `$("PPTX Text Extraction").item.json.metadata.slides_total` (number): returned by the worker, not suggested by the editor.
- `$("PPTX Text Extraction").item.json.metadata.slides_with_content` (number): returned by the worker, not suggested by the editor.

How it works: Extracts the text of a .pptx presentation with python-pptx: one `## Slide n` block per slide with the text of its text boxes and placeholders, followed by the speaker notes.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads `content_base64` or `file_path` from the config first, then from the incoming item. If neither is present it returns `error`.
3. Opens the presentation and walks the slides in deck order. For each slide it keeps the text of every top-level shape that has a text frame, one paragraph per line.
4. Appends the speaker notes as `**Notes:** …` inside the slide block. Slides with no text and no notes are left out.
5. If the script fails it returns `error` with the Python message and stderr. Otherwise `empty: true` goes out through `empty` and any other result through `extracted`.

Ports at runtime:

- `extracted`: At least one slide has text or notes. Data: `{"text":"## Slide 1\n\nQuarterly review\n\nRevenue grew 12%\n\n**Notes:** Mention the new region.\n\n## Slide 2\n\nNext steps","chars":106,"empty":false,"method":"python-pptx","metadata":{"slides_total":3,"slides_with_content":2}}`
- `empty`: No slide has readable text or notes. Same shape with `text: ""` and `empty: true`. Data: `{"text":"","chars":0,"empty":true,"method":"python-pptx","metadata":{"slides_total":4,"slides_with_content":0}}`
- `error`: The input is missing or the script fails. `data` is `{ error }` or `{ error, stderr }`. Data: `{"error":"File is not a zip file","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the config nor the incoming item has `content_base64` or `file_path`. Map the file from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the Python script when `file_path` does not exist on the orchestrator host. Data also carries `stderr`.
- `<exception message from the Python library>` → `error`: The file could not be read as a .pptx presentation (corrupt, encrypted or another format). `data.stderr` has the details.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded `execution.timeout_ms`. Raise it or process fewer pages.
- `Python runtime not available (ENOENT)` → `error`: No Python interpreter is available on the orchestrator host.

Config behaviour in the code:

- `execution.timeout_ms`: Timeout of the Python subprocess. When unset the code uses 120000 ms (the schema shows 300000 as the default).
- `content_base64 / file_path`: Not declared in the config schema, but read from the config before the incoming item. Use them to point at a file with an expression, e.g. `{{ $json.attachment.content_base64 }}`.

Notes and limits:

- Only top-level shapes with a text frame are read. Tables, grouped shapes, charts and SmartArt are skipped, although the description says otherwise.
- Hidden slides are not detected: they are extracted like any other slide. Notes are inline in each slide block, not a separate field.
- Only the Open XML format (.pptx) is supported; legacy .ppt files fail.
- `file_path` is a path on the orchestrator host. `content_base64` wins when both are present.
- The extraction runs in a Python subprocess. On first use the orchestrator creates a virtual environment and installs the pinned requirements, which can take minutes; later runs reuse it.
- The Python result is limited to 50 MB of output; above it the node leaves through `error`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-pptx-text",
  "label": "Read deck text",
  "operator_slug": "ai.pptx.extract.text",
  "operator_version": "1.0.0",
  "config": {
    "execution": {
      "timeout_ms": 120000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.pptx.extract.text.md

## Get Prompt Template (`ai.prompt` 1.0.0)

Status: partial. On success the worker returns no port, so the engine follows `out`, which this node does not declare: an edge drawn from its success port never fires. Until it is fixed, do not chain nodes after its success path.

Hydrates a managed prompt template with dynamic variables.

Ports: `success` (default), `error`

Config:

- `template_id` (string, required): ID of the managed prompt template.
- `version` (string): Specific version tag or "latest".

In expressions (later nodes read its output; use your node's label instead of "Get Prompt Template"):

- `$("Get Prompt Template").item.json.prompt` (string): The fully hydrated prompt string.
- `$("Get Prompt Template").item.json.config` (object): Model configuration associated with the prompt.
- `$("Get Prompt Template").item.json.config.provider` (string): returned by the worker, not suggested by the editor.
- `$("Get Prompt Template").item.json.config.model` (string): returned by the worker, not suggested by the editor.
- `$("Get Prompt Template").item.json.config.language` (string): returned by the worker, not suggested by the editor.
- `$("Get Prompt Template").item.json.config.format` (string): returned by the worker, not suggested by the editor.

How it works: Loads a managed prompt template from the backend, replaces its `{{ key }}` placeholders with `variables`, and returns the prompt plus the provider and model of the template. It does not call any LLM.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config and requires `template_id`.
3. Fetches the template record from the backend prompt registry and takes its body from `template_body`, `content` or `template`, in that order.
4. Replaces every `{{ key }}` (spaces optional) with the value of `variables.key`. Placeholders without a variable stay as they are.
5. If the template has an `llm_provider_id`, reads that provider record to fill `config.provider` (its slug) and `config.model` (deployment name or default model); a failure here only logs and leaves them `null`.
6. Returns `{ prompt, config }` without a port, so the engine routes it to `out`.

Ports at runtime:

- `success`: Never fires. On success the worker returns no port, the engine uses `out`, and `out` is not declared by this node: edges drawn from `success` do not run, so the workflow stops here. Data: `{"prompt":"Summarize the complaint from Ana Ruiz in two sentences.","config":{"provider":"azure-openai","model":"gpt-4o-mini","language":"en","format":"text"}}`
- `error`: Validation or a backend call failed. `data` is `{ error }`, plus `response` with the backend body when the HTTP call failed. Data: `{"error":"Prompt Template <template_id> not found"}`

Errors:

- `Missing 'template_id'` → `error`: `template_id` is empty.
- `Prompt Template <template_id> not found` → `error`: The registry has no template with that id.
- `Template <template_id> has no content` → `error`: The template record has no body.
- `Request failed with status code <status>` → `error`: The backend answered the template lookup with a non-2xx status.

Config behaviour in the code:

- `version`: Declared but ignored: the current record of the template is always used.
- `variables`: Read from the incoming item; a `variables` key in the config (undeclared, may be an expression) overrides it. Values are inserted as strings, so objects become `[object Object]`. Keys are used inside a regular expression without escaping, so use plain names (letters, digits, `_`).

Notes and limits:

- This node is partial: until the success port is fixed, do not connect nodes after it. Use the template body directly in an `ai.*` node instead.
- Backend requests have no timeout set.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-load-prompt",
  "label": "Load complaint prompt",
  "operator_slug": "ai.prompt",
  "operator_version": "1.0.0",
  "config": {
    "template_id": "<prompt_template_id>",
    "version": "latest"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.prompt.md

## Answer Question (`ai.qa` 1.0.0)

Status: available

Grounded question answering from provided context.

Ports: `answered` (default), `unanswerable`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `strict_grounding` (boolean): Only answer from provided context. Refuse if answer not in context.
- `language` (string): Output language code (e.g., "en", "es").
- `knowledge_resource_id` (string): Optional knowledge resource ID for supplementary reference material.

In expressions (later nodes read its output; use your node's label instead of "Answer Question"):

- `$("Answer Question").item.json.answer` (string): The generated answer.
- `$("Answer Question").item.json.confidence` (number): Confidence score (0-1).
- `$("Answer Question").item.json.grounded` (boolean): Whether the answer is grounded in context.
- `$("Answer Question").item.json.evidence` (array): Evidence citations from the context.
- `$("Answer Question").item.json.unanswerable` (boolean): Whether the question could not be answered from context.
- `$("Answer Question").item.json.reasoning` (string): Brief explanation of how the answer was derived.
- `$("Answer Question").item.json.raw` (null): returned by the worker, not suggested by the editor.
- `$("Answer Question").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Answers a `question` from the `context` you pass in, through the LLM, and returns the answer with confidence, grounding and quoted evidence. It routes to `unanswerable` when the model says the context does not contain the answer.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `question` and `context`. An array `context` is joined with blank lines.
4. If `knowledge_resource_id` is set, appends the resource content after `--- Supplementary Reference ---`.
5. Builds the system prompt: with `strict_grounding` (default `true`) the model may answer only from the context; otherwise it may use general knowledge and must set `grounded: false`.
6. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
7. Parses the JSON answer (temperature 0) and routes to `unanswerable` when it has `unanswerable: true`, otherwise to `answered`.

Ports at runtime:

- `answered`: The model did not mark the question as unanswerable. The worker returns the fields at the top level, so `data` also includes `raw` and `port`. Data: `{"answer":"Returns are accepted within 30 days of delivery.","confidence":0.92,"grounded":true,"evidence":[{"text":"Customers may return items within 30 days of delivery."}],"unanswerable":false,"reasoning":"The policy section states the 30-day window.","raw":null,"port":"answered"}`
- `unanswerable`: The model returned `unanswerable: true`. Same shape. Data: `{"answer":"","confidence":0,"grounded":false,"evidence":[],"unanswerable":true,"reasoning":"The context does not mention shipping costs.","raw":null,"port":"unanswerable"}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }`; a parsing failure adds `raw_content` with the model text. Data: `{"error":"Failed to parse QA result from LLM output.","raw_content":"I think the answer is 30 days."}`

Errors:

- `Missing 'question'` → `error`: The incoming item has no `question`.
- `Missing 'context'` → `error`: The incoming item has no `context`.
- `Failed to parse QA result from LLM output.` → `error`: The answer had no JSON object. `data.raw_content` holds the text.
- `[AiQa] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `strict_grounding`: Only changes the prompt. The code does not check `grounded` or `confidence`; routing depends only on the model’s `unanswerable` flag.
- `knowledge_resource_id`: If the knowledge resource cannot be loaded, the failure is only logged and the node continues without it.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- The input `metadata` declared in the contract is not used.
- There is no size limit on `context`: everything is sent in one message, so keep it within the model window.
- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-qa-policy",
  "label": "Answer from policy",
  "operator_slug": "ai.qa",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "invocation_mode": "sync",
    "strict_grounding": true,
    "language": "en"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.qa.md

## RAG Compose Prompt (`ai.rag.compose` 1.0.0)

Status: experimental. Stub: returns a fixed `{ message, timestamp }` object and ignores `query`, `context` and `template`.

Constructs a RAG (Retrieval-Augmented Generation) prompt by combining a query with retrieved context.

Ports: `out` (default), `error`

Config:

- `template` (string): Must contain {{context}} and {{query}} placeholders.
- `max_context_tokens` (number): Limit context size to fit model window.

In expressions (later nodes read its output; use your node's label instead of "RAG Compose Prompt"):

- `$("RAG Compose Prompt").item.json.prompt` (string): The final prompt ready for generation. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("RAG Compose Prompt").item.json.message` (string): returned by the worker, not suggested by the editor.
- `$("RAG Compose Prompt").item.json.timestamp` (string): returned by the worker, not suggested by the editor.

How it works: Experimental stub. It returns a fixed `{ message, timestamp }` object through `out` and does not build any prompt: `query`, `context`, `template` and `max_context_tokens` are ignored.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Returns `{ message: "Executed ai.rag.compose", timestamp }` with no port, so the engine routes it to `out`.

Ports at runtime:

- `out`: Every run. Data: `{"message":"Executed ai.rag.compose","timestamp":"2026-11-26T15:04:05.000Z"}`
- `error`: Never emitted by the code.

Config behaviour in the code:

- `template / max_context_tokens`: Declared but ignored.

Notes and limits:

- Not implemented: placeholder substitution, context joining and context-size limits. To build a RAG prompt today, use `data.template` or `ai.generate` with your own template.

Example node:

```json
{
  "node_id": "node-rag-compose",
  "label": "Compose RAG prompt",
  "operator_slug": "ai.rag.compose",
  "operator_version": "1.0.0",
  "config": {
    "max_context_tokens": 4000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.rag.compose.md

## Retrieve Context (RAG) (`ai.rag.retrieve` 1.0.0)

Status: experimental. The slug does not resolve to a registered worker (the implementation lives in `ai.rag.worker.js`, registered as `AiRagWorker`), so the node fails to spawn. The implementation itself only fills a prompt template with `query` and `context`: it performs no embedding, no vector search and no reranking.

Orchestrates the retrieval of context for RAG (Retrieval-Augmented Generation).

Ports: `success` (default), `empty`, `error`

Config:

- `knowledge_base_id` (string, required): ID of the managed Knowledge Base to search.
- `top_k` (number)

In expressions (later nodes read its output; use your node's label instead of "Retrieve Context (RAG)"):

- `$("Retrieve Context (RAG)").item.json.context` (array): Retrieved text chunks.
- `$("Retrieve Context (RAG)").item.json.sources` (array): Metadata about sources (page numbers, filenames).

How it works: Experimental and not runnable: the slug does not resolve to a registered worker, so the node fails before it starts. The code behind it only fills a prompt template; it performs no retrieval.

1. The runner looks for a worker registered for this slug, finds none and falls back to the name `AiRagRetrieveWorker`, which is not registered either.
2. Spawning throws `Worker not found: AiRagRetrieveWorker`; the engine records the step on `error` and fails the run.

Ports at runtime:

- `success`: Never fires.
- `empty`: Never fires.
- `error`: Every run fails at spawn. The error is thrown, so edges from `error` do not receive it; only an enclosing `flow.try` catches it. Data: `{"error":"Worker not found: AiRagRetrieveWorker"}`

Errors:

- `Worker not found: AiRagRetrieveWorker` → `error`: Thrown, not returned as an envelope: the engine marks the run as failed, unless the node sits inside a `flow.try` scope, which receives the error on its catch branch.

Config behaviour in the code:

- `knowledge_base_id / top_k`: Declared but never read.

Notes and limits:

- Not implemented: embedding the query, searching a knowledge base, ranking and returning `context`/`sources`. The worker file that would serve it only replaces `{{context}}` and `{{query}}` in a template.
- There is no successful envelope: the example shows the failure the engine records.

Example node:

```json
{
  "node_id": "node-rag-retrieve",
  "label": "Retrieve context",
  "operator_slug": "ai.rag.retrieve",
  "operator_version": "1.0.0",
  "config": {
    "knowledge_base_id": "<knowledge_base_id>",
    "top_k": 3
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.rag.retrieve.md

## Extract Relations (`ai.relation.extract` 1.0.0)

Status: available

Extracts semantic relationships between entities from text as subject-predicate-object triples.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `relation_types` (array): Filter to specific relation types (e.g., works_for, located_in). Leave empty for all.
- `include_evidence` (boolean): Include the source text span that supports each extracted relation.
- `language` (string): Language of the input text.

In expressions (later nodes read its output; use your node's label instead of "Extract Relations"):

- `$("Extract Relations").item.json.relations` (array): Extracted relations as subject-predicate-object triples with confidence.
- `$("Extract Relations").item.json.entities` (array): Unique entities referenced in the relations.
- `$("Extract Relations").item.json.relation_count` (number): Total number of relations extracted.

How it works: Extracts subject–predicate–object relations from `text` with the LLM and returns them with confidence, optional evidence spans and the list of entities involved.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Builds the prompt with `relation_types` (empty = all types), `include_evidence` (default `true`) and `language` (default `en`).
4. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
5. Parses the JSON answer (temperature 0); it must contain a `relations` array. `relation_count` is recomputed from that array.
6. Always routes to `success`, also with zero relations.

Ports at runtime:

- `success`: The answer was valid JSON with a `relations` array, even an empty one. The description says “at least one relation”; the code does not check it. Data: `{"relations":[{"subject":"Ana Ruiz","predicate":"works_for","object":"Example Corp","confidence":0.94,"evidence":"Ana Ruiz, who works for Example Corp"},{"subject":"Example Corp","predicate":"located_in","object":"Lisbon","confidence":0.88,"evidence":"Example Corp’s Lisbon office"}],"entities":["Ana Ruiz","Example Corp","Lisbon"],"relation_count":2}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Model did not return valid relation extraction output."}`

Errors:

- `Missing input text for relation extraction.` → `error`: Neither `text` nor `input` is present.
- `Model did not return valid relation extraction output.` → `error`: The answer had no JSON object with a `relations` array.
- `[AiRelationExtract] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `relation_types`: A prompt hint (“focus on these types”); relations of other types the model returns are not filtered out.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- When `text` is missing, the code falls back to `input`, which at runtime is the whole incoming item (an object), not a string. Always provide `text`.
- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-relations",
  "label": "Extract relations",
  "operator_slug": "ai.relation.extract",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "relation_types": [
      "works_for",
      "located_in"
    ],
    "include_evidence": true,
    "language": "en"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.relation.extract.md

## Rewrite Text (`ai.rewrite` 1.0.0)

Status: available

Rewrite text with a specific tone, style, or transformation goal.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `rewrite_mode` (string, required) one of `tone`, `simplify`, `formalize`, `expand`, `condense`, `custom`: The rewriting strategy to apply.
- `target_tone` (string) one of `professional`, `casual`, `empathetic`, `assertive`, `diplomatic`: Target tone for the rewrite (used in tone mode).
- `target_audience` (string): Optional description of the intended audience (e.g. "executives", "teenagers").
- `custom_instructions` (string, expression): Free-form rewriting instructions (used in custom mode). Supports expressions.
- `language` (string)
- `preserve_entities` (boolean): When true, names, dates, numbers, and proper nouns are kept unchanged.

In expressions (later nodes read its output; use your node's label instead of "Rewrite Text"):

- `$("Rewrite Text").item.json.rewritten_text` (string): The rewritten version of the input text.
- `$("Rewrite Text").item.json.changes_summary` (string): One-sentence summary of what was changed.

How it works: Rewrites `text` with the LLM according to a mode (tone, simplify, formalize, expand, condense or custom instructions) and returns the new text with a one-line summary of the changes.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Picks the instruction for `rewrite_mode` (default `tone`; unknown modes use `tone`). In `custom` mode it uses `custom_instructions`.
4. Adds `target_audience`, the entity rule (`preserve_entities`, default `true`), the input `context` and a language line when `language` is not `en`.
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. Parses the JSON answer (temperature 0.4); `rewritten_text` must be a string. Routes to `success`.

Ports at runtime:

- `success`: The model returned a `rewritten_text` string. Data: `{"rewritten_text":"Thank you for your patience. Your order will ship on 3 December.","changes_summary":"Replaced the informal apology with a professional tone."}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Model did not return valid rewrite output."}`

Errors:

- `Missing input text for rewriting.` → `error`: The incoming item has no `text`.
- `Model did not return valid rewrite output.` → `error`: The answer had no JSON object with a `rewritten_text` string.
- `[AiRewrite] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `target_tone`: Used only in `tone` mode. When unset the code uses `professional`.
- `custom_instructions`: Used only in `custom` mode; it may be an expression. When empty, the instruction is “Rewrite the text following the user context.”
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-rewrite",
  "label": "Make reply professional",
  "operator_slug": "ai.rewrite",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "rewrite_mode": "tone",
    "target_tone": "professional",
    "target_audience": "customers",
    "language": "en",
    "preserve_entities": true
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.rewrite.md

## Safety Filter (`ai.safety.filter` 1.0.0)

Status: experimental. Stub: returns a fixed `{ message, timestamp }` object without evaluating the input. Nothing is blocked.

Evaluates text against safety guidelines to block harmful content.

Ports: `safe` (default), `blocked`, `error`

Config:

- `policies` (array): List of categories to block (e.g. ["hate", "violence"]). Empty = All.

In expressions (later nodes read its output; use your node's label instead of "Safety Filter"):

- `$("Safety Filter").item.json.is_safe` (boolean)
- `$("Safety Filter").item.json.flagged_categories` (array)
- `$("Safety Filter").item.json.scores` (object)

How it works: Experimental stub. It returns a fixed `{ message, timestamp }` object without evaluating the input and without a port, so the engine routes it to `out`, which this node does not declare: nothing connected to `safe` or `blocked` runs.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Returns `{ message: "Executed ai.safety.filter", timestamp }` with no port. The engine routes to `out`; with no `out` edges the branch ends here.

Ports at runtime:

- `safe`: Never fires.
- `blocked`: Never fires: nothing is blocked.
- `error`: Never emitted by the code.

Config behaviour in the code:

- `policies`: Declared but ignored.

Notes and limits:

- Not implemented: moderation, category scores and blocking. For a working safety check use `ai.safety.scan`, which routes to `pass`/`fail`.

Example node:

```json
{
  "node_id": "node-safety-filter",
  "label": "Moderate content",
  "operator_slug": "ai.safety.filter",
  "operator_version": "1.0.0",
  "config": {
    "policies": [
      "hate",
      "violence"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.safety.filter.md

## Content Safety Scan (`ai.safety.scan` 1.0.0)

Status: available

Comprehensive multi-modal safety scanner (Text/Image).

Ports: `pass` (default), `fail`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `check_toxicity` (boolean): Detect hate, harassment, and violence.
- `check_pii` (boolean): Detect personally identifiable information.
- `check_injection` (boolean): Detect attempts to bypass constraints.
- `check_sexual` (boolean): Detect explicit or suggestive content.

In expressions (later nodes read its output; use your node's label instead of "Content Safety Scan"):

- `$("Content Safety Scan").item.json.passed` (boolean)
- `$("Content Safety Scan").item.json.report` (object)
- `$("Content Safety Scan").item.json.report.flagged_categories` (array): returned by the worker, not suggested by the editor.
- `$("Content Safety Scan").item.json.report.confidence` (number): returned by the worker, not suggested by the editor.
- `$("Content Safety Scan").item.json.report.active_checks` (array): returned by the worker, not suggested by the editor.
- `$("Content Safety Scan").item.json.report.modality` (string): returned by the worker, not suggested by the editor.
- `$("Content Safety Scan").item.json.report.raw` (object): returned by the worker, not suggested by the editor.

How it works: Classifies text and/or an image with the LLM against the enabled safety checks (toxicity, prompt injection, sexual content, PII) and routes to `pass` or `fail`. A request blocked by the provider’s own content filter also counts as `fail`.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads the text from the incoming item: `content`, else `input`, else the item itself when it is a string. Reads an optional `image` from the item. Without both it returns `error`.
3. Builds the active checks: `check_toxicity` (hate, harassment, violence) and `check_injection` (prompt-injection) are on unless `false`; `check_sexual` and `check_pii` only when `true`.
4. Prepares the image: a `data:` URI is used as-is, an `http(s)` URL is downloaded (10 s timeout) and inlined as base64, and any other string is treated as raw base64 JPEG.
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. Takes the first `{…}` block of the answer (temperature 0) and flags the result only for categories that belong to the active checks. Any such category → `fail`; none → `pass`.
7. If the LLM call fails with a message matching `filtered`, `content management` or `content polic…`, it returns `fail` with all active categories and `_filter_source: "provider_content_policy"`.

Ports at runtime:

- `pass`: No active category was flagged. Data: `{"passed":true,"report":{"flagged_categories":[],"confidence":0.97,"active_checks":["toxicity","injection"],"modality":"text","raw":{"flagged":false,"confidence":0.97,"categories":{"hate":false,"harassment":false,"violence":false,"prompt-injection":false,"sexual":false,"pii":false}}}}`
- `fail`: An active category was flagged, or the provider’s content filter blocked the request. In the second case `report` has `_filter_source` and no `raw`. Data: `{"passed":false,"report":{"flagged_categories":["prompt-injection"],"confidence":0.9,"active_checks":["toxicity","injection"],"modality":"text","raw":{"flagged":true,"confidence":0.9,"categories":{"hate":false,"harassment":false,"violence":false,"prompt-injection":true,"sexual":false,"pii":false}}}}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Missing input: provide 'content', 'input', or 'image'"}`

Errors:

- `Missing input: provide 'content', 'input', or 'image'` → `error`: The incoming item has no `content`, `input` or `image`, and is not a string. These keys are read from the incoming item only, not from the node config.
- `Safety scan response could not be parsed` → `error`: The answer had no `{…}` block.
- `<JSON.parse error>` → `error`: The `{…}` block in the answer is not valid JSON.
- `<image download error>` → `error`: The image URL could not be downloaded within 10 s.
- `[AiSafetyScan] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `check_toxicity / check_injection / check_sexual / check_pii`: With all four off, the legacy `checks` array (e.g. `["pii"]`) is used if present; otherwise every category is evaluated and `active_checks` is `"all"`. Turning everything off therefore scans everything.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- For images the model must accept multimodal input; the user message is sent as a text part plus an `image_url` part.
- Image URLs are fetched from the orchestrator host, so they must be reachable from it.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-safety-scan",
  "label": "Scan user message",
  "operator_slug": "ai.safety.scan",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "check_toxicity": true,
    "check_injection": true,
    "check_sexual": false,
    "check_pii": false
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.safety.scan.md

## Score & Rate (`ai.score` 1.0.0)

Status: available

Score and rate text content using LLM-powered evaluation across multiple dimensions.

Ports: `high` (default), `medium`, `low`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `scoring_mode` (string) one of `quality`, `relevance`, `urgency`, `risk`, `custom`: Predefined evaluation strategy or custom criteria.
- `scale_min` (number): Minimum value of the scoring scale.
- `scale_max` (number): Maximum value of the scoring scale.
- `criteria` (array): Weighted criteria for custom scoring mode.
- `reference_text` (string, expression): Reference content to score relevance against.
- `knowledge_resource_id` (string): Scoring rubric or policy to load criteria from.
- `thresholds` (object): Score boundaries for routing to high/medium/low ports.
  - `high` (number): Minimum score for high port.
  - `medium` (number): Minimum score for medium port.
  - `low` (number): Minimum score for low port.
- `language` (string): Language for evaluation output.

In expressions (later nodes read its output; use your node's label instead of "Score & Rate"):

- `$("Score & Rate").item.json.score` (number): Overall score on the configured scale.
- `$("Score & Rate").item.json.normalized_score` (number): Score normalized to 0-1 range.
- `$("Score & Rate").item.json.level` (string): Threshold level: high, medium, or low.
- `$("Score & Rate").item.json.dimensions` (object): Per-criterion scores and explanations.
- `$("Score & Rate").item.json.explanation` (string): Overall assessment summary.
- `$("Score & Rate").item.json.factors` (array): Key factors influencing the score.
- `$("Score & Rate").item.json.recommendations` (array): Suggestions for improvement.
- `$("Score & Rate").item.json.dimensions.clarity` (object): returned by the worker, not suggested by the editor.
- `$("Score & Rate").item.json.dimensions.completeness` (object): returned by the worker, not suggested by the editor.

How it works: Scores `text` with the LLM on a configurable scale (quality, relevance, urgency, risk or your own weighted criteria) and routes to `high`, `medium` or `low` by comparing the score with the thresholds.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Picks the instruction for `scoring_mode` (default `quality`). In `custom` mode it lists `criteria` plus the criteria found in the knowledge resource; with no criteria it falls back to `quality`.
4. Builds the user message: `text`, preceded by `context` when present. In `relevance` mode with a reference, the message is the reference followed by the text (the `context` is dropped).
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. Parses the JSON answer (temperature 0); `score` must be a number. `normalized_score` = (score − scale_min) / (scale_max − scale_min).
7. Routes by the raw score: ≥ `thresholds.high` (7) → `high`, ≥ `thresholds.medium` (4) → `medium`, otherwise `low`.

Ports at runtime:

- `high`: `score` ≥ `thresholds.high`. Data: `{"score":8,"normalized_score":0.8,"level":"high","dimensions":{"clarity":{"score":9,"explanation":"Short, direct sentences."},"completeness":{"score":7,"explanation":"Missing the delivery date."}},"explanation":"Clear and accurate reply with one missing detail.","factors":["clear structure","missing date"],"recommendations":["Add the expected delivery date."]}`
- `medium`: `thresholds.medium` ≤ `score` < `thresholds.high`. Same shape with `level: "medium"`. Data: `{"score":5,"normalized_score":0.5,"level":"medium","dimensions":{"clarity":{"score":9,"explanation":"Short, direct sentences."},"completeness":{"score":7,"explanation":"Missing the delivery date."}},"explanation":"Clear and accurate reply with one missing detail.","factors":["clear structure","missing date"],"recommendations":["Add the expected delivery date."]}`
- `low`: `score` < `thresholds.medium`. Same shape with `level: "low"`. Data: `{"score":2,"normalized_score":0.2,"level":"low","dimensions":{"clarity":{"score":9,"explanation":"Short, direct sentences."},"completeness":{"score":7,"explanation":"Missing the delivery date."}},"explanation":"Clear and accurate reply with one missing detail.","factors":["clear structure","missing date"],"recommendations":["Add the expected delivery date."]}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Model did not return valid scoring output."}`

Errors:

- `Missing input text for scoring.` → `error`: The incoming item has no `text`.
- `Model did not return valid scoring output.` → `error`: The answer had no JSON object with a numeric `score`.
- `[AiScore] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `thresholds`: Compared with the raw score, not the normalized one: if you change `scale_min`/`scale_max`, change the thresholds too. `thresholds.low` is not used.
- `reference_text`: Used only in `relevance` mode. A `reference` field in the incoming item takes precedence over it.
- `knowledge_resource_id`: Read only in `custom` mode, from `structured_data.criteria` (`name`, `weight`, `description`). If it cannot be loaded, the failure is only logged.
- `criteria`: Used only in `custom` mode. The weighting is requested from the model in the prompt; the code does not compute a weighted score.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- The score is not clamped to the scale: a value outside it gives a `normalized_score` below 0 or above 1.
- The model’s own `level` is ignored; the code recomputes it from the thresholds.
- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-score-reply",
  "label": "Score reply quality",
  "operator_slug": "ai.score",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "scoring_mode": "quality",
    "scale_min": 0,
    "scale_max": 10,
    "thresholds": {
      "high": 7,
      "medium": 4,
      "low": 0
    },
    "language": "en"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.score.md

## Analyze Sentiment (`ai.sentiment` 1.0.0)

Status: available

Analyze the sentiment and emotional tone of text.

Ports: `positive` (default), `negative`, `neutral`, `mixed`, `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `analysis_mode` (string, required) one of `overall`, `emotions`, `aspect_based`: Type of sentiment analysis to perform.
- `language` (string)
- `aspects` (array): Optional: specific aspects to analyze. Leave empty for auto-detection.

In expressions (later nodes read its output; use your node's label instead of "Analyze Sentiment"):

- `$("Analyze Sentiment").item.json.sentiment` (string): Overall sentiment label.
- `$("Analyze Sentiment").item.json.valence` (number): Sentiment score from -1 (negative) to 1 (positive).
- `$("Analyze Sentiment").item.json.confidence` (number): Confidence score 0-1.
- `$("Analyze Sentiment").item.json.emotions` (object): Emotion breakdown (emotions mode).
- `$("Analyze Sentiment").item.json.aspects` (array): Per-aspect sentiment (aspect_based mode).
- `$("Analyze Sentiment").item.json.reasoning` (string): Brief explanation.
- `$("Analyze Sentiment").item.json.dominant_emotion` (null): returned by the worker, not suggested by the editor.

How it works: Classifies the sentiment of `text` with the LLM as positive, negative, neutral or mixed, optionally with emotion scores or per-aspect sentiment, and routes to the port of that label.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Picks the prompt for `analysis_mode` (default `overall`): `overall`, `emotions` (eight emotion scores and a dominant emotion) or `aspect_based` (per-aspect sentiment, focused on `aspects` when given).
4. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
5. Parses the JSON answer (temperature 0); `sentiment` must be a string. Missing numbers become 0 and missing objects `null`.
6. Lower-cases the label and routes to `positive`, `negative`, `neutral` or `mixed`; any other label routes to `neutral` while `data.sentiment` keeps the original value.

Ports at runtime:

- `positive`: The label is `positive`. Same shape as the example. Data: `{"sentiment":"positive","valence":0.8,"confidence":0.9,"emotions":null,"dominant_emotion":null,"aspects":null,"reasoning":"The customer thanks the team."}`
- `negative`: The label is `negative`. Data: `{"sentiment":"negative","valence":-0.7,"confidence":0.9,"emotions":null,"dominant_emotion":null,"aspects":null,"reasoning":"The customer complains about a late delivery."}`
- `neutral`: The label is `neutral` or not one of the four known labels. Data: `{"sentiment":"neutral","valence":0,"confidence":0.9,"emotions":null,"dominant_emotion":null,"aspects":null,"reasoning":"A factual question about opening hours."}`
- `mixed`: The label is `mixed`. In `aspect_based` mode `aspects` is filled. Data: `{"sentiment":"mixed","valence":0.1,"confidence":0.85,"emotions":null,"dominant_emotion":null,"aspects":[{"aspect":"food","sentiment":"positive","valence":0.8,"reasoning":"Praises the dishes."},{"aspect":"service","sentiment":"negative","valence":-0.6,"reasoning":"Long wait."}],"reasoning":"Good food but slow service."}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Model did not return valid sentiment analysis output."}`

Errors:

- `Missing input text for sentiment analysis.` → `error`: Neither `text` nor `input` is present.
- `Model did not return valid sentiment analysis output.` → `error`: The answer had no JSON object with a `sentiment` string.
- `[AiSentiment] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `analysis_mode`: Use one of the three listed values. An unknown value is not rejected: the model receives the word “undefined” as its system prompt.
- `language`: Adds a reply-language line when it is not `en`; labels stay in English.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- When `text` is missing, the code falls back to `input`, which at runtime is the whole incoming item (an object), not a string. Always provide `text`.
- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-sentiment",
  "label": "Detect sentiment",
  "operator_slug": "ai.sentiment",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "analysis_mode": "overall",
    "language": "en"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.sentiment.md

## Summarize Text (`ai.summarize` 1.0.0)

Status: available

Multi-format text summarization powered by LLM.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `summary_mode` (string) one of `executive`, `bullets`, `abstractive`, `extractive`, `structured`: The summarization strategy to apply.
- `max_length` (number): Target maximum words for the summary (optional).
- `max_bullets` (number): Maximum number of bullet points (bullets mode only).
- `language` (string): Output language code (e.g., "en", "es").
- `focus_areas` (array): Topics or themes to prioritize in the summary (optional).

In expressions (later nodes read its output; use your node's label instead of "Summarize Text"):

- `$("Summarize Text").item.json.summary` (string): The generated summary text.
- `$("Summarize Text").item.json.sections` (object): Structured sections (structured mode only).
- `$("Summarize Text").item.json.key_phrases` (array): Key phrases detected in the text (when available).
- `$("Summarize Text").item.json.word_count` (number): Word count of the summary.
- `$("Summarize Text").item.json.compression_ratio` (number): Ratio of summary words to original words (0-1).
- `$("Summarize Text").item.json.raw` (null): returned by the worker, not suggested by the editor.
- `$("Summarize Text").item.json.port` (string): returned by the worker, not suggested by the editor.

How it works: Summarizes `text` with the LLM in one of five modes (executive, bullets, abstractive, extractive, structured) and returns the summary with its word count and compression ratio.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Builds the instruction for `summary_mode` (default `executive`; unknown modes use it), adding `max_length`, `focus_areas` and a language line when `language` is not `en`.
4. The user message is `Title: …`, `Context: …` (when present) and `Text: …`.
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. In `structured` mode parses the JSON answer into `sections`; if it is not JSON, the raw text becomes `summary` and `sections` is `null`. In other modes the answer text is the summary.
7. Counts words (split on whitespace) and computes `compression_ratio` = summary words / input words. Routes to `success`.

Ports at runtime:

- `success`: The LLM answered. The worker returns the fields at the top level, so `data` also includes `raw` and `port`. Data: `{"summary":"The supplier will deliver the missing pallets on Friday. Finance must approve the extra freight cost before Thursday.","sections":null,"key_phrases":[],"word_count":18,"compression_ratio":0.12,"raw":null,"port":"success"}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Missing 'text'"}`

Errors:

- `Missing 'text'` → `error`: The incoming item has no `text`.
- `[AiSummarize] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `summary_mode`: Temperatures: `extractive` 0, `abstractive` 0.3, the rest 0.2. Only `structured` fills `sections` and `key_phrases` (copied from `key_findings`); the other modes return `sections: null` and `key_phrases: []`.
- `max_bullets`: Default 5. Also sets the number of sentences selected in `extractive` mode, although the schema shows it only for `bullets`.
- `max_length`: A prompt hint in words; the output is not truncated.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-summarize",
  "label": "Summarize thread",
  "operator_slug": "ai.summarize",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "summary_mode": "executive",
    "max_length": 60,
    "language": "en",
    "focus_areas": [
      "deadlines",
      "costs"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.summarize.md

## Extract Topics (`ai.topics` 1.0.0)

Status: available

Extract and identify the main topics from text content.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `mode` (string, required) one of `discover`, `constrained`: discover = open-ended topic discovery; constrained = map to taxonomy from Knowledge Resource.
- `max_topics` (number): Maximum number of topics to return.
- `include_hierarchy` (boolean): When true, include a parent field for each topic to represent hierarchy.
- `knowledge_resource_id` (string): Knowledge resource containing the topic taxonomy for constrained mode.
- `language` (string)

In expressions (later nodes read its output; use your node's label instead of "Extract Topics"):

- `$("Extract Topics").item.json.topics` (array): Extracted topics with relevance scores.
- `$("Extract Topics").item.json.primary_topic` (string): The single most relevant topic.
- `$("Extract Topics").item.json.tags` (array): Flat list of topic names as tags.

How it works: Extracts the main topics of `text` with the LLM, with a relevance score each. In `constrained` mode it maps the text only to the topics of a taxonomy stored in a knowledge resource.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text`. Reads `mode` from the node definition as saved (default `discover`).
4. `discover`: asks for up to `max_topics` topics. `constrained`: loads the taxonomy from `structured_data.topics` or `structured_data.categories` of the knowledge resource, flattens nested `subcategories`/`children`/`items`, and asks the model to use only those names.
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. Parses the JSON answer (temperature 0); `topics` must be an array. Keeps the first `max_topics`, adds `parent` when `include_hierarchy` is on, and builds `tags` from the topic names.
7. Routes to `success`, also with an empty list.

Ports at runtime:

- `success`: The answer had a `topics` array. Data: `{"topics":[{"topic":"Billing","relevance":0.92},{"topic":"Refunds","relevance":0.75},{"topic":"Account access","relevance":0.31}],"primary_topic":"Billing","tags":["Billing","Refunds","Account access"]}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Model did not return valid topic extraction output."}`

Errors:

- `Missing input text for topic extraction.` → `error`: The incoming item has no `text`.
- `Missing knowledge_resource_id for constrained topic extraction.` → `error`: `mode` is `constrained` but no taxonomy resource is selected.
- `Knowledge resource does not contain a valid topic taxonomy (expected structured_data.topics or .categories).` → `error`: The resource has no `topics` or `categories` list in its structured data.
- `Taxonomy contains no usable topic names.` → `error`: No entry is a string or has `name`/`topic`.
- `Model did not return valid topic extraction output.` → `error`: The answer had no JSON object with a `topics` array.
- `Knowledge resource not found: <id>` → `error`: No knowledge resource has that id.
- `Knowledge resource "<name>" has been deleted. Update the node config to reference an active resource.` → `error`: The referenced knowledge resource was deleted. Select an active one.
- `[AiTopics] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `mode`: Read from the saved node config, so an expression here is not evaluated. Set a literal value.
- `max_topics`: Must be a number; any other type (such as the string `"10"`) falls back to 5. The list is truncated to this size.
- `knowledge_resource_id`: Required in `constrained` mode. Unlike other AI nodes, a load failure here fails the node.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- The `tags` the model returns are ignored; `tags` is always built from `topics`. In `constrained` mode the names are not validated against the taxonomy.
- The knowledge resource is read from the backend with a 10 s timeout. A resource with status `deleted` is rejected; any other non-`active` status is only logged as a warning.
- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-topics",
  "label": "Tag ticket topics",
  "operator_slug": "ai.topics",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "mode": "discover",
    "max_topics": 3,
    "include_hierarchy": false,
    "language": "en"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.topics.md

## Audio and Video Transcription (`ai.transcribe` 1.0.0)

Status: available

Automatic Speech Recognition over audio and video streams using faster-whisper (CTranslate2-backed Whisper).

Ports: `extracted` (default), `empty`, `error`

Config:

- `model_size` (string) one of `tiny`, `base`, `small`: CPU-friendly model sizes. Larger requires more memory and time.
- `language` (string): Language hint (e.g., es, en, pt). Leave empty to auto-detect.
- `word_timestamps` (boolean): Emit per-segment timestamps in the output.
- `beam_size` (number): Higher values improve quality at the cost of speed.

In expressions (later nodes read its output; use your node's label instead of "Audio and Video Transcription"):

- `$("Audio and Video Transcription").item.json.text` (string): Full transcribed text.
- `$("Audio and Video Transcription").item.json.chars` (number)
- `$("Audio and Video Transcription").item.json.empty` (boolean)
- `$("Audio and Video Transcription").item.json.method` (string)
- `$("Audio and Video Transcription").item.json.metadata` (object)
- `$("Audio and Video Transcription").item.json.segments` (array)
- `$("Audio and Video Transcription").item.json.metadata.language` (string): returned by the worker, not suggested by the editor.
- `$("Audio and Video Transcription").item.json.metadata.language_probability` (number): returned by the worker, not suggested by the editor.
- `$("Audio and Video Transcription").item.json.metadata.duration_seconds` (number): returned by the worker, not suggested by the editor.
- `$("Audio and Video Transcription").item.json.metadata.segments_count` (number): returned by the worker, not suggested by the editor.

How it works: Transcribes audio or video on CPU with faster-whisper (int8) and returns the full text, the detected language and, when `word_timestamps` is on, timed segments.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads `content_base64` or `file_path` from the config first, then from the incoming item. If neither is present it returns `error`.
3. In Python, an existing `file_path` is used directly; otherwise the base64 bytes are written to a temporary file.
4. Loads the Whisper model `model_size` (default `base`) and transcribes with `language` (empty = auto-detect), `beam_size` (default 1) and `word_timestamps`.
5. Joins the segment texts with spaces into `text`. `segments` is filled only when `word_timestamps` is `true`.
6. Python failures return `error`; an empty transcript returns `empty`; anything else `extracted`.

Ports at runtime:

- `extracted`: The transcript has text. Data: `{"text":"Hello, this is a reminder about tomorrow’s delivery window.","chars":59,"empty":false,"method":"faster-whisper-base","metadata":{"language":"en","language_probability":0.98,"duration_seconds":4.2,"segments_count":1},"segments":[{"start":0,"end":4.1,"text":"Hello, this is a reminder about tomorrow’s delivery window."}]}`
- `empty`: The model returned no text (silence or no speech). Same shape with `text: ""`. Data: `{"text":"","chars":0,"empty":true,"method":"faster-whisper-base","metadata":{"language":"en","language_probability":0.41,"duration_seconds":12,"segments_count":0},"segments":[]}`
- `error`: The input is missing or the script fails. `data` is `{ error }` or `{ error, stderr }`. Data: `{"error":"Python timed out after 900000ms","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the config nor the incoming item has `content_base64` or `file_path`. Map the file from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the Python script when `file_path` does not exist on the orchestrator host. Data also carries `stderr`.
- `<faster-whisper or decoder error>` → `error`: The file cannot be decoded as audio or video, or the model could not be loaded on the host.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded `execution.timeout_ms`. Raise it or process fewer pages.
- `Python runtime not available (ENOENT)` → `error`: No Python interpreter is available on the orchestrator host.

Config behaviour in the code:

- `word_timestamps`: When `true`, `segments` lists `{ start, end, text }` per segment, in seconds. Word-level timings are not returned. When `false`, `segments` is `[]`.
- `language`: ISO 639-1 hint. Leave it empty to auto-detect; the detected code is in `metadata.language`.
- `execution.timeout_ms`: Timeout of the Python run. When unset the code uses 900000 ms (15 min); the schema shows 300000.
- `content_base64 / file_path`: Not declared in the config schema, but read from the config before the incoming item. Use them to point at a file with an expression, e.g. `{{ $json.attachment.content_base64 }}`.

Notes and limits:

- Each run is a new Python process, so the model is loaded on every run; larger `model_size` values add memory and start-up time.
- No voice activity filter is configured: `empty` means the model produced no text, not that a VAD step found silence.
- No speaker diarization and no custom vocabulary.
- `file_path` is a path on the orchestrator host. `content_base64` wins when both are present.
- The extraction runs in a Python subprocess. On first use the orchestrator creates a virtual environment and installs the pinned requirements, which can take minutes; later runs reuse it.
- The Python result is limited to 50 MB of output; above it the node leaves through `error`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-transcribe",
  "label": "Transcribe voicemail",
  "operator_slug": "ai.transcribe",
  "operator_version": "1.0.0",
  "config": {
    "model_size": "base",
    "language": "en",
    "word_timestamps": true,
    "beam_size": 1,
    "execution": {
      "timeout_ms": 900000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.transcribe.md

## Translate Text (`ai.translate` 1.0.0)

Status: available

Translate text between languages using LLM-powered translation with domain awareness and glossary support.

Ports: `success` (default), `error`

Config:

- `llm_provider_id` (string): The `id` of a `LlmProviderModel` record (e.g. `wf-llm-provider-*`). The orchestrator delegates to the backend: `POST /cognitive-infrastructure/cognitive-assets/llm-provider/invoke` for sync mode, or `POST /chat/conversation/execute/stream-ephemeral` (SSE) for stream mode. The backend resolves endpoint + api-key + deployment from the record and routes to the correct adapter.
- `invocation_mode` (string) one of `sync`, `stream`: Transport for the LLM call. `sync` blocks until the full response arrives. `stream` consumes tokens via SSE (required for long generations). Default `sync`.
- `timeout_ms` (integer): Maximum time to wait for the invocation to complete (or idle timeout between chunks in stream mode). Default 30000 for sync, 600000 for stream.
- `source_language` (string): Leave empty for auto-detection.
- `target_language` (string, required): Target language code or name (e.g., "es", "French").
- `formality` (string) one of `formal`, `neutral`, `informal`: Register level for the translated output.
- `domain` (string) one of `general`, `legal`, `medical`, `technical`, `business`, `academic`: Subject domain for terminology accuracy.
- `glossary` (array): Term mappings to enforce during translation.
- `preserve_formatting` (boolean): Keep original paragraphs, lists, and line breaks.

In expressions (later nodes read its output; use your node's label instead of "Translate Text"):

- `$("Translate Text").item.json.translated_text` (string): The translated content.
- `$("Translate Text").item.json.source_language` (string): Source language (provided or detected).
- `$("Translate Text").item.json.target_language` (string): Target language.
- `$("Translate Text").item.json.detected_source_language` (string): Detected source language when auto-detection was used.

How it works: Translates `text` into `target_language` with the LLM, honoring formality, subject domain, a glossary and the original formatting. Without `source_language` the model detects it.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the resolved config (config keys win) and reads the inputs from the result.
3. Requires `text` and `target_language`.
4. Builds the prompt with `domain` (when not `general`), `formality` (default `neutral`), the glossary entries that have both `source` and `target`, and the formatting rule (`preserve_formatting`, default `true`).
5. Calls the LLM through the backend with the `llm_provider_id` record. `invocation_mode: "sync"` (default) waits for the full answer; `"stream"` reads it over SSE and joins the chunks.
6. Parses the JSON answer (temperature 0.2); `translated_text` must be non-empty. Adds `detected_source_language` when no `source_language` was given. Routes to `success`.

Ports at runtime:

- `success`: The model returned a non-empty `translated_text`. `detected_source_language` is present only when `source_language` was empty. Data: `{"translated_text":"Tu pedido saldrá el 3 de diciembre.","source_language":"en","target_language":"es","detected_source_language":"en"}`
- `error`: Validation, the LLM call or parsing failed. `data` is `{ error }` (plus `response` when the backend returned a body). Data: `{"error":"Missing target_language configuration."}`

Errors:

- `Missing input text for translation.` → `error`: The incoming item has no `text`.
- `Missing target_language configuration.` → `error`: `target_language` is empty.
- `Model did not return valid translation output.` → `error`: The answer had no JSON object with a non-empty `translated_text`.
- `[AiTranslate] Missing 'llm_provider_id' in node config (LlmProviderModel.id, e.g. 'wf-llm-provider-*'). …` → `error`: The node has no `llm_provider_id`. Pick an LLM provider in the node config; the legacy `model_id` key is not accepted.
- `LLM Invocation Error: <backend message>` → `error`: The backend rejected the call (unknown or inactive provider record, provider error, credentials). Check the provider record.
- `LLM Invocation Error: empty response from backend (<reason>).` → `error`: The backend could not be reached or returned nothing in `sync` mode.
- `RemoteApiService.stream: idle timeout after <timeout_ms>ms` → `error`: In `stream` mode no chunk arrived within `timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: Required at runtime although the schema does not mark it as required. It is the id of an LLM provider record; the backend resolves endpoint, deployment and credentials from it.
- `target_language / source_language`: Written into the prompt as given: a code (`es`) or a name (`French`) both work. They are not validated.
- `glossary`: Entries without `source` or `target` are dropped. The glossary is a prompt instruction; the output is not checked against it.
- `timeout_ms`: `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.

Notes and limits:

- The model answer is parsed as JSON after removing Markdown code fences; if that fails, the text between the first `{` and the last `}` is parsed.
- Input fields are read from the incoming item (`$json`). A key with the same name in the node config, which may be an expression, takes precedence over the input.
- The worker also returns the provider response as `raw` outside `data`; the engine does not keep it.
- On success the worker returns `port` and `data` without an `ok` field; the engine routes on `port` only.
- `timeout_ms` only takes effect in `stream` mode, as the idle time allowed between chunks (default 600000). In `sync` mode it is logged but the backend request has no timeout.
- In `stream` mode the temperature this node sets is not forwarded to the provider, and `raw` is `null`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-translate",
  "label": "Translate to Spanish",
  "operator_slug": "ai.translate",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "source_language": "",
    "target_language": "es",
    "formality": "neutral",
    "domain": "business",
    "glossary": [
      {
        "source": "order",
        "target": "pedido"
      }
    ],
    "preserve_formatting": true
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.translate.md

## Vector Search (`ai.vector.search` 1.0.0)

Status: experimental. Calls a backend vector search endpoint that does not exist yet: the node cannot return results.

Performs a semantic search against a Vector Database.

Ports: `out` (default), `miss`, `error`

Config:

- `index` (string, required): Name of the Vector Index/Collection.
- `k` (integer): Number of results to retrieve.
- `min_score` (number): Similarity threshold (0.0 - 1.0).

In expressions (later nodes read its output; use your node's label instead of "Vector Search"):

- `$("Vector Search").item.json.hits` (array) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Vector Search").item.json.__port` (string): returned by the worker, not suggested by the editor.
- `$("Vector Search").item.json.matches` (array): returned by the worker, not suggested by the editor.
- `$("Vector Search").item.json.count` (number): returned by the worker, not suggested by the editor.

How it works: Experimental. Sends `vector`, `top_k` and `filter` to a backend vector-search endpoint that does not exist yet, so the node cannot return results today; the call fails and the run fails with it.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the config and requires `datasource_id` (not the declared `index`) and `vector`; a missing one is thrown.
3. POSTs `{ datasource_id, vector, top_k, filter }` to the backend (`top_k` defaults to 5). A 404 is thrown as `Vector Search service not available on Backend`.
4. If the backend answered with success, it would return `{ __port, matches, count }` with no `port`, so the engine would route to `out` with that whole object as data.

Ports at runtime:

- `out`: Only if the backend endpoint existed and answered `success`. Shape the code would return: Data: `{"__port":"success","matches":[{"id":"doc-001#3","score":0.83,"metadata":{"source":"handbook.pdf","page":12},"text":"Refunds are processed within 5 business days."}],"count":1}`
- `miss`: Never fires. With no matches the code sets `__port: "empty"`, which the engine ignores, and still routes to `out`.
- `error`: Never returned as an envelope: every failure is thrown and fails the run.

Errors:

- `Missing 'datasource_id' config. Set a target datasource in the node configuration.` → `error`: Thrown, not returned as an envelope: the engine marks the run as failed, unless the node sits inside a `flow.try` scope, which receives the error on its catch branch.
- `Missing 'vector' input. Provide a vector to search with.` → `error`: Thrown, not returned as an envelope: the engine marks the run as failed, unless the node sits inside a `flow.try` scope, which receives the error on its catch branch.
- `Vector Search service not available on Backend` → `error`: The backend does not expose the vector-search endpoint yet (HTTP 404). Thrown: the run fails unless a `flow.try` scope catches it.

Config behaviour in the code:

- `datasource_id / top_k`: Read by the code but not declared; `datasource_id` is required. Add them to the node config.
- `index / k / min_score`: Declared but ignored. No similarity threshold is applied.

Notes and limits:

- Not implemented on the backend: there is no vector search to call. Do not use this node in production workflows.
- The backend request has no timeout set.

Example node:

```json
{
  "node_id": "node-vector-search",
  "label": "Search similar chunks",
  "operator_slug": "ai.vector.search",
  "operator_version": "1.0.0",
  "config": {
    "index": "handbook",
    "datasource_id": "<datasource_id>",
    "top_k": 5
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.vector.search.md

## Upsert Vector (`ai.vector.upsert` 1.0.0)

Status: experimental. Calls a backend vector upsert endpoint that does not exist yet: nothing is stored.

Inserts or Updates records in a Vector Database.

Ports: `success` (default), `error`

Config:

- `index` (string, required)

In expressions (later nodes read its output; use your node's label instead of "Upsert Vector"):

- `$("Upsert Vector").item.json.count` (number): Number of records UPSERTED.
- `$("Upsert Vector").item.json.__port` (string): returned by the worker, not suggested by the editor.

How it works: Experimental. Sends `index` and `vectors` to a backend vector-upsert endpoint that does not exist yet, so nothing is stored today; the call fails and the run fails with it.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Merges the incoming item with the config and requires `index` and a non-empty `vectors` array; a missing one is thrown.
3. POSTs `{ index, vectors }` to the backend. A 404 is thrown as `Upsert service not available on Backend`.
4. If the backend answered with success, it would return `{ __port: "success", count }` with no `port`; the engine would route to `out`, which this node does not declare, so `success` edges would not run.

Ports at runtime:

- `success`: Never fires: even a successful call is routed to the undeclared `out`. Shape the code would return: Data: `{"__port":"success","count":2}`
- `error`: Never returned as an envelope: every failure is thrown and fails the run.

Errors:

- `Missing 'index' config. Set a target index in the node configuration.` → `error`: Thrown, not returned as an envelope: the engine marks the run as failed, unless the node sits inside a `flow.try` scope, which receives the error on its catch branch.
- `Missing or empty 'vectors' input. Provide at least one vector record.` → `error`: Thrown, not returned as an envelope: the engine marks the run as failed, unless the node sits inside a `flow.try` scope, which receives the error on its catch branch.
- `Upsert service not available on Backend` → `error`: The backend does not expose the vector-upsert endpoint yet (HTTP 404). Thrown: the run fails unless a `flow.try` scope catches it.

Config behaviour in the code:

- `vectors`: Read from the incoming item (or a `vectors` config key, which may be an expression). Each record is `{ id, values, metadata }`; records are sent as they are, without validation.

Notes and limits:

- Not implemented on the backend: there is no vector store to write to. Do not use this node in production workflows.
- The backend request has no timeout set.

Example node:

```json
{
  "node_id": "node-vector-upsert",
  "label": "Store embeddings",
  "operator_slug": "ai.vector.upsert",
  "operator_version": "1.0.0",
  "config": {
    "index": "handbook"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.vector.upsert.md

## XLSX Text Extraction (`ai.xlsx.extract.text` 1.0.0)

Status: available

Extracts tabular data from Microsoft Excel (.xlsx) workbooks using openpyxl.

Ports: `extracted` (default), `empty`, `error`

In expressions (later nodes read its output; use your node's label instead of "XLSX Text Extraction"):

- `$("XLSX Text Extraction").item.json.text` (string)
- `$("XLSX Text Extraction").item.json.chars` (number)
- `$("XLSX Text Extraction").item.json.empty` (boolean)
- `$("XLSX Text Extraction").item.json.method` (string)
- `$("XLSX Text Extraction").item.json.metadata` (object)
- `$("XLSX Text Extraction").item.json.metadata.sheets_total` (number): returned by the worker, not suggested by the editor.
- `$("XLSX Text Extraction").item.json.metadata.sheets_with_data` (number): returned by the worker, not suggested by the editor.
- `$("XLSX Text Extraction").item.json.metadata.sheet_names` (array): returned by the worker, not suggested by the editor.

How it works: Reads a .xlsx workbook with openpyxl and renders every sheet that has data as a Markdown table under a `## Sheet: <name>` heading.

1. Resolves the node config: expressions in config keys are evaluated against the run; the incoming item is used as-is.
2. Reads `content_base64` or `file_path` from the config first, then from the incoming item. If neither is present it returns `error`.
3. Opens the workbook in values mode: formula cells give the value cached in the file, not the formula.
4. For each sheet in workbook order, drops fully empty rows, pads rows to the widest one, uses the first remaining row as the header and escapes `|` in cells.
5. Sheets with no data are skipped and only counted in `metadata`.
6. If the script fails it returns `error` with the Python message and stderr. Otherwise `empty: true` goes out through `empty` and any other result through `extracted`.

Ports at runtime:

- `extracted`: At least one sheet has data. Data: `{"text":"## Sheet: Sales\n\n| Region | Total |\n| --- | --- |\n| North | 1200 |\n| South | 980.5 |","chars":84,"empty":false,"method":"openpyxl","metadata":{"sheets_total":2,"sheets_with_data":1,"sheet_names":["Sales","Notes"]}}`
- `empty`: No sheet has data. Same shape with `text: ""` and `empty: true`. Data: `{"text":"","chars":0,"empty":true,"method":"openpyxl","metadata":{"sheets_total":1,"sheets_with_data":0,"sheet_names":["Sheet1"]}}`
- `error`: The input is missing or the script fails. `data` is `{ error }` or `{ error, stderr }`. Data: `{"error":"File is not a zip file","stderr":""}`

Errors:

- `Either content_base64 or file_path is required.` → `error`: Neither the config nor the incoming item has `content_base64` or `file_path`. Map the file from the previous node.
- `Either content_base64 or file_path is required` → `error`: Raised by the Python script when `file_path` does not exist on the orchestrator host. Data also carries `stderr`.
- `<exception message from the Python library>` → `error`: The file could not be read as a .xlsx workbook (corrupt, encrypted or another format). `data.stderr` has the details.
- `Python timed out after <timeout_ms>ms` → `error`: The script exceeded `execution.timeout_ms`. Raise it or process fewer pages.
- `Python runtime not available (ENOENT)` → `error`: No Python interpreter is available on the orchestrator host.

Config behaviour in the code:

- `execution.timeout_ms`: Timeout of the Python subprocess. When unset the code uses 120000 ms (the schema shows 300000 as the default).
- `content_base64 / file_path`: Not declared in the config schema, but read from the config before the incoming item. Use them to point at a file with an expression, e.g. `{{ $json.attachment.content_base64 }}`.

Notes and limits:

- Cell values are written as plain Python strings, not with Excel display formats: a date comes out as `2026-01-15 00:00:00` and 25% as `0.25`.
- Formulas are never computed. A workbook saved without cached values (for example, generated by a script) yields empty cells for its formulas.
- Not implemented, although the description mentions them: merged-cell and frozen-pane annotations, and workbook properties (title, author, creation date).
- Only .xlsx is supported; legacy .xls files fail.
- `file_path` is a path on the orchestrator host. `content_base64` wins when both are present.
- The extraction runs in a Python subprocess. On first use the orchestrator creates a virtual environment and installs the pinned requirements, which can take minutes; later runs reuse it.
- The Python result is limited to 50 MB of output; above it the node leaves through `error`.
- The engine does not apply `execution.retryOnFail`, `maxTries`, `waitBetweenTries` or `continueOnFail` to this node. Handle failures by wiring the `error` port.

Example node:

```json
{
  "node_id": "node-xlsx-text",
  "label": "Read workbook",
  "operator_slug": "ai.xlsx.extract.text",
  "operator_version": "1.0.0",
  "config": {
    "execution": {
      "timeout_ms": 120000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/ai.xlsx.extract.text.md
