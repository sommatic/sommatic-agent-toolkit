# io nodes

## Desktop Clipboard (`io.desktop.clipboard` 1.0.0)

Status: available

Read/Write to System Clipboard.

Ports: `out` (default), `error`

Config:

- `operation` (string, required) one of `read`, `write`
- `content` (string): Content to write

In expressions (later nodes read its output; use your node's label instead of "Desktop Clipboard"):

- `$("Desktop Clipboard").item.json.result` (string): Clipboard content (read) or success status (write)

How it works: Reads the text in the system clipboard, or writes text to it, on the machine that runs the worker.

1. Resolves the node config. `operation` and `content` fall back to the same keys of the incoming payload when they are empty in the config; `operation` defaults to `read`.
2. With `write`, writes `content` (an empty string when missing) to the clipboard and returns `{ result: { written: true } }`.
3. Any other value of `operation` reads the clipboard and returns its text as `result`.
4. Any failure of the clipboard access leaves through `error`.

Ports at runtime:

- `out`: The clipboard was read (`result` is its text) or written (`result` is `{ written: true }`). Data: `{"result":"INV-2026-0042"}`
- `error`: The clipboard could not be accessed. Data: `{"error":"<clipboard error message>"}`

Errors:

- `<clipboard error message>` → `error`: The machine that runs the worker has no desktop session or clipboard utility available (for example, a headless server). Run this node only where a desktop session exists.

Config behaviour in the code:

- `operation`: Only `write` writes; every other value, including an unknown one, reads the clipboard.

Notes and limits:

- The node acts on the clipboard of the host where the orchestrator worker runs, not on the user's browser.
- Only text is supported. A write replaces the whole clipboard content.

Example node:

```json
{
  "node_id": "node-copy-invoice-number",
  "label": "Copy invoice number",
  "operator_slug": "io.desktop.clipboard",
  "operator_version": "1.0.0",
  "config": {
    "operation": "write",
    "content": "{{ $json.invoice_number }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.desktop.clipboard.md

## Desktop Input (HID) (`io.desktop.input` 1.0.0)

Status: available

Simulate Keyboard/Mouse input.

Ports: `out` (default), `error`

Config:

- `type` (string, required) one of `keyboard`, `mouse`
- `action` (string, required) one of `type`, `click`, `move`, `keyTap`
- `payload` (object): { text, x, y, key, modifier }

In expressions (later nodes read its output; use your node's label instead of "Desktop Input (HID)"):

- `$("Desktop Input (HID)").item.json.success` (boolean)

How it works: Simulates one keyboard or mouse action (type text, tap a key, move the pointer or left-click) on the machine that runs the worker.

1. Checks that the native input module is loaded; if not, leaves through `error` without doing anything.
2. Resolves the config. `type` (default `keyboard`) and `action` fall back to the same keys of the incoming payload.
3. Reads the action arguments `text`, `x`, `y`, `key` and `modifier` from `payload.payload`, else from `payload`. When the node config has no `payload`, `payload` is the incoming data.
4. Keyboard: `type` types `text`; `keyTap` taps `key` with an optional `modifier` (string or array). Mouse: `move` moves to (`x`, `y`), defaulting to 0; `click` left-clicks at the current position.
5. Returns `{ success: true }` through `out`.

Ports at runtime:

- `out`: The action ran. Also fires when the `type`/`action` combination matches nothing, in which case nothing was simulated. Data: `{"success":true}`
- `error`: The native input module is not available, or the action failed (for example, an invalid key name). Data: `{"error":"RobotJS Native Module not available in this environment"}`

Errors:

- `RobotJS Native Module not available in this environment` → `error`: The native input library could not be loaded on the host (no desktop session or unsupported platform). Run the node on a machine with a desktop session.
- `<input library error message>` → `error`: The library rejected the arguments, typically a missing or unknown `key` for `keyTap`. Pass a valid key name.

Config behaviour in the code:

- `action`: Valid pairs: `keyboard` + `type`/`keyTap`, `mouse` + `move`/`click`. Any other pair is a silent no-op that still leaves through `out`.
- `payload`: Holds the action arguments `{ text, x, y, key, modifier }`. A nested `payload.payload` takes precedence. `click` ignores `x` and `y`; move first.

Notes and limits:

- Input is injected into the active desktop session of the host that runs the worker; whatever window has focus receives it.
- One node performs exactly one action. Chain several nodes for a sequence (for example `move`, then `click`, then `type`).

Example node:

```json
{
  "node_id": "node-type-reference",
  "label": "Type reference",
  "operator_slug": "io.desktop.input",
  "operator_version": "1.0.0",
  "config": {
    "type": "keyboard",
    "action": "type",
    "payload": {
      "text": "{{ $json.reference }}"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.desktop.input.md

## OS Notification (`io.desktop.notify` 1.0.0)

Status: available

Show system notification.

Ports: `out` (default), `error`

Config:

- `title` (string)
- `message` (string, required)
- `icon` (string): Path to icon
- `appName` (string)

In expressions (later nodes read its output; use your node's label instead of "OS Notification"):

- `$("OS Notification").item.json.response` (string): Notification dispatch result

How it works: Shows a native operating-system notification on the machine that runs the worker and returns the notifier's response.

1. Resolves the config. `title`, `message`, `icon` and `appName` fall back to the same keys of the incoming payload.
2. Sends the notification with `title` (default `Alert`), `message`, `icon` and `appName` as the application id.
3. Waits for the notifier callback: success leaves through `out` with `{ response }`, a failure through `error`.

Ports at runtime:

- `out`: The notifier accepted the notification. `response` is the value the platform notifier reports. Data: `{"response":"<notifier response>"}`
- `error`: The notifier failed. `error` is the error object passed by the notifier, or a message if the call threw. Data: `{"error":"<notifier error>"}`

Errors:

- `<notifier error>` → `error`: The host has no notification service available (for example, a headless server). Run the node on a machine with a desktop session.

Config behaviour in the code:

- `appName`: The schema default `Sommatic Orchestrator` is not applied by the code; when empty, no application id is sent.
- `message`: Declared as required but not validated by the worker; always set it.

Notes and limits:

- The notification appears on the host that runs the orchestrator worker, not in the Sommatic AI web client. Use a task or a message node to reach users.
- When persisted, an error object from the notifier may serialize as an empty object.

Example node:

```json
{
  "node_id": "node-notify-operator",
  "label": "Notify operator",
  "operator_slug": "io.desktop.notify",
  "operator_version": "1.0.0",
  "config": {
    "title": "Batch finished",
    "message": "{{ $json.processed }} documents processed",
    "appName": "Sommatic Orchestrator"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.desktop.notify.md

## Open File/URL (`io.desktop.open` 1.0.0)

Status: available

Open a file or URL in default system application.

Ports: `out` (default), `error`

Config:

- `target` (string, required): URL or File Path
- `app` (string): Optional specific app name

In expressions (later nodes read its output; use your node's label instead of "Open File/URL"):

- `$("Open File/URL").item.json.opened` (string): Target opened

How it works: Opens a URL or file with the default application, or with a named application, on the machine that runs the worker.

1. Resolves the config. `target` and `app` fall back to the same keys of the incoming payload.
2. Fails through `error` when `target` is empty.
3. Opens `target` with the system default handler, or with the application named in `app`.
4. Returns `{ opened: <target> }` through `out` once the open command was launched.

Ports at runtime:

- `out`: The open command was launched for `target`. Data: `{"opened":"https://app.example.com/reports/2026-11"}`
- `error`: `target` is missing or the open command could not be launched. Data: `{"error":"target is required"}`

Errors:

- `target is required` → `error`: Neither the config nor the incoming payload has a `target`. Set a URL or an absolute file path.
- `<open command error message>` → `error`: The host could not launch the handler or the named `app`. Check that the application exists on that machine.

Notes and limits:

- `out` means the open command was launched, not that the application finished loading the target. A file path that does not exist may still reach `out`, depending on the platform handler.
- The target opens on the host that runs the orchestrator worker, not on the user's device.

Example node:

```json
{
  "node_id": "node-open-report",
  "label": "Open report",
  "operator_slug": "io.desktop.open",
  "operator_version": "1.0.0",
  "config": {
    "target": "https://app.example.com/reports/{{ $json.period }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.desktop.open.md

## Desktop Screenshot (`io.desktop.screenshot` 1.0.0)

Status: available

Capture desktop screenshot.

Ports: `out` (default), `error`

Config:

- `filename` (string): Optional filename to save
- `format` (string) one of `png`, `jpg`

In expressions (later nodes read its output; use your node's label instead of "Desktop Screenshot"):

- `$("Desktop Screenshot").item.json.buffer` (object): Base64 or buffer **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Desktop Screenshot").item.json.path` (string): Path if saved to file **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Desktop Screenshot").item.json.image` (string): returned by the worker, not suggested by the editor.
- `$("Desktop Screenshot").item.json.base64` (string): returned by the worker, not suggested by the editor.
- `$("Desktop Screenshot").item.json.timestamp` (string): returned by the worker, not suggested by the editor.

How it works: Captures the screen of the machine that runs the worker and returns it as a base64 data URI, or saves it to a file and returns the path.

1. Loads the screenshot module; if it is not installed, leaves through `error`.
2. Resolves the config. `format` (default `png`) and `filename` fall back to the same keys of the incoming payload.
3. With `filename`, saves the capture to that path and returns `{ path, timestamp }`.
4. Without `filename`, returns the image in memory as `{ image, base64, timestamp }`: `image` is a `data:image/png` or `data:image/jpeg` URI and `base64` the raw base64 string.

Ports at runtime:

- `out`: The screen was captured. The shape depends on `filename` (see the operation). Data: `{"image":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...","base64":"iVBORw0KGgoAAAANSUhEUgAA...","timestamp":"2026-11-26T15:04:05.000Z"}`
- `error`: The screenshot module is missing or the capture failed. Data: `{"error":"Module screenshot-desktop not available"}`

Errors:

- `Module screenshot-desktop not available` → `error`: The screenshot library is not installed in the runtime that executes the worker.
- `<capture error message>` → `error`: The host has no display to capture, or the target path for `filename` is not writable.

Config behaviour in the code:

- `filename`: Switches the output from an in-memory image to `{ path, timestamp }`. The path is on the host that runs the worker.

Notes and limits:

- The output contract declares `buffer`, but the worker never returns it: use `image` or `base64` (no `filename`) or `path` (with `filename`).
- A full-screen capture in base64 can weigh several megabytes and travels in the run state; prefer `filename` for large screens or many captures.

Example node:

```json
{
  "node_id": "node-capture-screen",
  "label": "Capture screen",
  "operator_slug": "io.desktop.screenshot",
  "operator_version": "1.0.0",
  "config": {
    "format": "png"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.desktop.screenshot.md

## FTP/SFTP Client (`io.ftp` 1.0.0)

Status: available

Transfer files via FTP/SFTP.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the FTP/SFTP server. Accepts credentials of type `basic-auth` (username + password + host + port) or `connection-string` (ftp:// / sftp:// URI).
- `operation` (string, required) one of `list`, `upload`, `download`, `delete`
- `remotePath` (string)
- `localPath` (string): For upload/download
- `fileContent` (string): Direct content for upload

In expressions (later nodes read its output; use your node's label instead of "FTP/SFTP Client"):

- `$("FTP/SFTP Client").item.json.result` (object): FTP operation result (e.g. list, or success)

How it works: Lists, uploads, downloads or deletes one remote file over FTP, FTPS or SFTP, using a credential resolved on the server.

1. Resolves the config. `connection_id`, `operation` (default `list`), `remotePath` and `fileContent` fall back to the same keys of the incoming payload.
2. Resolves the credential: `host` (default `127.0.0.1`), `port`, `protocol` and `secure` come from the credential config; `username` and `password` from its secret.
3. Chooses the protocol: SFTP when the port is 22 or 2222 or `protocol` is `sftp`; otherwise FTP (FTPS when `secure` is true). Without a port in the credential it uses 22 for SFTP and 21 for FTP.
4. Runs the operation: `list` (directory listing of `remotePath`), `upload` (writes `fileContent` to `remotePath`), `download` (reads `remotePath` as UTF-8 text) or `delete`.
5. Returns `{ result }` through `out`, closes the connection, and sends protocol errors to `error`.

Ports at runtime:

- `out`: The operation succeeded. `result` is an array of entries for `list`, `{ content }` for `download`, `{ uploaded: true, path }` for `upload` and `{ deleted: true }` for `delete`. FTP list entries carry the library's file info (`name`, `type` 1 = file, 2 = directory, `size`, `rawModifiedAt`, …); SFTP entries carry only `name`, `type` and `size`. Data: `{"result":[{"name":"orders-2026-11-25.csv","type":1,"size":18342},{"name":"archive","type":2,"size":4096}]}`
- `error`: Login, transfer or path errors, a missing argument for the operation, an unsupported operation, or an SFTP connection that closed early. Data: `{"error":"remotePath is required for download"}`

Errors:

- `connection_id is required` → `error`: Thrown before the worker connects, so the engine fails the node (and the run, unless a `flow.try` scope catches it). Select an FTP or SFTP credential.
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist or cannot be used by this workflow. Also thrown, so the run fails outside a `flow.try` scope.
- `fileContent is required for upload` → `error`: FTP `upload` without content (`remotePath is required for upload` and `remotePath is required for download` are the FTP equivalents for the path; SFTP reports `fileContent is required`).
- `Unsupported operation: <operation>` → `error`: `operation` is not `list`, `upload`, `download` or `delete`.
- `SSH connection closed` → `error`: The SFTP server closed the connection before the operation finished, typically after a rejected login.

Config behaviour in the code:

- `connection_id`: Accepts `basic-auth` credentials whose config holds `host`, `port`, `protocol` (`sftp` to force SFTP) and `secure`, and whose secret holds `username` and `password`. A `connection-string` secret (an `ftp://` URI) is not parsed: host and port must be in the credential config. A value starting with `{` is parsed as inline JSON `{ config, credentials }` instead of a credential id; use it only for local tests.
- `localPath`: Declared but ignored: uploads read `fileContent`, downloads return the content in the output. Nothing is read from or written to the local disk.
- `remotePath`: `list` uses `/` (FTP) or `.` (SFTP) when empty.
- `port`: Not declared. Read only as a hint: when the credential has no port and the node config has `port: 22`, SFTP on port 22 is used.

Notes and limits:

- Downloads are returned as UTF-8 text: binary files are corrupted. Uploads send `fileContent` as text.
- SFTP waits up to 15 s for the handshake. FTP has no explicit timeout beyond the library defaults. There are no retries.
- The credential secret is resolved on the server at run time and never appears in the output.

Example node:

```json
{
  "node_id": "node-download-orders",
  "label": "Download orders file",
  "operator_slug": "io.ftp",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "operation": "download",
    "remotePath": "/outbound/orders-{{ $json.date }}.csv"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.ftp.md

## GraphQL Client (`io.graphql` 1.0.0)

Status: available

Execute GraphQL Query or Mutation.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the GraphQL endpoint. Accepts credentials of type `api-key`, `basic-auth`, or `oauth2` (bearer token).
- `query` (string, required): GraphQL Query/Mutation
- `variables` (object)

In expressions (later nodes read its output; use your node's label instead of "GraphQL Client"):

- `$("GraphQL Client").item.json.data` (object): GraphQL Data
- `$("GraphQL Client").item.json.errors` (array): GraphQL Errors **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("GraphQL Client").item.json.data.order` (object): returned by the worker, not suggested by the editor.

How it works: Sends one GraphQL query or mutation as an HTTP POST to the endpoint of a credential and returns `data`, or the GraphQL `errors` through the error port.

1. Resolves the config. `connection_id`, `query` and `variables` fall back to the same keys of the incoming payload; `connection_id` and `query` are required.
2. Resolves the credential. The endpoint is `config.url` (or `config.endpoint`); extra headers come from `config.headers`.
3. Adds authentication from the secret, first match wins: `token` → `Authorization: Bearer`, `apiKey` → header `config.headerName` (default `x-api-key`), `username` + `password` → `Authorization: Basic`.
4. POSTs `{ query, variables }` as JSON.
5. If the response has a non-empty `errors` array, leaves through `error` with `{ errors }`; otherwise returns `{ data }` through `out`.

Ports at runtime:

- `out`: The server answered 2xx without GraphQL errors. `data` is the `data` field of the GraphQL response. Data: `{"data":{"order":{"id":"ord_123","status":"PAID"}}}`
- `error`: The response carries GraphQL `errors` (data is `{ errors }`), or the request failed (data is `{ error, response }`, with `response` the body of a non-2xx answer). Data: `{"errors":[{"message":"Cannot query field \"stat\" on type \"Order\".","locations":[{"line":1,"column":32}]}]}`

Errors:

- `connection_id is required` → `error`: No credential selected. Pick a GraphQL credential.
- `query is required` → `error`: The query is empty in the config and in the incoming payload.
- `Request failed with status code <status>` → `error`: The server answered non-2xx. `response` holds its body. Check the endpoint and the authentication.
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist or this workflow cannot use it.

Config behaviour in the code:

- `connection_id`: Accepts `basic-auth`, `oauth2` and `object` credentials whose secret is an object with `token`, `apiKey` or `username` + `password`. An `api-key` credential stored as a plain string adds no header. A value starting with `http` is used as the endpoint URL itself, without authentication.
- `variables`: Sent as-is; expressions inside are resolved first.

Notes and limits:

- A response with both `data` and `errors` (partial success) goes to `error` and the partial `data` is dropped.
- No request timeout and no retries are applied.

Example node:

```json
{
  "node_id": "node-fetch-order",
  "label": "Fetch order",
  "operator_slug": "io.graphql",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "query": "query Order($id: ID!) { order(id: $id) { id status } }",
    "variables": {
      "id": "{{ $json.order_id }}"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.graphql.md

## gRPC Client (`io.grpc` 1.0.0)

Status: available

Call gRPC Service method.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the gRPC endpoint. Accepts credentials of type `certificate` (TLS cert + key for mTLS) or `object` (host + .proto path + advanced config).
- `service` (string, required): Service Name
- `method` (string, required): Method Name
- `payload` (object): Request Message

In expressions (later nodes read its output; use your node's label instead of "gRPC Client"):

- `$("gRPC Client").item.json.response` (object): gRPC Response Message
- `$("gRPC Client").item.json.response.order_id` (string): returned by the worker, not suggested by the editor.
- `$("gRPC Client").item.json.response.status` (string): returned by the worker, not suggested by the editor.
- `$("gRPC Client").item.json.response.total_cents` (string): returned by the worker, not suggested by the editor.

How it works: Calls one unary method of a gRPC service described by a `.proto` file available to the orchestrator, using host and proto settings from a credential.

1. Resolves the config. `connection_id`, `service` and `method` fall back to the same keys of the incoming payload.
2. Builds the request message: the configured `payload` when it is a non-empty object; otherwise `payload.payload` of the incoming data, or the whole incoming data.
3. Resolves the credential config: `host` (`host:port`), `protoPath` (a file on the orchestrator file system), optional `packageName` and `secure`.
4. Loads the proto (field names kept as written, longs and enums as strings, defaults filled), finds `packageName` and then `service`, and opens a TLS channel when `secure` is true or a plaintext one otherwise.
5. Calls `method` with the message and, when the secret has `token`, the metadata `Authorization: Bearer <token>`. The reply leaves through `out` as `{ response }`.

Ports at runtime:

- `out`: The method returned a reply. `response` is the decoded reply message. Data: `{"response":{"order_id":"ord_123","status":"CONFIRMED","total_cents":"25000"}}`
- `error`: The call returned a gRPC status error (data is `{ error, code }` with the numeric gRPC code), or the setup failed (data is `{ error }`). Data: `{"error":"14 UNAVAILABLE: No connection established","code":14}`

Errors:

- `protoPath missing in connection config` → `error`: The credential config has no `protoPath`. Add the path of a `.proto` file that exists on the orchestrator host.
- `Package <packageName> not found in proto` → `error`: `packageName` does not match a top-level package of the proto. Only a single-segment name is looked up (`helloworld`, not `acme.orders`).
- `Service <service> not found` → `error`: `service` is not defined in the selected package.
- `Method <method> not found` → `error`: `method` is not a method of the service. Use the name as written in the proto.
- `connection_id is required` → `error`: No credential selected.

Config behaviour in the code:

- `connection_id`: The credential config must hold `host`, `protoPath`, optional `packageName` and `secure`; only `token` is read from the secret. `certificate` credentials are accepted by the picker, but client certificates are not used: TLS uses the system trust store without a client certificate (no mTLS).
- `payload`: The request message. An empty object counts as not set, and the incoming data is sent instead.

Notes and limits:

- Only unary calls are supported; streaming methods are not handled. No deadline is set on the call, and there are no retries.
- The `.proto` file is read from the orchestrator file system on each run; it is not uploaded with the workflow.
- 64-bit integers and enums arrive as strings in `response`.

Example node:

```json
{
  "node_id": "node-confirm-order",
  "label": "Confirm order",
  "operator_slug": "io.grpc",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "service": "OrderService",
    "method": "ConfirmOrder",
    "payload": {
      "order_id": "{{ $json.order_id }}"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.grpc.md

## HTTP Client (`io.http` 1.0.0)

Status: available

Make HTTP Requests.

Ports: `out` (default), `error`

Config:

- `connection_id` (string): Optional credential for the HTTP request. Accepts credentials of type `api-key`, `basic-auth`, `oauth2`, or `object` (custom headers / auth).
- `url` (string, required, expression): Full URL or Path if connection used.
- `method` (string) one of `GET`, `POST`, `PUT`, `PATCH`, `DELETE`
- `headers` (object, expression): HTTP headers as key-value pairs.
- `body` (object, expression): JSON body. Supports {{expressions}}.

In expressions (later nodes read its output; use your node's label instead of "HTTP Client"):

- `$("HTTP Client").item.json.status` (number)
- `$("HTTP Client").item.json.headers` (object)
- `$("HTTP Client").item.json.data` (object): Response Body
- `$("HTTP Client").item.json.data.id` (string): returned by the worker, not suggested by the editor.
- `$("HTTP Client").item.json.data.status` (string): returned by the worker, not suggested by the editor.
- `$("HTTP Client").item.json.headers.content-type` (string): returned by the worker, not suggested by the editor.

How it works: Sends one HTTP request, optionally authenticated with a credential resolved on the server, and retries rate-limit, 5xx and transient network failures with exponential backoff.

1. Resolves the config: expressions in `url`, `headers` and `body` are evaluated against the run.
2. With `connection_id`, resolves the credential: prefixes `config.baseUrl` when `url` does not start with `http`, and adds one auth header from the secret, first match wins: `token` → `Authorization: Bearer`, `username` + `password` → `Authorization: Basic`, `apiKey` → header `config.headerName` (default `x-api-key`).
3. Computes the retry policy (see `http_retry_*` and `execution`).
4. Sends `method` to `url` with `headers` and `body` as the request data, over IPv4. Every status is accepted by the client and classified by the worker.
5. 2xx leaves through `out` with `{ status, data, headers }`. 429 and 5xx are retried while attempts remain, as are transient network errors; anything else leaves through `error` at once.

Ports at runtime:

- `out`: The server answered with a 2xx status. `data` is the parsed response body (JSON when the server sends JSON, otherwise text). Data: `{"status":200,"data":{"id":"ord_123","status":"paid"},"headers":{"content-type":"application/json; charset=utf-8"}}`
- `error`: A non-2xx status after the last attempt (data is `{ status, data, message }`), or a network or setup failure (data is `{ error, response }`). Data: `{"status":404,"data":{"message":"Order not found"},"message":"HTTP Request Failed with status 404"}`

Errors:

- `HTTP Request Failed with status <status>` → `error`: The server answered non-2xx. 4xx other than 429 are never retried; 429 and 5xx reach this port only after the last attempt. `data` holds the response body.
- `<network error message>` → `error`: The connection failed (for example `connect ETIMEDOUT`, `getaddrinfo ENOTFOUND`) on every attempt, or failed with a non-transient error. Check the URL and that the host is reachable from the orchestrator.
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist or this workflow cannot use it. Not retried.

Config behaviour in the code:

- `http_retry_max_attempts`: Not declared in the schema. Total number of attempts, including the first. Wins over `execution`. Values below 1 or not numeric become 1; capped at 5.
- `http_retry_backoff_ms`: Not declared. Base wait in ms (falls back to `execution.waitBetweenTries`, then 1000). Wait before retry n is `base × 2^(n−1)` plus 0–249 ms of jitter, capped by `http_retry_max_wait_ms`.
- `http_retry_max_wait_ms`: Not declared. Upper bound of a single wait, default 20000, never above 30000.
- `execution`: Used only when `http_retry_max_attempts` is absent: `retryOnFail: false` gives 1 attempt; otherwise `maxTries` attempts (default 3). Without an `execution` block the node makes up to 3 attempts. `timeout_ms`, `continueOnFail` and `alwaysOutputData` are not applied by this worker.
- `method`: When empty, the request is sent as GET.
- `connection_id`: The secret must be an object with `token`, `username` + `password` or `apiKey`, as in `basic-auth`, `oauth2` or `object` credentials. An `api-key` credential stored as a plain string adds no header. `config.baseUrl` and `config.headerName` come from the credential config.

Notes and limits:

- Retried statuses: 429 and 500–599. Retried network errors: `ETIMEDOUT`, `ECONNRESET`, `ECONNREFUSED`, `ECONNABORTED`, `ENOTFOUND`, `EAI_AGAIN`, `EPIPE`, `ENETUNREACH`, `EHOSTUNREACH`, and any error whose message contains "timeout".
- Retries resend the same request: make non-idempotent calls (POST, PATCH) safe to repeat, or set `http_retry_max_attempts: 1`.
- The request itself has no timeout; a server that never answers keeps the node waiting.
- Connections are forced to IPv4 and are not kept alive between runs.

Example node:

```json
{
  "node_id": "node-call-erp",
  "label": "Call ERP",
  "operator_slug": "io.http",
  "operator_version": "1.0.0",
  "config": {
    "url": "https://api.example.com/orders/{{ $json.order_id }}",
    "method": "GET",
    "headers": {
      "accept": "application/json"
    },
    "connection_id": "pi-credential-xxxx",
    "http_retry_max_attempts": 3,
    "http_retry_backoff_ms": 1000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.http.md

## Read Email (IMAP) (`io.imap` 1.0.0)

Status: available

Read emails from IMAP server.

Ports: `out` (default), `empty`, `error`

Config:

- `connection_id` (string, required): Credential for the IMAP mail server. Accepts credentials of type `basic-auth` (username + password + host + port).
- `box` (string)
- `searchCriteria` (array): Criteria like UNSEEN, ALL, or ['SINCE', date]
- `markSeen` (boolean)

In expressions (later nodes read its output; use your node's label instead of "Read Email (IMAP)"):

- `$("Read Email (IMAP)").item.json.emails` (array): List of found emails

How it works: Connects to an IMAP mailbox, searches one folder with IMAP criteria and returns the matching messages with subject, sender, date, raw text body and attributes; no match leaves through `empty`.

1. Resolves the config. `connection_id`, `box` (default `INBOX`), `searchCriteria` (default `["UNSEEN"]`) and `markSeen` (default true) fall back to the same keys of the incoming payload; an empty `box` or empty criteria array counts as not set.
2. Resolves the credential: `host`, `port` (default 993) and `tls` (default true) from its config; `username` (or `user`) and `password` (or `pass`) from its secret. Authentication waits up to 10 s.
3. Opens `box`, runs the search and fetches the `HEADER` and `TEXT` parts of every match. With `markSeen`, fetched messages are flagged as read.
4. Maps each message to `{ subject, from, date, body, attributes }` and closes the connection.
5. At least one message leaves through `out` as `{ emails }`; none leaves through `empty` with `{}`.

Ports at runtime:

- `out`: The search matched at least one message. `subject`, `from` and `date` are the first value of each header; `body` is the raw `TEXT` part (MIME source for multipart messages); `attributes` holds the IMAP `uid`, `flags` and `date`. Data: `{"emails":[{"subject":"Invoice INV-2026-0042","from":"Billing <billing@example.com>","date":"Wed, 25 Nov 2026 14:12:09 +0000","body":"Hello,\r\nPlease find the invoice attached.\r\n","attributes":{"uid":1842,"flags":["\\Seen"],"date":"2026-11-25T14:12:09.000Z"}}]}`
- `empty`: The search matched no messages. Data: `{}`
- `error`: Missing `connection_id`, credential, connection, login, folder or search failure. Data is `{ error, details }`, where `details` carries the error `code`, `stack` and its raw serialization. Data: `{"error":"Invalid credentials (Failure)","details":{"code":null,"stack":"<stack>","raw":"<serialized error>"}}`

Errors:

- `connection_id is required (check config or config.payload)` → `error`: No credential in the config nor in the incoming payload. Select an IMAP credential.
- `<IMAP server error>` → `error`: Wrong user or password, the folder in `box` does not exist, or the criteria are invalid. For mail providers that require app passwords, store one in the credential.
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist or this workflow cannot use it.

Config behaviour in the code:

- `searchCriteria`: IMAP search criteria as an array, for example `["UNSEEN"]`, `["ALL"]` or `["UNSEEN", ["SINCE", "2026-11-01"]]`. An empty array falls back to the payload, then to `["UNSEEN"]`.
- `markSeen`: Only an explicit `false` keeps messages unread. With the default `UNSEEN` criteria, this is what keeps the next run from returning the same messages.
- `connection_id`: Accepts `basic-auth` credentials. A value containing `:` or a JSON object is treated as a raw `host:port` for local tests, with the user and password read from the incoming payload.

Notes and limits:

- All matching messages are fetched in one run, with no limit or pagination; narrow `searchCriteria` on large mailboxes.
- Attachments are not extracted: they stay inside the raw MIME `body`.
- Not idempotent with `markSeen: true`: a run changes the mailbox state.

Example node:

```json
{
  "node_id": "node-read-invoices",
  "label": "Read invoice mailbox",
  "operator_slug": "io.imap",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "box": "INBOX",
    "searchCriteria": [
      "UNSEEN"
    ],
    "markSeen": true
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.imap.md

## JSON-RPC Client (`io.jsonrpc` 1.0.0)

Status: available

Call JSON-RPC 2.0 Method.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the JSON-RPC endpoint. Accepts credentials of type `api-key` or `basic-auth`.
- `method` (string, required): Method Name
- `params` (string): Parameters (Array/Object as JSON string or array)
- `id` (string): Request ID

In expressions (later nodes read its output; use your node's label instead of "JSON-RPC Client"):

- `$("JSON-RPC Client").item.json.result` (object): JSON-RPC Result
- `$("JSON-RPC Client").item.json.result.balance` (string): returned by the worker, not suggested by the editor.
- `$("JSON-RPC Client").item.json.result.currency` (string): returned by the worker, not suggested by the editor.

How it works: Sends one JSON-RPC 2.0 request as an HTTP POST and returns the `result` member, or the JSON-RPC `error` member through the error port.

1. Resolves the config. `connection_id`, `method`, `params` and `id` fall back to the same keys of the incoming payload; `connection_id` and `method` are required.
2. Resolves the credential: the URL is `config.url` (or `config.endpoint`); when the secret has `username` and `password`, HTTP Basic authentication is used.
3. Builds `{ jsonrpc: "2.0", method, params, id }`: a string `params` is parsed as JSON, a missing one becomes `[]`; `id` defaults to `1`.
4. POSTs the request. A response with an `error` member leaves through `error`; otherwise `{ result }` leaves through `out`.

Ports at runtime:

- `out`: The server answered 2xx without an `error` member. `result` is the JSON-RPC `result`. Data: `{"result":{"balance":"1250.40","currency":"USD"}}`
- `error`: The response has a JSON-RPC `error` (data is `{ error: { code, message, data? } }`), or the request failed (data is `{ error, response }` with a message string). Data: `{"error":{"code":-32601,"message":"Method not found"}}`

Errors:

- `connection_id is required` → `error`: No credential selected.
- `method is required` → `error`: The method name is empty in the config and in the incoming payload.
- `<JSON parse error>` → `error`: `params` is a string that is not valid JSON. Write a JSON array or object, for example `["acc_001"]`.
- `Request failed with status code <status>` → `error`: The HTTP call answered non-2xx; `response` holds the body.

Config behaviour in the code:

- `connection_id`: Only `username` + `password` are read from the secret (`basic-auth`); an `api-key` credential adds no authentication. A value starting with `http://` or `https://` is used as the endpoint URL itself, without authentication.
- `params`: Accepts an array, an object or a JSON string; strings are parsed before sending.
- `id`: Sent as configured (a string when set in the config); the number `1` when empty.

Notes and limits:

- One request per run; batch requests and notifications (requests without `id`) are not supported. No timeout and no retries.

Example node:

```json
{
  "node_id": "node-get-balance",
  "label": "Get balance",
  "operator_slug": "io.jsonrpc",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "method": "account.getBalance",
    "params": "[\"{{ $json.account_id }}\"]",
    "id": "1"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.jsonrpc.md

## Local File System (`io.local.file` 1.0.0)

Status: available

Read/Write files on host machine.

Ports: `out` (default), `error`

Config:

- `path` (string, required): Absolute path
- `operation` (string, required) one of `read`, `write`, `append`, `delete`, `list`
- `content` (string): Content to write/append
- `encoding` (string)

In expressions (later nodes read its output; use your node's label instead of "Local File System"):

- `$("Local File System").item.json.result` (string): File content or operation success status
- `$("Local File System").item.json.result.written` (boolean): returned by the worker, not suggested by the editor.
- `$("Local File System").item.json.result.path` (string): returned by the worker, not suggested by the editor.

How it works: Reads, writes, appends, deletes or lists a path on the file system of the host that runs the worker.

1. Resolves the config. `path`, `operation` (default `read`), `content` (default empty) and `encoding` (default `utf8`) fall back to the same keys of the incoming payload.
2. Fails through `error` when `path` is empty.
3. Runs the operation: `read` returns the file content decoded with `encoding`; `write` replaces the file with `content`; `append` adds `content` at the end; `delete` removes the file; `list` returns the entry names of a directory.
4. Returns `{ result }` through `out`; any file system error leaves through `error`.

Ports at runtime:

- `out`: The operation succeeded. `result` is the text for `read`, an array of names for `list`, and `{ written | appended | deleted: true, path }` for the others. Data: `{"result":{"written":true,"path":"/data/exports/orders-2026-11-25.csv"}}`
- `error`: `path` is missing, the operation is unknown, or the file system rejected the call. Data: `{"error":"ENOENT: no such file or directory, open '/data/exports/missing.csv'"}`

Errors:

- `path is required` → `error`: No path in the config nor in the incoming payload. Use an absolute path.
- `Unsupported operation: <operation>` → `error`: `operation` is not `read`, `write`, `append`, `delete` or `list`.
- `ENOENT: no such file or directory, <syscall> '<path>'` → `error`: The file or its parent directory does not exist on the host. `write` and `append` do not create missing directories.
- `EACCES: permission denied, <syscall> '<path>'` → `error`: The orchestrator process has no permission on that path.

Config behaviour in the code:

- `encoding`: Applied only to `read`. `write` and `append` always write UTF-8 text.
- `path`: A relative path is resolved against the working directory of the orchestrator process.

Notes and limits:

- The path refers to the host or container that runs the worker, which may be ephemeral; files written there do not persist across deployments.
- `write` overwrites without confirmation and `delete` is permanent. `list` does not recurse.

Example node:

```json
{
  "node_id": "node-write-export",
  "label": "Write export",
  "operator_slug": "io.local.file",
  "operator_version": "1.0.0",
  "config": {
    "path": "/data/exports/orders-{{ $json.date }}.csv",
    "operation": "write",
    "content": "{{ $json.csv }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.local.file.md

## Local Shell Command (`io.local.shell` 1.0.0)

Status: available

Execute shell command on the host machine.

Ports: `out` (default), `error`

Config:

- `command` (string, required): Command to execute
- `cwd` (string): Current Working Directory
- `timeout` (number)

In expressions (later nodes read its output; use your node's label instead of "Local Shell Command"):

- `$("Local Shell Command").item.json.stdout` (string)
- `$("Local Shell Command").item.json.stderr` (string)

How it works: Runs a command line through the system shell of the host that runs the worker and returns its trimmed stdout and stderr.

1. Resolves the config. `command`, `cwd` and `timeout` (default 10000 ms) fall back to the same keys of the incoming payload.
2. Fails through `error` when `command` is empty.
3. Runs `command` in a shell, in `cwd` (default: the working directory of the orchestrator process), and stops it after `timeout` ms.
4. Exit code 0 leaves through `out` with `{ stdout, stderr }` trimmed; a non-zero exit, a timeout or a launch failure leaves through `error` with the untrimmed output.

Ports at runtime:

- `out`: The command exited with code 0. Data: `{"stdout":"orders-2026-11-25.csv\norders-2026-11-26.csv","stderr":""}`
- `error`: The command exited non-zero, timed out, exceeded the output buffer or could not start. Data is `{ error, stderr, stdout }`; for a missing `command`, only `{ error }`. Data: `{"error":"Command failed: ls /data/missing\nls: /data/missing: No such file or directory\n","stderr":"ls: /data/missing: No such file or directory\n","stdout":""}`

Errors:

- `command is required` → `error`: No command in the config nor in the incoming payload.
- `Command failed: <command>
<stderr>` → `error`: The command exited non-zero or was stopped after `timeout` ms. Read `stderr` for the reason; raise `timeout` for long commands.
- `stdout maxBuffer length exceeded` → `error`: The command wrote more than about 1 MB to stdout or stderr. Write large output to a file and read it with `io.local.file`.

Config behaviour in the code:

- `command`: Interpreted by the shell: pipes, redirections and `&&` work, and values inserted with expressions become part of the command line. To pass data from upstream nodes as arguments, prefer `code.shell`, which runs a program with an argument list and no shell.

Notes and limits:

- The exit code is not included in the output; `out` means exit code 0.
- The command runs on the host or container of the orchestrator worker, with that process's user and permissions.

Example node:

```json
{
  "node_id": "node-list-exports",
  "label": "List exports",
  "operator_slug": "io.local.shell",
  "operator_version": "1.0.0",
  "config": {
    "command": "ls /data/exports | grep orders",
    "cwd": "/data",
    "timeout": 10000
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.local.shell.md

## MQTT Client (`io.mqtt` 1.0.0)

Status: partial. Always publishes (the declared `action` is ignored), with QoS 0 only.

Publish to MQTT Broker.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the MQTT broker. Accepts credentials of type `basic-auth` (username + password + host + port), `connection-string` (mqtt:// / mqtts:// URI), or `object` (advanced MQTT config).
- `topic` (string, required)
- `message` (string, required): Message payload
- `retain` (boolean)
- `action` (string) one of `publish`

In expressions (later nodes read its output; use your node's label instead of "MQTT Client"):

- `$("MQTT Client").item.json.published` (boolean): Publish success **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("MQTT Client").item.json.result` (object): returned by the worker, not suggested by the editor.
- `$("MQTT Client").item.json.result.published` (boolean): returned by the worker, not suggested by the editor.
- `$("MQTT Client").item.json.result.topic` (string): returned by the worker, not suggested by the editor.

How it works: Connects to an MQTT broker, publishes one message to a topic and disconnects.

1. Resolves the config. `connection_id`, `topic`, `message` and `retain` (default false) fall back to the same keys of the incoming payload; the first three are required.
2. Resolves the credential: the broker URL is `config.url`, or `mqtt://<config.host>:<config.port>` (port default 1883); `username` and `password` come from the secret when present.
3. Connects, publishes `message` to `topic` with the `retain` flag, and closes the connection.
4. Returns `{ result: { published: true, topic } }` through `out`; any failure leaves through `error`.

Ports at runtime:

- `out`: The broker accepted the publish. Data: `{"result":{"published":true,"topic":"plant/line-2/commands"}}`
- `error`: A required field is missing, the credential cannot be resolved, or the connection or publish failed. Data: `{"error":"connect ECONNREFUSED 203.0.113.10:1883"}`

Errors:

- `connection_id is required` → `error`: No broker credential selected.
- `topic is required` → `error`: The topic is empty in the config and in the incoming payload.
- `message is required` → `error`: The message is empty. An empty string also fails: publish at least one character.
- `Connection refused: Not authorized` → `error`: The broker rejected the user or password in the credential.

Config behaviour in the code:

- `connection_id`: The broker address comes from the credential config (`url`, or `host` + `port`); `username` and `password` from an object secret (`basic-auth`, `object`). A `connection-string` secret is not parsed: put the URI in the credential config `url`. A value starting with `mqtt://`, `mqtts://`, `ws://` or `wss://` is used as the broker URL itself, without credentials.
- `action`: Ignored: the node always publishes. Subscribing is not supported.
- `message`: Sent as the raw payload. To publish JSON, build the string first, for example `{{ JSON.stringify($json.command) }}`.

Notes and limits:

- Publishes with the client's default QoS 0; no QoS option is exposed. A new connection is opened and closed on every run.
- The output contract declares `published` at the top level; the worker returns it inside `result`.

Example node:

```json
{
  "node_id": "node-publish-command",
  "label": "Publish line command",
  "operator_slug": "io.mqtt",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "topic": "plant/line-2/commands",
    "message": "{{ JSON.stringify($json.command) }}",
    "retain": false
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.mqtt.md

## Send Email (SMTP) (`io.smtp` 1.0.0)

Status: available

Send emails via SMTP server.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the SMTP server. Accepts credentials of type `basic-auth` (username + password + host + port) or `connection-string` (smtp:// / smtps:// URI).
- `to` (string, required): Recipient email(s)
- `subject` (string, required)
- `text` (string): Text body
- `html` (string): HTML body

In expressions (later nodes read its output; use your node's label instead of "Send Email (SMTP)"):

- `$("Send Email (SMTP)").item.json.result` (object): Send info
- `$("Send Email (SMTP)").item.json.result.accepted` (array): returned by the worker, not suggested by the editor.
- `$("Send Email (SMTP)").item.json.result.rejected` (array): returned by the worker, not suggested by the editor.
- `$("Send Email (SMTP)").item.json.result.envelope` (object): returned by the worker, not suggested by the editor.
- `$("Send Email (SMTP)").item.json.result.messageId` (string): returned by the worker, not suggested by the editor.
- `$("Send Email (SMTP)").item.json.result.response` (string): returned by the worker, not suggested by the editor.

How it works: Sends one email through an SMTP server described by a credential and returns the delivery report of the relay.

1. Resolves the config. `connection_id`, `to`, `subject`, `text` and `html` fall back to the same keys of the incoming payload; `connection_id`, `to` and `subject` are required.
2. Resolves the credential: `host`, `port` (default 587), `secure` (default false) and `from` from its config; `username` (or `user`) and `password` (or `pass`) from its secret. `from` defaults to the username.
3. Opens the SMTP transport, authenticating only when a user is present.
4. Sends the message with `from`, `to`, `subject`, `text` and `html`, and returns the relay report as `{ result }` through `out`.

Ports at runtime:

- `out`: The relay accepted the message. `result` is the mail library's send report: `accepted`, `rejected`, `envelope`, `messageId`, `response`, plus timing fields. Data: `{"result":{"accepted":["ops@example.com"],"rejected":[],"envelope":{"from":"no-reply@example.com","to":["ops@example.com"]},"messageId":"<5f1c2a7e-8b1d-4a3e-9c0f-2d6e7b8a9c10@example.com>","response":"250 2.0.0 OK queued"}}`
- `error`: A required field is missing, the credential cannot be resolved, or the connection, login or send failed. Data: `{"error":"Invalid login: 535 5.7.8 Authentication credentials invalid"}`

Errors:

- `to is required` → `error`: No recipient. `to` accepts one address or several separated by commas. (`connection_id is required` and `subject is required` report the other required fields.)
- `Invalid login: <server response>` → `error`: The server rejected the user or password. Providers that require app passwords need one stored in the credential.
- `<TLS or connection error>` → `error`: `secure` does not match the port: use `secure: true` with 465 and `secure: false` with 587 (STARTTLS is negotiated automatically).

Config behaviour in the code:

- `connection_id`: Use a `basic-auth` credential with `host`, `port`, `secure` and `from` in its config. A `connection-string` secret is not parsed when it comes from a stored credential. A value that starts with `{` or contains `://` or `@` is parsed in place (a JSON object, or an `smtp://user:pass@host:port` URI) for local tests.
- `html`: Sent together with `text` when both are set; mail clients show the HTML part.

Notes and limits:

- Attachments, `cc`, `bcc` and `replyTo` are not supported by this node.
- `out` means the relay accepted the message, not that it reached the inbox. Not idempotent: every run sends a new email; there are no retries.

Example node:

```json
{
  "node_id": "node-send-alert",
  "label": "Send alert email",
  "operator_slug": "io.smtp",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "to": "ops@example.com",
    "subject": "Order {{ $json.order_id }} requires review",
    "text": "Order {{ $json.order_id }} exceeded the approval limit.",
    "html": "<p>Order <strong>{{ $json.order_id }}</strong> exceeded the approval limit.</p>"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.smtp.md

## SOAP Client (`io.soap` 1.0.0)

Status: available

Make SOAP Web Service calls.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the SOAP endpoint / WSDL. Accepts credentials of type `basic-auth` (username + password) or `object` (WSDL URL + advanced config).
- `method` (string, required)
- `args` (object)

In expressions (later nodes read its output; use your node's label instead of "SOAP Client"):

- `$("SOAP Client").item.json.result` (object): SOAP Result
- `$("SOAP Client").item.json.result.GetQuoteResult` (object): returned by the worker, not suggested by the editor.

How it works: Loads a WSDL from a credential, calls one SOAP operation with `args` and returns the parsed result object.

1. Resolves the config. `connection_id`, `method` and `args` (default `{}`) fall back to the same keys of the incoming payload; `connection_id` and `method` are required.
2. Resolves the credential: the WSDL URL is `config.wsdl` (or `config.url`); `username`, `password` and `token` come from the secret.
3. Downloads the WSDL and builds the client. Sets HTTP Basic security when `username` and `password` exist, else Bearer security when `token` exists.
4. Calls the operation `method` with `args` and returns the first element of the reply (the parsed result object) as `{ result }` through `out`.

Ports at runtime:

- `out`: The operation answered without a SOAP fault. `result` is the response body converted to a JavaScript object. Data: `{"result":{"GetQuoteResult":{"Symbol":"ACME","Price":"42.17"}}}`
- `error`: A required field is missing, the WSDL cannot be loaded, the operation does not exist, or the server returned a SOAP fault or an HTTP error. Data: `{"error":"Method \"GetQuote\" not found in WSDL"}`

Errors:

- `WSDL URL not found in connection config` → `error`: The credential config has neither `wsdl` nor `url`.
- `Method "<method>" not found in WSDL` → `error`: The WSDL has no operation with that name. Use the operation name exactly as declared in the WSDL.
- `<SOAP fault or HTTP error message>` → `error`: The server rejected the call. Check that `args` matches the input message of the operation.
- `method is required` → `error`: No operation name in the config nor in the incoming payload (`connection_id is required` is the equivalent for the credential).

Config behaviour in the code:

- `connection_id`: Accepts `basic-auth` or `object` credentials with `wsdl` (or `url`) in the config. A value starting with `http://`, `https://` or `localhost` is used as the WSDL URL itself, without authentication.
- `args`: An object whose keys are the element names of the operation's input message.

Notes and limits:

- The WSDL is downloaded and parsed on every run. No timeout and no retries.
- Only the parsed result is returned; the raw XML and SOAP headers of the response are not exposed.

Example node:

```json
{
  "node_id": "node-get-quote",
  "label": "Get quote",
  "operator_slug": "io.soap",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "method": "GetQuote",
    "args": {
      "Symbol": "{{ $json.symbol }}"
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.soap.md

## SSH Command (`io.ssh` 1.0.0)

Status: available

Execute commands on remote server via SSH.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the SSH target. Accepts credentials of type `basic-auth` (username + password + host), `certificate` (username + private key), or `object` (advanced SSH config).
- `command` (string, required): Shell command to execute

In expressions (later nodes read its output; use your node's label instead of "SSH Command"):

- `$("SSH Command").item.json.stdout` (string)
- `$("SSH Command").item.json.code` (number)
- `$("SSH Command").item.json.signal` (string)

How it works: Opens an SSH session with a credential, runs one command on the remote host and returns its output and exit code.

1. Resolves the config. `connection_id` and `command` fall back to the same keys of the incoming payload; both are required.
2. Resolves the credential: `host` and `port` (default 22) from its config; `username`, `password`, `privateKey` and `passphrase` from its secret.
3. Connects, runs `command` in an exec channel and collects stdout and stderr until the channel closes.
4. Exit code 0 leaves through `out` with `{ stdout, code, signal }`; any other code through `error` with `{ stdout, stderr, code, signal }`.

Ports at runtime:

- `out`: The remote command exited with code 0. stderr is not included on this port. Data: `{"stdout":"Filesystem  Size  Used Avail Use%\n/dev/sda1    50G   21G   27G  44%\n","code":0,"signal":null}`
- `error`: The command exited non-zero (data is `{ stdout, stderr, code, signal }`), or the connection, authentication or exec channel failed (data is `{ error }`). Data: `{"stdout":"","stderr":"systemctl: unit not found\n","code":5,"signal":null}`

Errors:

- `All configured authentication methods failed` → `error`: The server rejected the user, password or private key of the credential.
- `Timed out while waiting for handshake` → `error`: The host did not answer the SSH handshake. Check `host`, `port` and that the orchestrator can reach it.
- `command is required` → `error`: No command in the config nor in the incoming payload (`connection_id is required` is the equivalent for the credential).
- `connection_id parece una cadena cruda pero no es JSON válido: <value>` → `error`: `connection_id` starts with `{` or names a local host but is not valid JSON. Select a stored credential instead.

Config behaviour in the code:

- `connection_id`: Accepts `basic-auth` (username + password), `certificate` (username + `privateKey`, optional `passphrase`) or `object` credentials, with `host` and `port` in the config. A JSON value `{ host, port, username, password, privateKey, passphrase }` is accepted in place for local tests.
- `command`: Executed by the remote user's shell exactly as written after expressions are resolved.

Notes and limits:

- No command timeout: a command that never ends keeps the node waiting. The library waits about 20 s for the handshake.
- No pseudo-terminal is allocated, so interactive commands (prompts, `sudo` asking for a password) do not work.
- One connection per run, closed when the command ends. No retries.

Example node:

```json
{
  "node_id": "node-check-disk",
  "label": "Check disk usage",
  "operator_slug": "io.ssh",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "command": "df -h /"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.ssh.md

## WebSocket Client (`io.websocket` 1.0.0)

Status: available

Send message to WebSocket Server.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for the WebSocket endpoint. Accepts credentials of type `api-key`, `basic-auth`, or `object` (custom handshake headers).
- `message` (string, required): Message to send
- `waitForResponse` (boolean)

In expressions (later nodes read its output; use your node's label instead of "WebSocket Client"):

- `$("WebSocket Client").item.json.result` (string): Ack or Response

How it works: Opens a WebSocket connection, sends one message and either closes at once or waits for the first message back.

1. Resolves the config. `connection_id`, `message` and `waitForResponse` (default false) fall back to the same keys of the incoming payload; `connection_id` and `message` are required.
2. Resolves the credential: the URL is `config.url`; when the secret has `token`, the handshake sends `Authorization: Bearer <token>`.
3. Opens the connection and sends `message` as soon as it is open.
4. Without `waitForResponse`, closes and returns `{ result: "sent" }`. With it, waits for the first incoming message, closes and returns it as text in `result`.

Ports at runtime:

- `out`: The message was sent (`result` is `"sent"`) or, with `waitForResponse`, the first reply arrived (`result` is its text). Data: `{"result":"{\"type\":\"ack\",\"id\":\"msg_881\"}"}`
- `error`: A required field is missing, the credential cannot be resolved, or the connection failed. Data: `{"error":"Unexpected server response: 401"}`

Errors:

- `Unexpected server response: <status>` → `error`: The server refused the upgrade (for example 401 or 404). Check the URL and the token in the credential.
- `message is required` → `error`: The message is empty in the config and in the incoming payload (`connection_id is required` is the equivalent for the credential).
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential does not exist or this workflow cannot use it.

Config behaviour in the code:

- `connection_id`: The URL comes from the credential config `url`; only `token` is read from the secret. `api-key` and `basic-auth` secrets add no handshake header. A value starting with `ws://` or `wss://` is used as the URL itself, without authentication.
- `message`: Must be a string. To send JSON, build the string first, for example `{{ JSON.stringify($json.event) }}`.
- `waitForResponse`: Waits without a time limit. If the server never sends a message, or closes without one, the node does not finish.

Notes and limits:

- Only the first incoming message is returned; later messages are discarded. A binary reply is converted to text.
- A new connection is opened and closed on every run. No retries.

Example node:

```json
{
  "node_id": "node-push-event",
  "label": "Push event",
  "operator_slug": "io.websocket",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "message": "{{ JSON.stringify($json.event) }}",
    "waitForResponse": true
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/io.websocket.md
