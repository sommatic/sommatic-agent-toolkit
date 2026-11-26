# connectors nodes

## Outlook - Attachments (`connectors.microsoft.outlook.attachments` 1.0.0)

Status: available

Download and manage email attachments from Microsoft Outlook via Microsoft Graph API.

Ports: `success` (default), `no_attachments`, `error`

Config:

- `connection_id` (string, required): Credential for Microsoft Graph API access. Accepts credentials of type `oauth2` (access + refresh token), `service-account` (tenant id + client id + client secret), or `object` (advanced Graph config).
- `mailbox_mode` (string) one of `token_owner`, `other`
- `mailbox_email` (string, expression)
- `message_source` (string) one of `incoming`, `custom`: Incoming: uses the email ID from the previous node. Custom: specify a message ID manually.
- `custom_message_id` (string, expression)
- `filter_content_type` (string, expression): Optional MIME type filter (e.g., "application/pdf", "image/"). Supports prefix matching.
- `filter_min_size` (number): Minimum attachment size in bytes. Useful for filtering out inline images.
- `filter_max_size` (number): Maximum attachment size in bytes.
- `output_mode` (string) one of `content`, `file`: Content: returns base64 in payload. File: writes to /tmp/ and returns file paths (recommended for large attachments).

In expressions (later nodes read its output; use your node's label instead of "Outlook - Attachments"):

- `$("Outlook - Attachments").item.json.attachments` (array): List of attachments with metadata and content/path.
- `$("Outlook - Attachments").item.json.count` (number): Number of attachments found.

How it works: Downloads the attachments of one Outlook message through Microsoft Graph, filters them by MIME type and size, and returns them as base64 content or as files on the orchestrator.

1. Resolves the node config and requires `connection_id`. Gets a Graph token: with `client_id`, `client_secret` and `tenant_id` in the credential secret it requests an app-only token (client credentials); otherwise it uses the secret's `token` or `access_token` as is.
2. Targets `/users/<mailbox_email>` when `mailbox_mode` is `other`, otherwise `/me`.
3. Takes the message id from `custom_message_id` when `message_source` is `custom`, otherwise from the incoming item's `id`.
4. Lists every attachment of the message, following `@odata.nextLink` pages.
5. Keeps the attachments whose `contentType` starts with `filter_content_type` and whose `size` is within `filter_min_size` and `filter_max_size`.
6. Returns `no_attachments` when nothing is left. Otherwise returns `success` with `content_bytes` (base64) per attachment, or, in `file` mode, writes each one to a new temporary directory and returns its `file_path`.

Ports at runtime:

- `success`: At least one attachment passed the filters. In `file` mode each item has `file_path` instead of `content_bytes`. Data: `{"attachments":[{"id":"AAMkAGI2THVSAAA=","name":"invoice-2026-0418.pdf","content_type":"application/pdf","size":48213,"content_bytes":"JVBERi0xLjcKJc...","is_inline":false}],"count":1}`
- `no_attachments`: The message has no attachments, or none passed the filters. Data: `{"attachments":[],"count":0}`
- `error`: A validation failed (the output is the envelope `{ ok, errors, port }`) or a Graph call failed (the output is `{ error, response }` with Graph's error body). Data: `{"ok":false,"errors":["Failed to resolve Microsoft 365 access token"],"port":"error"}`

Errors:

- `Microsoft 365 credential is required` → `error`: `connection_id` is empty.
- `Failed to resolve Microsoft 365 access token` → `error`: The credential could not be resolved, the token request failed, or the secret has neither client credentials nor a token. The underlying reason is not reported.
- `Message ID is required. Ensure the previous node outputs an email with an ID, or select "Custom" and provide a Message ID.` → `error`: The incoming item has no `id` and no custom id is set.
- `Request failed with status code <status>` → `error`: Graph rejected the call: 404 for an unknown message id or mailbox, 401/403 for an expired token or missing `Mail.Read` permission. See `response` for Graph's error.

Config behaviour in the code:

- `mailbox_mode`: App-only tokens (client credentials) have no `/me`; use `other` with `mailbox_email` for them.
- `filter_content_type`: Case-sensitive prefix match on `contentType` (for example `image/` or `application/pdf`).
- `output_mode`: `file` writes under the orchestrator's temporary directory using the attachment name; two attachments with the same name overwrite each other, and the files are not cleaned up by the node.

Notes and limits:

- An OAuth access token stored in the credential is used as is and never refreshed; when it expires Graph returns 401.
- Item and reference attachments carry no `contentBytes`: `content_bytes` is `null`, and in `file` mode no file is written although `file_path` is returned.
- `content` mode puts every attachment in the workflow state as base64; prefer `file` for large files. The node does not retry.

Example node:

```json
{
  "node_id": "node-get-pdfs",
  "label": "Get PDF attachments",
  "operator_slug": "connectors.microsoft.outlook.attachments",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "mailbox_mode": "other",
    "mailbox_email": "support@example.com",
    "message_source": "incoming",
    "filter_content_type": "application/pdf",
    "filter_min_size": 1024,
    "output_mode": "content"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/connectors.microsoft.outlook.attachments.md

## Outlook - Mail (`connectors.microsoft.outlook.mail` 1.0.0)

Status: available

Send, read, and manage emails through Microsoft Outlook via the Microsoft Graph API.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for Microsoft Graph API access. Accepts credentials of type `oauth2` (access + refresh token), `service-account` (tenant id + client id + client secret), or `object` (advanced Graph config).
- `mailbox_mode` (string) one of `token_owner`, `other`: Token owner: uses the mailbox of the account that generated the credential. Other mailbox: specify an email address (requires Application permissions in Azure AD).
- `mailbox_email` (string, expression): Email address of the mailbox to operate on (e.g., support@organization.com).
- `operation` (string, required) one of `send`, `reply`, `get`, `list`, `delete`, `forward`, `get_attachments`: The email operation to perform.
- `to` (string, expression): Comma-separated emails to override the default reply recipient (which Graph sets to the original sender). Use to route the reply to e.g. the court mailbox instead of the natural-person who forwarded the case. Triggers enriched 4-call flow.
- `cc` (string, expression): Comma-separated emails to receive a visible copy of the reply.
- `bcc` (string, expression): Comma-separated emails to receive a blind copy of the reply. Triggers enriched 4-call flow (createReply → PATCH → send) and preserves the original message quote.
- `subject` (string, expression): Email subject line.
- `body` (string, expression): Email body content. Supports HTML.
- `content_type` (string) one of `text`, `html`: Whether the body is plain text or HTML.
- `reply_target` (string) one of `incoming`, `custom`: Incoming message: automatically replies to the email received from the previous node. Custom: specify a message ID manually.
- `custom_message_id` (string, expression): The ID of the email to reply to.
- `message_id` (string, expression): The ID of the email message.
- `forward_subject` (string, expression): Custom subject for the forwarded message. If empty, Outlook prefixes "FW: " to the original subject (default Graph behavior).
- `forward_importance` (string) one of ``, `low`, `normal`, `high`: Importance flag for the forwarded message. Set to "high" to mark as urgent. Empty = default (normal).
- `timezone` (string): Optional Windows time zone name used for the time shown in the quoted header of the forwarded message (e.g. "SA Pacific Standard Time" for Colombia). Empty = UTC (default Graph behavior).
- `language` (string): Optional language tag for the labels of the quoted header of the forwarded message (e.g. "es-CO" shows De / Enviado / Para / Asunto). Empty = English (default Graph behavior). Day and month names stay in English.
- `folder` (string) one of `inbox`, `sentitems`, `drafts`, `deleteditems`, `junkemail`, `archive`: The mail folder to list messages from.
- `limit` (number): Maximum number of messages to return.
- `filter` (string, expression): OData filter expression (e.g., "isRead eq false").

In expressions (later nodes read its output; use your node's label instead of "Outlook - Mail"):

- `$("Outlook - Mail").item.json.result` (object): Operation result from Microsoft Graph API.
- `$("Outlook - Mail").item.json.operation` (string): The operation that was performed.
- `$("Outlook - Mail").item.json.result.sent` (boolean): returned by the worker, not suggested by the editor.
- `$("Outlook - Mail").item.json.result.status` (number): returned by the worker, not suggested by the editor.

How it works: Sends, replies to, forwards, reads, lists or deletes Outlook messages, or reads a message's attachments, through Microsoft Graph. The result of the chosen operation is returned under `result`.

1. Resolves the node config and requires `connection_id`. Gets a Graph token: with `client_id`, `client_secret` and `tenant_id` in the credential secret it requests an app-only token; otherwise it uses the secret's `token` or `access_token` as is.
2. Targets `/users/<mailbox_email>` when `mailbox_mode` is `other`, otherwise `/me`, and dispatches on `operation` (default `send`).
3. `send` requires `to` and `subject`, splits `to`, `cc` and `bcc` on commas and posts `sendMail` with an HTML or text body (`content_type`).
4. `reply` uses `custom_message_id` when `reply_target` is `custom`, else the incoming item's `id`, else `message_id`. Without overrides it posts `/reply` with `body` as the comment. With `to`, `cc`, `bcc` or `include_quoted_original: false` it creates a reply draft, sets recipients and body (your body, then `<hr/>`, then the quoted original, unless the quote is disabled) and sends it.
5. `forward` requires `message_id` and `to`. Without overrides it posts `/forward`. With `forward_subject`, `forward_importance`, `timezone`, `language`, `cc` or `bcc` it creates a forward draft (sending `Prefer: outlook.timezone` and `Accept-Language` for the quoted header), patches it, sends it and returns its `conversation_id` and `internet_message_id` (from the draft, or from up to 5 Sent Items lookups 1.5 s apart).
6. `get` returns the Graph message for `message_id`; `list` returns up to `limit` messages of `folder`, newest first, optionally filtered by the OData `filter`; `delete` deletes `message_id`; `get_attachments` returns the attachments of the incoming item's `id` (or `message_id`).

Ports at runtime:

- `out`: The operation succeeded. The output is `{ result, operation }`, except `get_attachments`, which returns `{ attachments, count }` plus `attachment` when there is exactly one. Data: `{"result":{"sent":true,"status":202},"operation":"send"}`
- `error`: A validation failed (the output is the envelope `{ ok, errors, port }`) or a Graph call failed (the output is `{ error, response }` with Graph's error body). Data: `{"ok":false,"errors":["Recipient (to) is required for send operation"],"port":"error"}`

Errors:

- `Microsoft 365 credential is required` → `error`: `connection_id` is empty.
- `Failed to resolve Microsoft 365 access token` → `error`: The credential could not be resolved, the token request failed, or the secret has neither client credentials nor a token.
- `Unknown operation: <operation>` → `error`: `operation` is not send, reply, get, list, delete, forward or get_attachments.
- `Recipient (to) is required for <send|forward> operation` → `error`: `to` is empty. `Subject is required for send operation` is the equivalent check for `subject`.
- `Message ID is required for <get|delete|forward> operation` → `error`: `message_id` is empty. Reply and get_attachments return a longer variant that mentions the previous node.
- `createReply did not return a draft message id` → `error`: Graph did not create the reply draft. `createForward did not return a draft message id` is the forward equivalent.
- `Request failed with status code <status>` → `error`: Graph rejected the call (unknown message, invalid OData filter, missing `Mail.Send` / `Mail.ReadWrite` permission, expired token). See `response` for Graph's error.

Config behaviour in the code:

- `to`: `to`, `cc` and `bcc` are declared twice in the definition, and the second declaration (reply overrides) wins, so the form only shows them for `reply`. The worker still reads `to`, `cc` and `bcc` for `send` and `forward` too.
- `include_quoted_original`: Undeclared. Default `true`. `false` makes `reply` send only `body` as HTML, without Graph's quoted original.
- `content_type`: Only used by `send`. Replies and forwards keep the content type of Graph's draft.
- `attachment_filter`: Undeclared (alias `filter_content_type`). For `get_attachments`, keeps attachments whose content type starts with this value, case-insensitive.
- `timezone`: Forward only: a Windows time zone name for the time in the quoted header. `language` (a language tag such as `es-ES`) sets its labels. Either one forces the draft-based forward.

Notes and limits:

- `list` and `get_attachments` read a single Graph page; `get_attachments` includes base64 `contentBytes` for every attachment.
- Sending operations are not idempotent and the node does not retry them; re-running a failed workflow can send a message twice.
- An OAuth access token stored in the credential is never refreshed. App-only tokens need `mailbox_mode: other`, because they have no `/me`.
- Draft-based replies and forwards return `draft_id`, `conversation_id` and `internet_message_id`, which `connectors.microsoft.outlook.message.category` can use to label the sent copy.

Example node:

```json
{
  "node_id": "node-confirm-order",
  "label": "Send confirmation",
  "operator_slug": "connectors.microsoft.outlook.mail",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "mailbox_mode": "other",
    "mailbox_email": "orders@example.com",
    "operation": "send",
    "to": "{{ $json.customer_email }}",
    "subject": "Order {{ $json.order_id }} received",
    "body": "<p>Thanks, we received your order.</p>",
    "content_type": "html"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/connectors.microsoft.outlook.mail.md

## Outlook - Message Category (`connectors.microsoft.outlook.message.category` 1.0.0)

Status: available

Apply Outlook categories (labels) to messages via the Microsoft Graph API.

Ports: `out` (default), `error`

Config:

- `connection_id` (string, required): Credential for Microsoft Graph API access. Requires `Mail.ReadWrite` (for PATCH /messages/{id}) and `MailboxSettings.ReadWrite` (for POST /outlook/masterCategories). Accepts credentials of type `oauth2` (access + refresh token), `service-account` (tenant id + client id + client secret), or `object` (advanced Graph config).
- `mailbox_mode` (string) one of `token_owner`, `other`: Token owner: uses the mailbox of the account that generated the credential. Other mailbox: specify an email address (requires Application permissions in Azure AD).
- `mailbox_email` (any, expression): Single email or array/comma-separated list of mailboxes to operate on. When more than one is provided, the worker fans out and applies the categories in every mailbox that contains the same message (matched by internetMessageId).
- `internet_message_id` (string, expression): RFC-5322 Internet Message ID of the email (e.g., <BL0PR16MB...@outlook.com>). Required for multi-mailbox mode: the worker uses it to find the local message id in each mailbox via $filter=internetMessageId eq. When omitted and a single mailbox is provided, the worker falls back to the legacy single-mailbox flow using `message_id` directly.
- `operation` (string, required) one of `apply`, `ensure_master_category`, `apply_with_ensure`: apply: apply categories to an existing message (merge-safe). ensure_master_category: create categories in the user master list (idempotent). apply_with_ensure: ensure + apply in one call (recommended).
- `message_id` (string, expression): Graph message ID of the email to categorize.
- `categories` (array, expression): Categories to apply or ensure. Accepts: an array of display-name strings, a comma-separated string, OR an array of { name, color } objects to set a distinct color per category (e.g. [{name:"Recibido por IA - Sommatic",color:"preset8"},{name:"Asignado DAUITA",color:"preset4"}]). When an item has no color, the node-level category_color is used.
- `category_color` (string) one of `preset0`, `preset1`, `preset2`, `preset3`, `preset4`, `preset5`, `preset6`, `preset7`, `preset8`, `preset9`, `preset10`, `preset11`, `preset12`, `preset13`, `preset14`, `preset15`, `preset16`, `preset17`, `preset18`, `preset19`, `preset20`, `preset21`, `preset22`, `preset23`, `preset24`, `none`: Outlook category color preset. Required for ensure_master_category and apply_with_ensure (ignored by apply). Common values: preset0 (Red), preset8 (Purple), preset23 (Dark Purple - closest to Sommatic AI corporate #2A213B). Use "none" for no color.
- `match_scope` (string) one of `conversation`, `message`: conversation (default): an internet_message_id is probed and expanded to the WHOLE thread (labels original + replies/forwards). message: resolve ONLY the exact internet_message_id matches (the reply/forward copy) — never expand to the conversation. Use "message" to label/mark-read a specific IA-generated copy without touching the citizen original.
- `mark_read` (boolean): After labeling, PATCH { isRead:true } on every resolved message. Scope it to IA-generated copies only (via match_scope:"message" or by targeting the forward_recipient mailbox); never point a mark_read node at the citizen original, which must stay unread.
- `resolve_max_attempts` (number): Bounded retry on the message-resolution query. Absorbs Graph indexing latency of a just-sent reply/forward copy (a "success that resolved 0 messages" does not re-fire the node retry). Use e.g. 6 for IA-copy nodes; leave 1 for legacy calls.
- `resolve_wait_ms` (number): Delay between resolution attempts in milliseconds (e.g. 1500). Only relevant when resolve_max_attempts > 1.
- `require_apply` (boolean): When true, emit port:"error" if nothing was labeled after all retries (instead of a silent success). Lets the caller drive a fallback branch (e.g. a notice + human task).

In expressions (later nodes read its output; use your node's label instead of "Outlook - Message Category"):

- `$("Outlook - Message Category").item.json.result` (object)
- `$("Outlook - Message Category").item.json.result.operation` (string)
- `$("Outlook - Message Category").item.json.result.message_id` (string)
- `$("Outlook - Message Category").item.json.result.applied` (array): Categories newly added to the message.
- `$("Outlook - Message Category").item.json.result.preserved` (array): Categories that were already on the message and were preserved.
- `$("Outlook - Message Category").item.json.result.final_categories` (array): Final categories on the message after the operation.
- `$("Outlook - Message Category").item.json.result.ensured` (array): Categories created in the master list.
- `$("Outlook - Message Category").item.json.result.already_existed` (array): Categories that already existed in the master list.
- `$("Outlook - Message Category").item.json.result.master_category_ensured` (boolean)
- `$("Outlook - Message Category").item.json.result.conversation_id_resolved` (string): Thread id used to resolve messages (multi-mailbox mode). **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Outlook - Message Category").item.json.result.messages_per_mailbox` (object): Count of messages labeled per mailbox. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Outlook - Message Category").item.json.result.messages_read_by_mailbox` (object): Count of messages marked read (isRead:true) per mailbox, when mark_read is set. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Outlook - Message Category").item.json.result.permission_denied` (array): returned by the worker, not suggested by the editor.

How it works: Applies Outlook categories (labels) to a message without removing the existing ones, and can create them in the mailbox's master category list with a color. It works on one mailbox by message id, or fans out across several mailboxes by Internet Message ID or conversation.

1. Resolves the node config, requires `connection_id` and gets a Graph token (app-only with `client_id`, `client_secret`, `tenant_id`, or the stored `token` / `access_token`). Every request asks for immutable ids (`Prefer: IdType="ImmutableId"`).
2. Normalizes `categories` from a comma-separated string, an array of names or an array of `{ name, color }`; items without a color use `category_color`.
3. Single-mailbox mode applies when there is one mailbox (or `mailbox_mode` is `token_owner`) and neither `internet_message_id` nor `conversation_id` is set: it works on `message_id` directly.
4. Otherwise it fans out over `mailbox_email` (array or comma-separated list). With `internet_message_id` and `match_scope: conversation` it first probes the mailboxes for the conversation id; then, in parallel per mailbox, it resolves the local messages (the conversation's messages, up to 50, or with `match_scope: message` only the exact Internet Message ID copies, up to 10), retrying `resolve_max_attempts` times with `resolve_wait_ms` between attempts.
5. `ensure_master_category` creates each category in the master list; an existing one is accepted and its color is corrected when it differs. `apply` reads the message's categories, merges the new ones without duplicates and PATCHes them, retrying 412 (change key), 429 (honouring `Retry-After`) and 404 up to `patch_max_attempts`. `apply_with_ensure` runs both.
6. With `mark_read`, marks the resolved messages as read (best effort). Chooses `error` when every mailbox failed, or when `require_apply` is set and nothing was labeled; otherwise `out`.

Ports at runtime:

- `out`: Single mode: the categories were applied or already present. Multi mode: at least one mailbox did not fail; the output is then `{ result: { operation, mode: "multi_mailbox", conversation_id_resolved, mailboxes_total, applied_in, messages_per_mailbox, messages_read_by_mailbox, not_found_in, permission_denied_in, errored_in, conflict_in, any_applied, any_conflict } }`. Data: `{"result":{"operation":"apply_with_ensure","message_id":"AAkALgAAAAAAHYQDEapmEc2byACqAC-EWg0A","applied":["Processed"],"preserved":["Customer"],"final_categories":["Customer","Processed"],"master_category_ensured":true,"ensured":[],"already_existed":["Processed"],"permission_denied":[]}}`
- `error`: A validation failed (the output is the envelope `{ ok, errors, port }`), a Graph call failed in single mode (`{ error, response }`), or in multi mode every mailbox failed or `require_apply` found nothing labeled (the multi-mailbox `result`). Data: `{"ok":false,"errors":["At least one category is required for apply operation"],"port":"error"}`

Errors:

- `Microsoft 365 credential is required` → `error`: `connection_id` is empty.
- `Failed to resolve Microsoft 365 access token` → `error`: The credential could not be resolved or the token request failed.
- `Message ID is required for apply operation` → `error`: Single mode without `message_id`.
- `At least one category is required for apply operation` → `error`: `categories` is empty. For `ensure_master_category` the message is `At least one category displayName is required`.
- `Failed to ensure master category '<name>': <Graph message>` → `error`: Creating the category failed for a reason other than "already exists" or a permission error.
- `Unknown operation: <operation>` → `error`: `operation` is not apply, ensure_master_category or apply_with_ensure (single mode).
- `No messages could be labeled in this mailbox: <reason>` → `error`: Multi mode: reported per mailbox inside `errored_in` (or `conflict_in` for change-key conflicts that survived the retries).

Config behaviour in the code:

- `patch_max_attempts`: Undeclared. Attempts for each category PATCH (default 4, minimum 1). `patch_wait_ms` (undeclared, default 500) is multiplied by the attempt number between tries, unless Graph sends `Retry-After`.
- `conversation_id`: Undeclared in the config schema (only in the input contract). When set, it is used directly as the thread to label and the probe by Internet Message ID is skipped; it also switches to multi mode.
- `mailbox_email`: Read only when `mailbox_mode` is `other`. Accepts one address, an array or a comma-separated list; more than one address switches to multi mode.
- `category_color`: Outlook preset (`preset0`…`preset24`) or `none`. Ignored by `apply`. A per-item `color` in `categories` takes precedence.
- `mark_read`: In single mode it marks `message_id` as read; in multi mode every resolved message. With `match_scope: conversation` that includes the whole thread, so use `match_scope: message` to mark only one copy.

Notes and limits:

- Applying is merge-safe and idempotent: existing categories are preserved and a category already present returns `reason: "already_present"` with `skipped`.
- Without `MailboxSettings.ReadWrite`, `apply_with_ensure` still labels the message and returns `master_category_ensured: false` with a `warning`; the category may show without color.
- In multi mode, a 401/403 in a mailbox is counted in `permission_denied_in`, not as an error. Conversation ids differ per mailbox, so when a thread lookup returns nothing the worker re-derives the local thread from `internet_message_id`.
- Multi mode writes one `[label-trace]` summary line to the logs per run, plus one line per mailbox where the label did not land.

Example node:

```json
{
  "node_id": "node-label-processed",
  "label": "Label as processed",
  "operator_slug": "connectors.microsoft.outlook.message.category",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "mailbox_mode": "other",
    "mailbox_email": "support@example.com",
    "operation": "apply_with_ensure",
    "message_id": "{{ $json.id }}",
    "categories": [
      {
        "name": "Processed",
        "color": "preset4"
      }
    ],
    "category_color": "preset8"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/connectors.microsoft.outlook.message.category.md

## Outlook - New Email (`connectors.microsoft.outlook.trigger` 1.0.0)

Status: available

Triggers when a new email arrives in a Microsoft Outlook mailbox.

Ports: `out` (default), `heavy_attachments`, `empty`, `error`

Config:

- `connection_id` (string, required): Credential for Microsoft Graph API access. Accepts credentials of type `oauth2` (access + refresh token), `service-account` (tenant id + client id + client secret), or `object` (advanced Graph config).
- `mailbox_email` (string, required, expression): Email address of the mailbox to monitor for new emails.
- `folder` (string) one of `inbox`, `sentitems`, `drafts`, `deleteditems`, `junkemail`, `archive`: The mail folder to watch for new messages.
- `polling_interval` (number): How often to check for new emails. Minimum 60 seconds.
- `attachment_threshold` (number): Number of attachments at or above which the email routes to the heavy_attachments port. Useful for routing to a dedicated attachment processing node.

In expressions (later nodes read its output; use your node's label instead of "Outlook - New Email"):

- `$("Outlook - New Email").item.json.id` (string): The message ID. Use this for reply/forward/delete operations.
- `$("Outlook - New Email").item.json.subject` (string)
- `$("Outlook - New Email").item.json.from` (string): Sender email address.
- `$("Outlook - New Email").item.json.to` (array): Recipient email addresses.
- `$("Outlook - New Email").item.json.receivedDateTime` (string)
- `$("Outlook - New Email").item.json.body` (string): Email body content.
- `$("Outlook - New Email").item.json.bodyPreview` (string)
- `$("Outlook - New Email").item.json.isRead` (boolean)
- `$("Outlook - New Email").item.json.hasAttachments` (boolean)
- `$("Outlook - New Email").item.json.attachmentCount` (number): Number of attachments.
- `$("Outlook - New Email").item.json.importance` (string)
- `$("Outlook - New Email").item.json.messages` (array): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.count` (number): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.hasNewEmails` (boolean): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.lastTimeChecked` (string): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.previousCheckAt` (string): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.cc` (array): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.bodyContentType` (string): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.conversationId` (string): returned by the worker, not suggested by the editor.
- `$("Outlook - New Email").item.json.internetMessageId` (string): returned by the worker, not suggested by the editor.

How it works: Starts a workflow with the new messages of one Outlook mailbox folder. On a schedule it checks once per polling interval since the last check; in a manual run it waits until mail arrives (up to 30 minutes).

1. What starts it: the backend scheduler checks every 10 seconds the active workflows that have a published version and contain this node, and starts the published version when `polling_interval` seconds (default 60) have passed since its last start, with the input `{ $scheduled: true }` plus the stored `$trigger_state`.
2. Resolves the node config, requires `connection_id` and `mailbox_email`, gets a Graph token and always targets `/users/<mailbox_email>`.
3. If the incoming item has `resource` (a Graph change notification), it fetches that message and returns it on `out`.
4. Scheduled run: one query for messages of `folder` received from `$trigger_state.lastTimeChecked` up to now, oldest first, at most 50. Manual run: the same query every `polling_interval` seconds from the moment the run started, refreshing the token each cycle, until a message arrives or 30 minutes pass.
5. Counts the attachments (up to 100) of each message that has them, and when exactly one message arrived it copies that message's fields to the root of the output.
6. Chooses `empty` when no message arrived, `heavy_attachments` when exactly one arrived and its `attachmentCount` is at least `attachment_threshold`, and `out` otherwise. It returns `meta.trigger_state.lastTimeChecked`, which the backend merges into the workflow's stored trigger state after the run.

Ports at runtime:

- `out`: New messages arrived (and not the heavy single-message case). The root fields of the email are present only when exactly one message arrived. Data: `{"messages":[{"id":"AAMkAGI2TG93AAA=","subject":"Order 123 question","from":"ana@example.com","to":["support@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:02:51Z","body":"<html><body><p>Hello, where is my order?</p></body></html>","bodyContentType":"html","bodyPreview":"Hello, where is my order?","isRead":false,"hasAttachments":true,"importance":"normal","conversationId":"AAQkAGI2TG93CCC=","internetMessageId":"<CAF1x2y3z@mail.example.com>","attachmentCount":1}],"count":1,"hasNewEmails":true,"lastTimeChecked":"2026-11-26T14:03:00.120Z","previousCheckAt":"2026-11-26T14:02:00.004Z","id":"AAMkAGI2TG93AAA=","subject":"Order 123 question","from":"ana@example.com","to":["support@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:02:51Z","body":"<html><body><p>Hello, where is my order?</p></body></html>","bodyContentType":"html","bodyPreview":"Hello, where is my order?","isRead":false,"hasAttachments":true,"importance":"normal","conversationId":"AAQkAGI2TG93CCC=","internetMessageId":"<CAF1x2y3z@mail.example.com>","attachmentCount":1}`
- `heavy_attachments`: Exactly one message arrived and it has `attachment_threshold` attachments or more. The output has the same shape as `out`. Data: `{"messages":[{"id":"AAMkAGI2TG94AAA=","subject":"Scanned documents","from":"ana@example.com","to":["support@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:03:40Z","body":"<html><body><p>Attached.</p></body></html>","bodyContentType":"html","bodyPreview":"Attached.","isRead":false,"hasAttachments":true,"importance":"normal","conversationId":"AAQkAGI2TG94CCC=","internetMessageId":"<CAF4u5v6w@mail.example.com>","attachmentCount":7}],"count":1,"hasNewEmails":true,"lastTimeChecked":"2026-11-26T14:04:00.087Z","previousCheckAt":"2026-11-26T14:03:00.120Z","id":"AAMkAGI2TG94AAA=","subject":"Scanned documents","from":"ana@example.com","to":["support@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:03:40Z","body":"<html><body><p>Attached.</p></body></html>","bodyContentType":"html","bodyPreview":"Attached.","isRead":false,"hasAttachments":true,"importance":"normal","conversationId":"AAQkAGI2TG94CCC=","internetMessageId":"<CAF4u5v6w@mail.example.com>","attachmentCount":7}`
- `empty`: No new message in this check. When a manual run waits 30 minutes without mail, the output also has `timedOut: true` and `polledForMs`. Data: `{"messages":[],"count":0,"hasNewEmails":false,"lastTimeChecked":"2026-11-26T14:05:00.031Z","previousCheckAt":"2026-11-26T14:04:00.087Z"}`
- `error`: A validation failed (the output is the envelope `{ ok, errors, port }`) or the Graph query failed (the output is `{ error }`). Data: `{"error":"Request failed with status code 403"}`

Errors:

- `Microsoft 365 credential is required` → `error`: `connection_id` is empty. `Mailbox email is required` is the same check for `mailbox_email`.
- `Failed to resolve Microsoft 365 access token` → `error`: The credential could not be resolved or the token request failed.
- `Poll failed: <message>` → `error`: The message query failed, for example 403 when the app lacks `Mail.Read` on the mailbox or 404 for an unknown mailbox.
- `Failed to fetch email from resource: <message>` → `error`: The message referenced by a change notification could not be read.

Config behaviour in the code:

- `polling_interval`: The 60-second minimum is not enforced. The scheduler reads it from the workflow draft, and in manual runs it is the wait between checks.
- `attachment_threshold`: Only evaluated when exactly one message arrived; with several messages the port is always `out`.
- `folder`: A Graph well-known folder name, used as is in the request path.

Notes and limits:

- Test vs production: only the published version is started by the scheduler, so a draft never polls on its own. Running the workflow manually starts the blocking polling loop instead; with sample data the engine skips this node and passes the sample input on `out`.
- The first scheduled run (no stored state) checks the window from now to now, so it finds nothing; mail is picked up from the next cycle on.
- At most 50 messages are read per check and `lastTimeChecked` then moves to now, so messages beyond the first 50 in one interval are not picked up. When several messages arrive, process `messages` (for example with `flow.split`).
- The mailbox is addressed as `/users/<mailbox_email>`, so the credential needs application permission `Mail.Read` (client credentials). The full message `body` is included in the output.

Example node:

```json
{
  "node_id": "node-support-inbox",
  "label": "Support inbox",
  "operator_slug": "connectors.microsoft.outlook.trigger",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "mailbox_email": "support@example.com",
    "folder": "inbox",
    "polling_interval": 60,
    "attachment_threshold": 5
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/connectors.microsoft.outlook.trigger.md

## Outlook - Multi-Mailbox Trigger (`connectors.microsoft.outlook.trigger.multi` 1.0.0)

Status: partial. The scheduler does not start this trigger: it only runs when started manually, and it fires once per run, not once per email and mailbox.

Triggers when a new email arrives in ANY of multiple Microsoft Outlook mailboxes.

Ports: `out` (default), `heavy_attachments`, `empty`, `error`

Config:

- `connection_id` (string, required): Credential for Microsoft Graph API access. The app registration must have Mail.Read permission (Application) on all monitored mailboxes. Accepts credentials of type `oauth2` (access + refresh token), `service-account` (tenant id + client id + client secret), or `object` (advanced Graph config).
- `mailbox_emails` (array, required): List of mailbox email addresses to monitor. Each email address must be accessible by the configured credential.
- `folder` (string) one of `inbox`, `sentitems`, `drafts`, `deleteditems`, `junkemail`, `archive`: The mail folder to watch for new messages (same folder applies to all mailboxes).
- `polling_interval` (number): How often to check for new emails. Minimum 60 seconds. Each mailbox is checked in parallel per cycle.
- `attachment_threshold` (number): Number of attachments at or above which the email routes to the heavy_attachments port instead of out.
- `max_emails_per_cycle` (number): Graph API $top value. Cap on how many new emails per mailbox are fetched in a single polling cycle (rest wait for next cycle).

In expressions (later nodes read its output; use your node's label instead of "Outlook - Multi-Mailbox Trigger"):

- `$("Outlook - Multi-Mailbox Trigger").item.json.id` (string): The Graph message ID. Use this for reply/forward/delete operations.
- `$("Outlook - Multi-Mailbox Trigger").item.json.mailbox_email` (string): The mailbox this email was received in. Use this for per-mailbox routing downstream.
- `$("Outlook - Multi-Mailbox Trigger").item.json.subject` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.from` (string): Sender email address.
- `$("Outlook - Multi-Mailbox Trigger").item.json.to` (array): Recipient email addresses.
- `$("Outlook - Multi-Mailbox Trigger").item.json.cc` (array)
- `$("Outlook - Multi-Mailbox Trigger").item.json.receivedDateTime` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.body` (string): Email body content.
- `$("Outlook - Multi-Mailbox Trigger").item.json.bodyContentType` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.bodyPreview` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.isRead` (boolean)
- `$("Outlook - Multi-Mailbox Trigger").item.json.hasAttachments` (boolean)
- `$("Outlook - Multi-Mailbox Trigger").item.json.attachmentCount` (number) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Outlook - Multi-Mailbox Trigger").item.json.importance` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.conversationId` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.internetMessageId` (string)
- `$("Outlook - Multi-Mailbox Trigger").item.json.messages` (array): returned by the worker, not suggested by the editor.
- `$("Outlook - Multi-Mailbox Trigger").item.json.count` (number): returned by the worker, not suggested by the editor.
- `$("Outlook - Multi-Mailbox Trigger").item.json.hasNewEmails` (boolean): returned by the worker, not suggested by the editor.
- `$("Outlook - Multi-Mailbox Trigger").item.json.lastTimeChecked` (string): returned by the worker, not suggested by the editor.

How it works: Starts a workflow with the new messages of several Outlook mailboxes, checked in parallel, keeping a separate last-check time per mailbox. Each run emits one output with every new message in `messages` and the first one copied to the root.

1. What starts it: a manual run of the workflow. The backend scheduler does not start this node in this version (it only schedules `cron.trigger` and `connectors.microsoft.outlook.trigger`); the scheduled branch runs only when the input carries `$scheduled: true`.
2. Resolves the node config, requires `connection_id` and at least one address in `mailbox_emails` (array or comma-separated string), and gets a Graph token.
3. For each mailbox, queries `folder` for messages received since its `$trigger_state.perMailbox[<mailbox>].lastTimeChecked` (or since now when there is none), oldest first, at most `max_emails_per_cycle` (default 50), and stamps each message with `mailbox_email`.
4. Scheduled branch: one pass; a mailbox whose query fails is skipped and keeps its last-check time. Manual run: repeats the pass every `polling_interval` seconds, refreshing the token, until any mailbox has mail or 30 minutes pass; a failing mailbox fails the run.
5. Counts the attachments (up to 100) of the messages that have them, copies the first message's fields to the root, and chooses `empty` (no mail), `heavy_attachments` (the first message has `attachment_threshold` attachments or more) or `out`. Returns `meta.trigger_state.perMailbox`, which the backend stores after the run.

Ports at runtime:

- `out`: At least one mailbox had new mail and the first message is below the attachment threshold. Data: `{"messages":[{"id":"AAMkAGI2TG93AAA=","subject":"Invoice request","from":"ana@example.com","to":["billing@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:02:51Z","body":"<html><body><p>Please send the invoice.</p></body></html>","bodyContentType":"html","bodyPreview":"Please send the invoice.","isRead":false,"hasAttachments":false,"importance":"normal","conversationId":"AAQkAGI2TG93CCC=","internetMessageId":"<CAF1x2y3z@mail.example.com>","mailbox_email":"billing@example.com"}],"count":1,"hasNewEmails":true,"lastTimeChecked":"2026-11-26T14:03:00.120Z","id":"AAMkAGI2TG93AAA=","subject":"Invoice request","from":"ana@example.com","to":["billing@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:02:51Z","body":"<html><body><p>Please send the invoice.</p></body></html>","bodyContentType":"html","bodyPreview":"Please send the invoice.","isRead":false,"hasAttachments":false,"importance":"normal","conversationId":"AAQkAGI2TG93CCC=","internetMessageId":"<CAF1x2y3z@mail.example.com>","mailbox_email":"billing@example.com"}`
- `heavy_attachments`: The first message has `attachment_threshold` attachments or more. Same shape as `out`, with `attachmentCount` on the message. Data: `{"messages":[{"id":"AAMkAGI2TG94AAA=","subject":"Scanned documents","from":"ana@example.com","to":["support@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:03:40Z","body":"<html><body><p>Attached.</p></body></html>","bodyContentType":"html","bodyPreview":"Attached.","isRead":false,"hasAttachments":true,"importance":"normal","conversationId":"AAQkAGI2TG94CCC=","internetMessageId":"<CAF4u5v6w@mail.example.com>","mailbox_email":"support@example.com","attachmentCount":7}],"count":1,"hasNewEmails":true,"lastTimeChecked":"2026-11-26T14:04:00.087Z","id":"AAMkAGI2TG94AAA=","subject":"Scanned documents","from":"ana@example.com","to":["support@example.com"],"cc":[],"receivedDateTime":"2026-11-26T14:03:40Z","body":"<html><body><p>Attached.</p></body></html>","bodyContentType":"html","bodyPreview":"Attached.","isRead":false,"hasAttachments":true,"importance":"normal","conversationId":"AAQkAGI2TG94CCC=","internetMessageId":"<CAF4u5v6w@mail.example.com>","mailbox_email":"support@example.com","attachmentCount":7}`
- `empty`: No mailbox had new mail (scheduled branch), or a manual run waited 30 minutes without mail (then with `timedOut: true` and `polledForMs`). Data: `{"messages":[],"count":0,"hasNewEmails":false,"lastTimeChecked":"2026-11-26T14:33:00.502Z","timedOut":true,"polledForMs":1800381}`
- `error`: A validation failed (the output is the envelope `{ ok, errors, port }`) or, in a manual run, a mailbox query failed (the output is `{ error }`). Data: `{"ok":false,"errors":["At least one mailbox email is required"],"port":"error"}`

Errors:

- `Microsoft 365 credential is required` → `error`: `connection_id` is empty.
- `At least one mailbox email is required` → `error`: `mailbox_emails` is empty or contains no valid string.
- `Failed to resolve Microsoft 365 access token` → `error`: The credential could not be resolved or the token request failed.
- `Poll failed: <message>` → `error`: Manual run: the query of one of the mailboxes failed (for example 403 without `Mail.Read` on that mailbox).

Config behaviour in the code:

- `mailbox_emails`: Accepts an array or a comma-separated string. Every mailbox must be readable by the credential with application permission `Mail.Read`.
- `attachment_threshold`: Evaluated on the first message only, even when several arrived.
- `polling_interval`: Wait between passes in a manual run. The 60-second minimum is not enforced, and the backend scheduler does not use it for this node.

Notes and limits:

- The definition says it fires once per email per mailbox; the code fires once per run. All the messages found are in `messages` and only the first is copied to the root, and the last-check times advance for all of them, so iterate `messages` (for example with `flow.split`) instead of relying on the root fields.
- Unlike the single-mailbox trigger, a manual run starts from the stored per-mailbox last-check times when they exist, so it also returns mail received since the previous run.
- With sample data the engine skips this node and passes the sample input on `out`. A manual run blocks for up to 30 minutes.

Example node:

```json
{
  "node_id": "node-shared-inboxes",
  "label": "Shared inboxes",
  "operator_slug": "connectors.microsoft.outlook.trigger.multi",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "mailbox_emails": [
      "billing@example.com",
      "support@example.com"
    ],
    "folder": "inbox",
    "polling_interval": 60,
    "attachment_threshold": 5,
    "max_emails_per_cycle": 50
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/connectors.microsoft.outlook.trigger.multi.md
