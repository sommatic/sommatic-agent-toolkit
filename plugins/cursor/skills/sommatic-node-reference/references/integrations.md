# integrations nodes

## AWS - S3 Storage (`integrations.aws.s3.storage` 1.0.0)

Status: available

Upload, download, list, and delete objects on Amazon S3 or S3-compatible storage.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for your S3-compatible storage account. Accepts credentials of type `object` (or `basic-auth` / `custom`) with fields `{ accessKeyId, secretAccessKey, region?, endpoint? }`. AWS does not support `connection-string` style credentials.
- `bucket` (string, required, expression): Name of the S3 bucket to operate on.
- `operation` (string, required) one of `getObject`, `putObject`, `listObjects`, `deleteObject`: The storage operation to perform.
- `key` (string, expression): Path/key of the object in the bucket (e.g., "reports/2024/summary.pdf").
- `body` (string, expression): Content to upload as the object body (string or base64).

In expressions (later nodes read its output; use your node's label instead of "AWS - S3 Storage"):

- `$("AWS - S3 Storage").item.json.result` (object): S3 operation result or metadata

How it works: Runs one S3 operation (getObject, putObject, listObjects or deleteObject) against an S3-compatible bucket with the AWS SDK v3 and returns the SDK result under `result`.

1. Resolves the expressions of the node config. When `connection_id`, `bucket`, `operation`, `key` or `body` is empty, the worker reads the field of the same name from the incoming item (`$json`).
2. Requires `connection_id`, `bucket` and `operation`.
3. Resolves the credential on the server. Accepted types: `object`, `basic-auth` or `custom`, with `accessKeyId` and `secretAccessKey` (or `access_key_id` / `secret_access_key`), and optional `region` (default `us-east-1`) and `endpoint`. A custom `endpoint` switches the client to path-style addressing.
4. Sends the command: `getObject` reads `key` and returns its body as a UTF-8 string; `putObject` uploads `body` to `key`; `listObjects` lists the bucket using `key` as the prefix; `deleteObject` deletes `key`.
5. Returns `{ result }` on `out`. Any failure, including validation errors, is returned as `{ error }` on `error`; the node never throws.

Ports at runtime:

- `out`: The S3 call succeeded. `result` is the object body as a string for `getObject`, and the raw SDK response (for example `Contents`, `KeyCount`, `IsTruncated` for `listObjects`, or `ETag` for `putObject`) for the other operations. Data: `{"result":"order_id,total\nord_123,129.99\n"}`
- `error`: Validation, credential resolution or the S3 call failed. Data: `{"error":"The specified key does not exist."}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item. The same pattern applies to `bucket is required` and `operation is required`.
- `Unknown operation: <operation>` → `error`: `operation` is not one of getObject, putObject, listObjects or deleteObject (the names are case-sensitive).
- `Credential <connection_id> has unsupported type '<type>' for integrations.aws.s3.storage. Use 'object' with { accessKeyId, secretAccessKey, region?, endpoint? }.` → `error`: The credential is a `connection-string` or `api-key`. Store it as an `object` credential.
- `Credential <connection_id> missing accessKeyId / secretAccessKey` → `error`: The credential secret lacks one of the two keys.
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist, is not available to this organization, or the backend could not be reached.
- `The specified key does not exist.` → `error`: S3 error for `getObject` on a missing key. Other S3 errors (AccessDenied, NoSuchBucket) are passed through the same way.

Config behaviour in the code:

- `key`: For `listObjects` it is used as the `Prefix` (empty lists the whole bucket), although the form only shows it for the other operations.
- `body`: Uploaded as-is. A base64 string is stored as text; the worker does not decode it.
- `connection_id`: A value starting with `{` is parsed as inline JSON settings (`accessKeyId`, `secretAccessKey`, `region`, `endpoint`) and the vault is skipped. This exists for local tests; use a stored credential in workflows.

Notes and limits:

- `listObjects` returns a single page (at most 1,000 keys per the S3 API). No continuation token is sent, so check `IsTruncated` and narrow the prefix for larger listings.
- `getObject` decodes the body as text. Binary objects (PDF, images) are not returned intact.
- No retries: a failed call goes straight to `error`.

Example node:

```json
{
  "node_id": "node-read-report",
  "label": "Read daily report",
  "operator_slug": "integrations.aws.s3.storage",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "bucket": "reports",
    "operation": "getObject",
    "key": "daily/{{ $json.date }}.csv"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.aws.s3.storage.md

## Azure - Blob Storage (`integrations.microsoft.azure.blob` 1.0.0)

Status: available

Upload, download, list, and delete blobs (files) on Azure Blob Storage containers.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for Azure Blob Storage. Accepts credentials of type `connection-string` (DefaultEndpointsProtocol=...;AccountName=...;AccountKey=...;) or `basic-auth` (accountName + accountKey).
- `container` (string, required, expression): Name of the blob container to operate on.
- `operation` (string, required) one of `download`, `upload`, `list`, `delete`: The storage operation to perform.
- `blobName` (string, expression): Path/name of the blob (e.g., "reports/2024/summary.pdf").
- `content` (string, expression): Content to upload as blob body (string or base64).

In expressions (later nodes read its output; use your node's label instead of "Azure - Blob Storage"):

- `$("Azure - Blob Storage").item.json.result` (object): Blob operation result
- `$("Azure - Blob Storage").item.json.result.url` (string): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.blob_name` (string): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.container` (string): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.etag` (string): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.last_modified` (string): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.request_id` (string): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.version_id` (null): returned by the worker, not suggested by the editor.
- `$("Azure - Blob Storage").item.json.result.content_md5` (null): returned by the worker, not suggested by the editor.

How it works: Runs one Azure Blob Storage operation (download, upload, list or delete) on a container and returns the result under `result`. Transient storage failures are retried with bounded exponential backoff.

1. Resolves the expressions of the node config. When `connection_id`, `operation`, `container`, `blobName` or `content` is empty, the worker reads the field of the same name from the incoming item (`$json`). `operation` defaults to `download`.
2. Builds the storage client from: a raw connection string placed in `connection_id` (it contains `DefaultEndpointsProtocol=`, `AccountName=` or `UseDevelopmentStorage=true`); a `connection-string` credential; or a `basic-auth` / `object` credential with `accountName` and `accountKey` (or `password`), which targets `https://<accountName>.blob.core.windows.net`.
3. Runs the operation: `download` reads the whole blob as a string; `upload` writes `content` to `blobName` (overwriting it) and returns its URL without query string, `etag`, `last_modified`, `request_id`, `version_id` and `content_md5`; `list` returns every blob name in the container; `delete` removes `blobName` and returns the SDK response.
4. Retries only the storage call (not credential resolution) on network errors (ETIMEDOUT, ECONNRESET, ECONNREFUSED, ENOTFOUND…), HTTP 429, HTTP 5xx and timeouts. Authentication and other 4xx errors are not retried.
5. Returns `{ result }` on `out`. Any failure is returned as `{ error }` on `error`; the node never throws.

Ports at runtime:

- `out`: The operation succeeded. `result` is a string (`download`), an object with the blob URL and metadata (`upload`), an array of blob names (`list`) or the SDK delete response (`delete`). Data: `{"result":{"url":"https://myaccount.blob.core.windows.net/documents/inbound/ord_123.json","blob_name":"inbound/ord_123.json","container":"documents","etag":"\"0x8DD0E5C2A1B3F00\"","last_modified":"2026-11-26T14:03:11.000Z","request_id":"5f1c7a2e-001e-0045-2b3c-3e0f8b000000","version_id":null,"content_md5":null}}`
- `error`: Validation, credential resolution or the storage call failed after the allowed attempts. Data: `{"error":"blobName required for upload"}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item. `container is required` works the same way.
- `blobName required for <operation>` → `error`: `upload`, `download` and `delete` need `blobName`.
- `Unknown operation: <operation>` → `error`: `operation` is not download, upload, list or delete.
- `Credential <connection_id> has unsupported type '<type>' for integrations.microsoft.azure.blob. Use 'connection-string' or 'basic-auth'.` → `error`: The credential type cannot be mapped to a storage account. Use a `connection-string` or `basic-auth` credential.
- `Credential <connection_id> (type '<type>') missing accountName / accountKey` → `error`: A structured credential lacks the account name or key.
- `Cannot read properties of undefined (reading 'length')` → `error`: `upload` was run without `content`.
- `The specified blob does not exist.<…>` → `error`: Azure error for `download` or `delete` on a missing blob; other Azure errors are passed through the same way.

Config behaviour in the code:

- `execution`: Not declared in this node's schema, but read: `retryOnFail: false` means one attempt; otherwise `maxTries` is used (default 3) and `waitBetweenTries` is the base backoff. Without any setting the storage call is tried up to 3 times.
- `http_retry_max_attempts`: Undeclared. When set, it overrides the number of attempts. Always clamped to 1–5.
- `http_retry_backoff_ms`: Undeclared. Base wait in ms (default 1000), doubled on each attempt plus up to 250 ms of random jitter.
- `http_retry_max_wait_ms`: Undeclared. Cap for each wait (default 20000, never more than 30000).
- `content`: Uploaded as a string with `content.length` as its length, counted in characters, not bytes. Encode non-ASCII text as base64 before uploading.

Notes and limits:

- Retries are safe because every operation is idempotent: upload overwrites the same name, download and list are reads, and repeating a delete is harmless.
- The Azure SDK's own retries are disabled; the worker's policy is the only retry layer.
- `download` decodes the blob as text, so binary content is not returned intact. `list` has no prefix filter and reads every page of the container.

Example node:

```json
{
  "node_id": "node-store-order",
  "label": "Store order JSON",
  "operator_slug": "integrations.microsoft.azure.blob",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "container": "documents",
    "operation": "upload",
    "blobName": "inbound/{{ $json.order_id }}.json",
    "content": "{{ $json.serialized_order }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.microsoft.azure.blob.md

## Azure - CosmosDB (`integrations.microsoft.azure.cosmos` 1.0.0)

Status: available

Execute queries and CRUD operations on Azure CosmosDB NoSQL containers.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for Azure CosmosDB (SQL API). Accepts credentials of type `connection-string` (AccountEndpoint=...;AccountKey=...;) or `basic-auth` (endpoint + key).
- `database` (string, required, expression): Name of the CosmosDB database.
- `container` (string, required, expression): Name of the container to operate on.
- `operation` (string) one of `query`, `read`, `upsert`, `delete`: The database operation to perform.
- `query` (string, expression): SQL query to execute against the container (e.g., "SELECT * FROM c WHERE c.status = @status").
- `parameters` (array): Array of { name, value } objects for parameterized SQL queries.
- `item` (object, expression): The document object to upsert into the container.
- `partitionKey` (string, expression): Partition key value for the target document.

In expressions (later nodes read its output; use your node's label instead of "Azure - CosmosDB"):

- `$("Azure - CosmosDB").item.json.result` (object): Cosmos response Resource or FeedResponse

How it works: Runs one Azure Cosmos DB (SQL API) operation on a container: a parameterized SQL query, a point read, an upsert or a delete, and returns the result under `result`.

1. Resolves the expressions of the node config. Empty `connection_id`, `database`, `container`, `operation`, `query`, `parameters` and `partitionKey` fall back to the field of the same name in the incoming item; `item` is taken from the config only when it has at least one key. `operation` defaults to `query`.
2. Resolves the account endpoint and key from: a raw `AccountEndpoint=…;AccountKey=…;` string in `connection_id`; a `connection-string` credential with that format; or a `basic-auth` / `object` credential with `endpoint` and `key` (or `password` / `accountKey`).
3. Runs the operation: `query` executes `query` with `parameters` and reads every page; `read` and `delete` address `item.id` with `partitionKey` (defaults to `item.id`); `upsert` writes `item`.
4. Returns `{ result }` on `out`: an array of documents for `query`, the document for `read` and `upsert`, and `{ deleted: true, id }` for `delete`. Failures are returned as `{ error }` on `error`.

Ports at runtime:

- `out`: The operation succeeded. A query with no matches also leaves here, with `result: []`. Data: `{"result":[{"id":"ord_123","status":"open","total":129.99,"_rid":"q7x1AKl0VxsBAAAAAAAAAA==","_etag":"\"0b00a5c1-0000-0100-0000-6745f2b30000\"","_ts":1764165811}]}`
- `error`: Validation, credential resolution or the Cosmos call failed. Data: `{"error":"Query string required for query operation"}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item.
- `Query string required for query operation` → `error`: `operation` is `query` and `query` is empty.
- `item.id required for <read|delete>` → `error`: `read` and `delete` need `item` with an `id`. Set `item` to `{ "id": "…" }` even though the form only shows it for upsert.
- `item object required for upsert` → `error`: `upsert` without a document.
- `Unsupported operation: <operation>` → `error`: `operation` is not query, read, upsert or delete.
- `Invalid Cosmos SQL connection string format` → `error`: The connection string lacks `AccountEndpoint=` or `AccountKey=`.
- `Credential <connection_id> (type '<type>') missing endpoint / key` → `error`: A structured credential lacks the endpoint or the key.

Config behaviour in the code:

- `item`: Used by `read` and `delete` (only its `id`) as well as by `upsert` (the whole document). An empty object is treated as missing and replaced by the incoming item's `item` field.
- `partitionKey`: Ignored by `upsert` (the SDK takes the partition key from the document). For `read` and `delete` it defaults to `item.id`, which is only correct when the container is partitioned by `/id`.
- `parameters`: Array of `{ "name": "@status", "value": "open" }` objects matching the `@` placeholders in `query`.

Notes and limits:

- `query` loads every page into memory. Add `TOP` or `OFFSET … LIMIT` to bound large containers.
- A `read` of a missing document does not fail: the SDK returns no resource, so the node leaves through `out` without a `result` value.
- There is no `empty` port and the worker adds no retries of its own.

Example node:

```json
{
  "node_id": "node-open-orders",
  "label": "Find open orders",
  "operator_slug": "integrations.microsoft.azure.cosmos",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "database": "sales",
    "container": "orders",
    "operation": "query",
    "query": "SELECT * FROM c WHERE c.status = @status",
    "parameters": [
      {
        "name": "@status",
        "value": "open"
      }
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.microsoft.azure.cosmos.md

## Azure - AI Document Intelligence (`integrations.microsoft.azure.document-intelligence` 1.0.0)

Status: available

Execute layout analysis, form understanding, and structured extraction on complex documents using Microsoft Azure AI Document Intelligence (formerly Azure Form Recognizer).

Ports: `extracted` (default), `empty`, `error`

Config:

- `connection_id` (string, required): Connection credential with endpoint + api-key for your Azure AI Document Intelligence resource.
- `model` (string) one of `prebuilt-layout`, `prebuilt-invoice`, `prebuilt-receipt`, `prebuilt-tax.us.w2`, `prebuilt-idDocument`, `prebuilt-healthInsuranceCard.us`, `prebuilt-read`: Azure AI Document Intelligence model identifier. Use a built-in prebuilt model or a custom trained model id (custom-<id>).
- `pages` (string, expression): Optional page range filter (e.g. "1-3"). Leave empty for all pages.

In expressions (later nodes read its output; use your node's label instead of "Azure - AI Document Intelligence"):

- `$("Azure - AI Document Intelligence").item.json.text` (string)
- `$("Azure - AI Document Intelligence").item.json.chars` (number)
- `$("Azure - AI Document Intelligence").item.json.empty` (boolean)
- `$("Azure - AI Document Intelligence").item.json.method` (string)
- `$("Azure - AI Document Intelligence").item.json.metadata` (object)
- `$("Azure - AI Document Intelligence").item.json.tables` (array)
- `$("Azure - AI Document Intelligence").item.json.key_value_pairs` (array)
- `$("Azure - AI Document Intelligence").item.json.metadata.model_id` (string): returned by the worker, not suggested by the editor.
- `$("Azure - AI Document Intelligence").item.json.metadata.pages_analyzed` (number): returned by the worker, not suggested by the editor.
- `$("Azure - AI Document Intelligence").item.json.metadata.tables_count` (number): returned by the worker, not suggested by the editor.
- `$("Azure - AI Document Intelligence").item.json.metadata.key_value_pairs_count` (number): returned by the worker, not suggested by the editor.

How it works: Analyzes a document with Azure AI Document Intelligence using your own resource and returns its text, tables and key-value pairs. Routes to `empty` when no text is found.

1. Resolves the node config. Reads `content_base64` or `file_path` from the config first and then from the incoming item.
2. Requires `connection_id` and one of `content_base64` or `file_path`.
3. Resolves the credential on the server: the secret must contain `apiKey` (or `api_key`) and the endpoint is read from the credential config (`endpoint`) or from the secret.
4. Runs a Python process that calls `begin_analyze_document` with `model` (default `prebuilt-layout`) and the optional `pages` range, and waits for the analysis to finish.
5. Builds `{ text, chars, empty, method, metadata, tables, key_value_pairs }`. Tables become grids of cell text (`rows`) with the page of their first region.
6. Chooses `empty` when the trimmed text is empty, otherwise `extracted`.

Ports at runtime:

- `extracted`: The analysis returned text. Data: `{"text":"INVOICE 2026-0418\nTotal: 129.99 USD","chars":35,"empty":false,"method":"azure-document-intelligence:prebuilt-layout","metadata":{"model_id":"prebuilt-layout","pages_analyzed":1,"tables_count":1,"key_value_pairs_count":0},"tables":[{"page":1,"rows":[["Item","Amount"],["Service","129.99"]]}],"key_value_pairs":[]}`
- `empty`: The analysis succeeded but found no text (for example a blank or image-only page with a model that does not read it). Data: `{"text":"","chars":0,"empty":true,"method":"azure-document-intelligence:prebuilt-layout","metadata":{"model_id":"prebuilt-layout","pages_analyzed":1,"tables_count":0,"key_value_pairs_count":0},"tables":[],"key_value_pairs":[]}`
- `error`: Validation, credential resolution, the Python process or the Azure call failed. Python failures include its `stderr`. Data: `{"error":"Python timed out after 300000ms","stderr":""}`

Errors:

- `connection_id is required.` → `error`: No credential configured.
- `Either content_base64 or file_path is required.` → `error`: The incoming item carries neither field. Also returned by Python when `file_path` does not exist on the orchestrator.
- `connection must provide endpoint + apiKey` → `error`: The credential secret is not an object with `apiKey`, or no endpoint is stored. A plain string api-key secret does not work.
- `Python timed out after <ms>ms` → `error`: The analysis took longer than `execution.timeout_ms` (default 300000).
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist or the backend could not be reached.

Config behaviour in the code:

- `connection_id`: Use an `object` credential whose secret holds `apiKey` and `endpoint` (or put `endpoint` in the credential config).
- `model`: Passed through unchanged, so any model id your resource supports works, including custom models, not only the listed ones.
- `content_base64`: Undeclared in the config schema; normally comes from the incoming item. `file_path` works the same way and wins only when `content_base64` is absent.
- `execution`: Only `timeout_ms` is read (default 300000). The retry settings are not applied.

Notes and limits:

- The first run on a host installs the Python dependencies in a cached virtual environment, which can take minutes.
- `file_path` must exist on the orchestrator's filesystem, for example a file written by `connectors.microsoft.outlook.attachments` in `file` mode.
- Azure usage is billed to your own resource. The worker does not retry.

Example node:

```json
{
  "node_id": "node-read-invoice",
  "label": "Read invoice",
  "operator_slug": "integrations.microsoft.azure.document-intelligence",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "model": "prebuilt-layout",
    "pages": "1-3"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.microsoft.azure.document-intelligence.md

## Azure - AI Speech (`integrations.microsoft.azure.speech` 1.0.0)

Status: available

Execute production-grade Automatic Speech Recognition (ASR) on audio streams using Microsoft Azure AI Speech.

Ports: `extracted` (default), `empty`, `error`

Config:

- `connection_id` (string, required): Connection credential with region + api-key for your Azure AI Speech resource.
- `language` (string, expression): BCP-47 locale (e.g., es-CO, en-US, pt-BR, fr-FR). Leave empty for auto-detection.
- `diarization` (object)
  - `enabled` (boolean): Enable speaker diarization (ConversationTranscriber).
- `custom_vocabulary` (array): Phrase list to bias the recognizer toward names, acronyms, or domain terminology.

In expressions (later nodes read its output; use your node's label instead of "Azure - AI Speech"):

- `$("Azure - AI Speech").item.json.text` (string)
- `$("Azure - AI Speech").item.json.chars` (number)
- `$("Azure - AI Speech").item.json.empty` (boolean)
- `$("Azure - AI Speech").item.json.method` (string)
- `$("Azure - AI Speech").item.json.metadata` (object)
- `$("Azure - AI Speech").item.json.segments` (array)
- `$("Azure - AI Speech").item.json.speakers` (array)
- `$("Azure - AI Speech").item.json.metadata.language` (string): returned by the worker, not suggested by the editor.
- `$("Azure - AI Speech").item.json.metadata.region` (string): returned by the worker, not suggested by the editor.
- `$("Azure - AI Speech").item.json.metadata.diarization_enabled` (boolean): returned by the worker, not suggested by the editor.
- `$("Azure - AI Speech").item.json.metadata.segments_count` (number): returned by the worker, not suggested by the editor.
- `$("Azure - AI Speech").item.json.metadata.speakers_count` (number): returned by the worker, not suggested by the editor.

How it works: Transcribes an audio file with Azure AI Speech using your own resource, optionally with speaker diarization, and returns the text with timed segments. Routes to `empty` when no speech is recognized.

1. Resolves the node config. Reads `content_base64` or `file_path` from the config first and then from the incoming item; requires `connection_id` and one of them.
2. Resolves the credential on the server: the secret must contain `apiKey` (or `api_key`) and `region` is read from the credential config or the secret.
3. Runs a Python process. Base64 content is written to a temporary `audio.wav`; an existing `file_path` is used directly.
4. Recognizes continuously with `language` when set. With `diarization.enabled` it uses the conversation transcriber and tags each segment with `speaker`.
5. Builds `{ text, chars, empty, method, metadata, segments, speakers }` and chooses `empty` when the text is blank, otherwise `extracted`.

Ports at runtime:

- `extracted`: Speech was recognized. Data: `{"text":"Good morning, I am calling about order 123.","chars":43,"empty":false,"method":"azure-speech-diarized","metadata":{"language":"en-US","region":"eastus","diarization_enabled":true,"segments_count":1,"speakers_count":1},"segments":[{"start_ms":420,"duration_ms":2860,"speaker":"Guest-1","text":"Good morning, I am calling about order 123."}],"speakers":[{"id":"Guest-1","segment_indexes":[0]}]}`
- `empty`: Recognition ended without text. A canceled session (for example an invalid key or an unsupported audio format) also ends here, because cancellation stops recognition without raising an error. Data: `{"text":"","chars":0,"empty":true,"method":"azure-speech","metadata":{"language":"en-US","region":"eastus","diarization_enabled":false,"segments_count":0,"speakers_count":0},"segments":[],"speakers":[]}`
- `error`: Validation, credential resolution or the Python process failed. Data: `{"error":"connection must provide region + apiKey"}`

Errors:

- `connection_id is required.` → `error`: No credential configured.
- `Either content_base64 or file_path is required.` → `error`: The incoming item carries neither field.
- `connection must provide region + apiKey` → `error`: The credential secret is not an object with `apiKey`, or no `region` is stored.
- `Python timed out after <ms>ms` → `error`: Transcription took longer than `execution.timeout_ms` (default 900000).

Config behaviour in the code:

- `language`: When empty, no recognition language is set and the Speech SDK default applies; the worker does not configure language auto-detection.
- `custom_vocabulary`: Not applied in this version: the phrase list is attached to a recognizer that is discarded before transcription starts.
- `execution`: Only `timeout_ms` is read (default 900000). The retry settings are not applied.

Notes and limits:

- The audio is read as a WAV file. Convert other formats (MP3, OGG) to WAV before this node.
- `start_ms` and `duration_ms` are in milliseconds. `speakers` lists each speaker id with the indexes of its segments.
- The first run on a host installs the Python dependencies, which can take minutes. Azure usage is billed to your own resource.

Example node:

```json
{
  "node_id": "node-transcribe-call",
  "label": "Transcribe call",
  "operator_slug": "integrations.microsoft.azure.speech",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "language": "en-US",
    "diarization": {
      "enabled": true
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.microsoft.azure.speech.md

## SQL Server - Query (`integrations.microsoft.sqlserver.query` 1.0.0)

Status: available

Execute SQL queries and stored procedures on Microsoft SQL Server databases.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for your SQL Server / Azure SQL instance. Accepts credentials of type `connection-string` (`Server=...;Database=...;User Id=...;Password=...;`) or `basic-auth` (username + password + server + database).
- `sql` (string, required, expression): The SQL statement or stored procedure call to execute (e.g., "SELECT * FROM users WHERE id = @id").
- `parameters` (array): Array of { name, type, value } objects for parameterized query binding.

In expressions (later nodes read its output; use your node's label instead of "SQL Server - Query"):

- `$("SQL Server - Query").item.json.result` (array): Array of rows returned by the query

How it works: Runs one SQL statement on SQL Server or Azure SQL with named `@` parameters and returns the rows of the first record set under `result`.

1. Resolves the expressions of the node config. Empty `connection_id`, `sql` and `parameters` fall back to the field of the same name in the incoming item.
2. Resolves the credential on the server: a `connection-string` credential is passed to the driver as is; a `basic-auth` / `object` credential uses `username` (or `user`), `password`, `server` or `host`, `database` and `port` (default 1433) from the credential config or secret.
3. Connects with encryption on (off only for localhost) and trusts the server certificate.
4. Binds `parameters` as named inputs, runs `sql`, closes the connection and returns `{ result }` with the first record set (an empty array when the statement returns no rows).

Ports at runtime:

- `out`: The statement ran. Queries with no rows and statements such as UPDATE also leave here with `result: []`. Data: `{"result":[{"id":42,"email":"ana@example.com","status":"active"}]}`
- `error`: Validation, credential resolution, the connection or the statement failed. Data: `{"error":"Must declare the scalar variable \"@id\"."}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item.
- `sql query is required` → `error`: `sql` is empty.
- `Credential <connection_id> has unsupported type '<type>' for integrations.microsoft.sqlserver.query. Use 'connection-string' or 'basic-auth'.` → `error`: The credential type is not supported by this node.
- `Must declare the scalar variable "@<name>".` → `error`: `sql` uses a parameter that is not in `parameters`.
- `Login failed for user '<user>'.` → `error`: Wrong user or password in the credential.

Config behaviour in the code:

- `parameters`: Accepts an array of `{ name, value }` or a plain object `{ "id": 42 }`. A `type` field is ignored: the driver infers the SQL type from the JavaScript value. Names are written without `@`.
- `connection_id`: A value containing `;`, `localhost` or `127.0.0.1` is parsed as inline JSON connection settings and the vault is skipped, so a raw ADO-style connection string placed here fails with a JSON parse error. Store connection strings as a `connection-string` credential.

Notes and limits:

- Only the first record set is returned; `rowsAffected` and output parameters are not exposed. Add `OUTPUT` or a final `SELECT` to get values back from a write.
- A new connection is opened and closed on every run. The driver's default timeouts apply and the node does not retry.

Example node:

```json
{
  "node_id": "node-find-customer",
  "label": "Find customer",
  "operator_slug": "integrations.microsoft.sqlserver.query",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "sql": "SELECT id, email, status FROM customers WHERE id = @id",
    "parameters": [
      {
        "name": "id",
        "value": "{{ $json.customer_id }}"
      }
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.microsoft.sqlserver.query.md

## MongoDB - Operation (`integrations.mongodb.operation` 1.0.0)

Status: available

Execute CRUD operations and aggregation pipelines on MongoDB collections.

Ports: `out` (default), `empty`, `error`

Config:

- `connection_id` (string, required): Connection credential for your MongoDB instance. Accepts credentials of type `connection-string` (mongodb:// URI) or `basic-auth` (username + password + host).
- `database` (string, expression): Name of the MongoDB database. Required when the credential connection string does not embed a default database (common for Azure Cosmos DB for MongoDB, which omits the db name from the URI).
- `collection` (string, required, expression): Name of the MongoDB collection to operate on.
- `operation` (string, required) one of `find`, `findOne`, `insertOne`, `insertMany`, `updateOne`, `updateMany`, `deleteOne`, `aggregate`: The database operation to perform.
- `query` (object, expression): MongoDB filter document or aggregation pipeline array.
- `update` (object, expression): Update operators object or document(s) to insert.

In expressions (later nodes read its output; use your node's label instead of "MongoDB - Operation"):

- `$("MongoDB - Operation").item.json.result` (object): Result document(s) or operation status

How it works: Runs one MongoDB operation (find, findOne, insertOne, insertMany, updateOne, updateMany, deleteOne, deleteMany or aggregate) on a collection and returns the driver result under `result`. Connection failures are retried; the operation itself runs once.

1. Resolves the expressions of the node config. Empty `connection_id`, `database`, `collection` and `operation` fall back to the incoming item. The filter is taken from `query`, then `filter`, then the incoming item's `query` or `filter`; the document from `update`, then `document`, then the incoming item. Empty objects `{}` count as missing.
2. Resolves the connection: a `mongodb://` URI in `connection_id`, a `connection-string` credential, or a `basic-auth` / `object` credential with `username`, `password`, `host`, `port` (default 27017), optional `dbName` and `options`. The database is `database`, else the URI path, else the credential's `dbName`.
3. Connects with 10-second server-selection and connect timeouts, retrying only the connection on transient network errors (ECONNREFUSED, ETIMEDOUT, MongoServerSelectionError, MongoNetworkError…).
4. Parses string filters and documents as JSON, then runs the operation. updateOne / updateMany always send `{ $set: <document> }`; aggregate uses the filter as the pipeline when it is an array.
5. Closes the client and returns `{ result: [] }` on `empty` when the result is `null` or an empty array, otherwise `{ result }` on `out`.

Ports at runtime:

- `out`: The operation returned data: documents for find / findOne / aggregate, or the driver's write result (`acknowledged`, `insertedId`, `matchedCount`, `modifiedCount`, `deletedCount`…) for writes. A write that matched nothing still leaves here. Data: `{"result":[{"_id":"6745f2b3c1a9e43d2f0a1b7c","order_id":"ord_123","status":"open"}]}`
- `empty`: find or aggregate returned no documents, or findOne found nothing. Data: `{"result":[]}`
- `error`: Validation, credential resolution, the connection (after retries) or the operation failed. Data: `{"error":"Server selection timed out after 10000 ms"}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item. `collection is required` and `operation is required` work the same way.
- `Could not resolve database name for <connection_id>. Set the 'database' config field explicitly (required for Azure Cosmos DB for MongoDB and any other connection string that does not embed a default database).` → `error`: Neither `database`, the URI path nor the credential provide a database name.
- `Unknown operation: <operation>` → `error`: `operation` is not one of the supported names or aliases.
- `Credential <connection_id> has unsupported type '<type>' for integrations.mongodb.operation. Use 'connection-string' or 'basic-auth'.` → `error`: The credential type is not supported by this node.
- `Server selection timed out after <ms> ms` → `error`: The server could not be reached within the timeout on every attempt.

Config behaviour in the code:

- `update`: For updateOne / updateMany it is always wrapped in `$set`, so update operators such as `$inc` or `$push` are not supported: pass the fields to set. For insertOne / insertMany it is the document (insertMany wraps a single object in an array).
- `query`: A string is parsed as JSON; invalid JSON silently becomes `{}`, which matches every document. Check the filter before running updateMany or deleteMany. For aggregate it must be an array; an object runs an empty pipeline.
- `operation`: Besides the listed values, the code accepts `deleteMany` and the aliases `insert` (insertOne), `update` (updateMany) and `delete` (deleteMany).
- `filter`: Undeclared alias of `query`; `document` is the undeclared alias of `update`.
- `execution`: Not declared in this node's schema, but read for the connection retries: `retryOnFail: false` means one attempt; otherwise `maxTries` (default 3), with `waitBetweenTries` as the base backoff. The undeclared `http_retry_max_attempts` (clamped to 1–5), `http_retry_backoff_ms` (default 1000, doubled per attempt plus up to 250 ms jitter) and `http_retry_max_wait_ms` (default 20000, at most 30000) override them.
- `mongo_server_selection_timeout_ms`: Undeclared. Server-selection timeout in ms (default 10000). `mongo_connect_timeout_ms` sets the connect timeout the same way. Neither limits the operation itself.

Notes and limits:

- Only the connection phase is retried, so a write is never applied twice.
- find and aggregate return every matching document; there is no limit, projection or sort option. Use an aggregate pipeline with `$match`, `$project`, `$sort` and `$limit` to bound the result.
- A new client is opened and closed on every run.

Example node:

```json
{
  "node_id": "node-find-orders",
  "label": "Find open orders",
  "operator_slug": "integrations.mongodb.operation",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "database": "sales",
    "collection": "orders",
    "operation": "find",
    "query": {
      "status": "open",
      "customer_id": "{{ $json.customer_id }}"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.mongodb.operation.md

## OpenAI - GPT-4o Vision (`integrations.openai.gpt-4o.vision` 1.0.0)

Status: available

Invoke OpenAI GPT-4o (Omni) via the Chat Completions API for image understanding, vision-based OCR, and visual reasoning over diagrams and charts.

Ports: `extracted` (default), `empty`, `error`

Config:

- `llm_provider_id` (string, required): Select a vision-capable LlmProvider from the cognitive-assets registry (e.g. an Azure OpenAI GPT-4o deployment).
- `prompt` (string, expression)
- `system_prompt` (string)
- `max_tokens` (number)
- `temperature` (number): Lower values produce more deterministic output, better for OCR-style tasks.

In expressions (later nodes read its output; use your node's label instead of "OpenAI - GPT-4o Vision"):

- `$("OpenAI - GPT-4o Vision").item.json.text` (string)
- `$("OpenAI - GPT-4o Vision").item.json.chars` (number)
- `$("OpenAI - GPT-4o Vision").item.json.empty` (boolean)
- `$("OpenAI - GPT-4o Vision").item.json.method` (string)
- `$("OpenAI - GPT-4o Vision").item.json.metadata` (object)
- `$("OpenAI - GPT-4o Vision").item.json.metadata.llm_provider_id` (string): returned by the worker, not suggested by the editor.
- `$("OpenAI - GPT-4o Vision").item.json.metadata.usage` (object): returned by the worker, not suggested by the editor.

How it works: Sends one image and a prompt to a vision-capable LLM provider registered in Sommatic AI and returns the model's text. The call goes through the Sommatic AI backend, which resolves the provider and its secret.

1. Resolves the node config and requires `llm_provider_id`.
2. Takes the image from `content_base64` (with `content_type`, default `image/png`) or from `image_url`, reading each key from the config first and then from the incoming item. Base64 content is sent as a `data:` URL.
3. Builds a chat request with `system_prompt`, a user message containing `prompt` and the image, `max_tokens` (default 1024) and `temperature` (default 0.2).
4. Calls the backend LLM provider invocation endpoint with a timeout of `execution.timeout_ms` (default 120000).
5. Trims the returned text and builds `{ text, chars, empty, method: "llm.vision", metadata: { llm_provider_id, usage } }`; empty text goes to `empty`, otherwise `extracted`.

Ports at runtime:

- `extracted`: The model returned text. Data: `{"text":"Receipt from Example Store. Total: $42.10. Date: 2026-11-25.","chars":60,"empty":false,"method":"llm.vision","metadata":{"llm_provider_id":"<llm_provider_id>","usage":{"prompt_tokens":1146,"completion_tokens":21,"total_tokens":1167}}}`
- `empty`: The call succeeded but the text is empty. Data: `{"text":"","chars":0,"empty":true,"method":"llm.vision","metadata":{"llm_provider_id":"<llm_provider_id>","usage":{"prompt_tokens":1146,"completion_tokens":0,"total_tokens":1146}}}`
- `error`: Validation failed, the backend answered with HTTP 400 or more or `success: false`, or the request timed out. Data: `{"error":"Either content_base64 or image_url is required."}`

Errors:

- `llm_provider_id is required.` → `error`: No LLM provider selected.
- `Either content_base64 or image_url is required.` → `error`: Neither the config nor the incoming item carries an image.
- `LLM provider invoke returned HTTP <status>` → `error`: The backend rejected the call without a message. When it sends one (for example `LLM Invocation Error (SDK): <detail>`), that message is returned instead.
- `timeout of <ms>ms exceeded` → `error`: The provider did not answer within `execution.timeout_ms`.

Config behaviour in the code:

- `llm_provider_id`: The model is whatever this provider is configured with; the node name does not force GPT-4o. Pick a vision-capable deployment.
- `content_base64`: Undeclared in the config schema; normally comes from the incoming item together with `content_type`. `image_url` is used only when `content_base64` is absent.
- `temperature`: Must be a number; any other type falls back to 0.2. A `max_tokens` of 0 or empty falls back to 1024.
- `execution`: Only `timeout_ms` is read (default 120000). The retry settings are not applied.

Notes and limits:

- The worker never calls OpenAI directly and holds no provider key; usage is billed to the provider's own account.
- `usage` is passed through from the provider response and may be absent. The node does not retry.

Example node:

```json
{
  "node_id": "node-read-receipt",
  "label": "Read receipt image",
  "operator_slug": "integrations.openai.gpt-4o.vision",
  "operator_version": "1.0.0",
  "config": {
    "llm_provider_id": "<llm_provider_id>",
    "prompt": "Extract the store name, total and date from this receipt.",
    "max_tokens": 512,
    "temperature": 0
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.openai.gpt-4o.vision.md

## MySQL - Query (`integrations.oracle.mysql.query` 1.0.0)

Status: available

Execute SQL queries on MySQL and MariaDB databases.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for your MySQL instance. Accepts credentials of type `connection-string` (mysql:// URI) or `basic-auth` (username + password + host + database).
- `sql` (string, required, expression): The SQL statement to execute (e.g., "SELECT * FROM users WHERE id = ?").
- `parameters` (array): Array of values for positional ? parameter binding.

In expressions (later nodes read its output; use your node's label instead of "MySQL - Query"):

- `$("MySQL - Query").item.json.result` (array): Array of rows returned by the query

How it works: Runs one prepared SQL statement on MySQL with positional `?` parameters and returns the rows (or the write result) under `result`.

1. Resolves the expressions of the node config. Empty `connection_id` and `sql` fall back to the incoming item. Parameters are read from the undeclared `params` key, then from the incoming item's `parameters`; the declared `parameters` key is not read.
2. Resolves the connection: a `mysql://` / `mysql2://` URI in `connection_id`, a `connection-string` credential, or a `basic-auth` / `object` credential with `username`, `password`, `host`, `database` and `port` (default 3306). Dates are returned as strings.
3. Runs `sql` as a prepared statement with the parameters (a single value is wrapped in an array) and closes the connection.
4. Returns `{ result }` on `out`: the rows for SELECT (an empty array when none) or the driver's result header (`affectedRows`, `insertId`…) for writes.

Ports at runtime:

- `out`: The statement ran, with or without rows. Data: `{"result":[{"id":42,"email":"ana@example.com","created_at":"2026-11-20 15:04:05"}]}`
- `error`: Validation, credential resolution, the connection or the statement failed. Data: `{"error":"Incorrect arguments to mysqld_stmt_execute"}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item.
- `sql query is required` → `error`: `sql` is empty.
- `Incorrect arguments to mysqld_stmt_execute` → `error`: The number of parameters does not match the `?` placeholders. Common cause: the values were set in `parameters`, which this node ignores; use `params`.
- `Credential <connection_id> has unsupported type '<type>' for integrations.oracle.mysql.query. Use 'connection-string' or 'basic-auth'.` → `error`: The credential type is not supported by this node.

Config behaviour in the code:

- `parameters`: Declared in the schema but not read by the worker. Put the values in `params` instead.
- `params`: Undeclared key that holds the positional values for `?`. A non-array value is sent as a single parameter.

Notes and limits:

- There is no `empty` port: a SELECT with no rows leaves through `out` with `result: []`.
- A new connection is opened and closed on every run; the node does not retry.

Example node:

```json
{
  "node_id": "node-find-customer",
  "label": "Find customer",
  "operator_slug": "integrations.oracle.mysql.query",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "sql": "SELECT id, email, created_at FROM customers WHERE email = ?",
    "params": [
      "{{ $json.email }}"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.oracle.mysql.query.md

## PostgreSQL - Query (`integrations.postgresql.query` 1.0.0)

Status: available

Execute SQL queries on PostgreSQL databases.

Ports: `out` (default), `empty`, `error`

Config:

- `connection_id` (string, required): Credential for your PostgreSQL instance. Accepts credentials of type `connection-string` (postgres:// URI) or `basic-auth` (username + password + host + database).
- `sql` (string, required, expression): The SQL statement to execute (e.g., "SELECT * FROM users WHERE id = $1").
- `parameters` (array): Array of values for positional $1, $2, ... parameter binding.

In expressions (later nodes read its output; use your node's label instead of "PostgreSQL - Query"):

- `$("PostgreSQL - Query").item.json.result` (array): Array of rows returned by the query

How it works: Runs one SQL statement on PostgreSQL with positional `$1, $2…` parameters and returns the rows under `result`, or routes to `empty` when no rows come back.

1. Resolves the expressions of the node config. Empty `connection_id` and `sql` fall back to the incoming item. Parameters are read from `params`, then `parameters`, then the incoming item's `params` or `parameters`.
2. Resolves the connection: a `postgres://` / `postgresql://` URI in `connection_id`, a `connection-string` credential, or a `basic-auth` / `object` credential with `username`, `password`, `host`, `database` and `port` (default 5432).
3. Connects, runs `sql` with the parameters (a single non-array value is wrapped in an array) and closes the connection.
4. Returns `{ result: rows }` on `out`, or `{ result: [] }` on `empty` when no rows are returned.

Ports at runtime:

- `out`: The statement returned at least one row. Data: `{"result":[{"id":42,"email":"ana@example.com","created_at":"2026-11-20T15:04:05.000Z"}]}`
- `empty`: The statement returned no rows. This includes INSERT, UPDATE and DELETE without `RETURNING`. Data: `{"result":[]}`
- `error`: Validation, credential resolution, the connection or the statement failed. Data: `{"error":"relation \"customers\" does not exist"}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item.
- `sql query is required` → `error`: `sql` is empty.
- `bind message supplies <n> parameters, but prepared statement "" requires <m>` → `error`: The number of parameters does not match the `$n` placeholders in `sql`.
- `Credential <connection_id> has unsupported type '<type>' for integrations.postgresql.query. Use 'connection-string' or 'basic-auth'.` → `error`: The credential type is not supported by this node.

Config behaviour in the code:

- `params`: Undeclared alias of `parameters` that takes precedence when both are set.
- `connection_id`: With a connection string, TLS is used without certificate verification except for localhost (no TLS). With a structured credential, TLS is used only when the credential config sets `ssl`.

Notes and limits:

- Use `RETURNING` on writes if you need `out`; otherwise they always route to `empty`.
- A new connection is opened and closed on every run; the node does not retry.

Example node:

```json
{
  "node_id": "node-find-customer",
  "label": "Find customer",
  "operator_slug": "integrations.postgresql.query",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "sql": "SELECT id, email, created_at FROM customers WHERE email = $1",
    "parameters": [
      "{{ $json.email }}"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.postgresql.query.md

## Redis - Command (`integrations.redis.command` 1.0.0)

Status: available

Execute commands on a Redis key-value store.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for your Redis instance. Accepts credentials of type `connection-string` (redis:// URI) or `basic-auth` (password + host + port).
- `command` (string, required, expression): Redis command to execute (e.g., GET, SET, HGET, LPUSH, DEL).
- `args` (array): Command arguments (e.g., key, value, field name).

In expressions (later nodes read its output; use your node's label instead of "Redis - Command"):

- `$("Redis - Command").item.json.result` (object): Redis command response

How it works: Sends one raw Redis command (GET, SET, HGET, LPUSH, DEL…) with its arguments and returns the Redis reply under `result`.

1. Resolves the expressions of the node config. Empty `connection_id` and `command` fall back to the incoming item; `args` falls back when it is missing or an empty array.
2. Resolves the connection: a `redis://` URL in `connection_id`, a `connection-string` credential (any URL the client accepts, including `rediss://`), or a `basic-auth` / `object` credential with `host`, `port` (default 6379) and optional `password`.
3. Upper-cases `command`, drops `null` / `undefined` arguments, converts the rest with `String()` and sends the command as is.
4. Disconnects and returns `{ result }` on `out` with the reply: a string, a number, `null` or an array, depending on the command.

Ports at runtime:

- `out`: Redis replied. A GET on a missing key also leaves here, with `result: null`. Data: `{"result":"{\"status\":\"open\",\"total\":129.99}"}`
- `error`: Validation, credential resolution, the connection or the command failed. Data: `{"error":"WRONGTYPE Operation against a key holding the wrong kind of value"}`

Errors:

- `connection_id is required` → `error`: No credential in the config or in the incoming item.
- `command is required` → `error`: `command` is empty.
- `Credential <connection_id> (type '<type>') missing host` → `error`: A structured credential lacks `host`.
- `ERR <Redis error message>` → `error`: Redis rejected the command (unknown command, wrong number of arguments…); the message is passed through.

Config behaviour in the code:

- `args`: Every argument is converted with `String()`: an object becomes `[object Object]`. Serialize JSON values to a string before passing them.
- `connection_id`: A structured credential builds a plain `redis://` URL without TLS and without a username. For TLS or ACL users, store the full URL as a `connection-string` credential.

Notes and limits:

- A new connection is opened and closed on every run; the node does not retry. Non-idempotent commands such as INCR or LPUSH run exactly once per execution.

Example node:

```json
{
  "node_id": "node-cache-order",
  "label": "Read cached order",
  "operator_slug": "integrations.redis.command",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "command": "GET",
    "args": [
      "order:{{ $json.order_id }}"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/integrations.redis.command.md
