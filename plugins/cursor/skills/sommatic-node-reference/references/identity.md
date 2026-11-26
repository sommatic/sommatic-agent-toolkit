# identity nodes

## Check Consent (`consent.check` 1.0.0)

Status: experimental. Mock: always leaves through `yes`; `purpose` and the subject are not checked against any consent record.

Checks if User has consented to activity.

Ports: `yes` (default), `no`, `error`

Config:

- `user_id` (string, required)
- `purpose` (string, required)

In expressions (later nodes read its output; use your node's label instead of "Check Consent"):

- `$("Check Consent").item.json.consented` (boolean)
- `$("Check Consent").item.json.timestamp` (string)

How it works: Placeholder consent check: it validates that `user_id` is set and always answers `yes` with `consented: true`. No consent platform is queried and `purpose` is not evaluated.

1. Resolves the config: expressions in `user_id` and `purpose` are evaluated against the run.
2. Leaves through `error` with `user_id is required` when `user_id` is empty.
3. Does not look up any consent record: the decision is hard-coded to consented.
4. Returns `{ consented: true, timestamp }` on `yes`, where `timestamp` is the evaluation time in ISO 8601.

Ports at runtime:

- `yes`: Always, once `user_id` is set. Data: `{"consented":true,"timestamp":"2026-11-26T15:04:05.000Z"}`
- `no`: Never emitted: the worker has no path that denies consent.
- `error`: `user_id` is empty. Data: `{"error":"user_id is required"}`

Errors:

- `user_id is required` → `error`: `user_id` is empty or its expression resolved to an empty value. Check the expression against the input item.

Config behaviour in the code:

- `purpose`: Required by the schema but ignored at runtime: the answer is the same for every purpose.

Notes and limits:

- Do not rely on this node to enforce consent: it never routes to `no`. Until a real consent source is connected, check consent with an explicit call (for example `io.http`) and a `flow.if`.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-check-consent",
  "label": "Check marketing consent",
  "operator_slug": "consent.check",
  "operator_version": "1.0.0",
  "config": {
    "user_id": "{{ $json.customer_id }}",
    "purpose": "marketing_email"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/consent.check.md

## Decrypt Data (`crypto.decrypt` 2.0.0)

Status: available

Decrypts a value produced by crypto.encrypt or $encrypt.

Ports: `out` (default), `error`

Config:

- `connection_id` (string): Sommatic AI credential resolved server-side (recommended). Accepts credentials of type `encryption-key`.
- `key` (string): Encryption key as a literal. Allowed, but it is stored in the flow, its version history and Git: prefer connection_id.
- `encrypted` (string, required): v1.<iv>.<tag>.<ciphertext>

In expressions (later nodes read its output; use your node's label instead of "Decrypt Data"):

- `$("Decrypt Data").item.json.data` (any): Decrypted value
- `$("Decrypt Data").item.json.data.card_last4` (string): returned by the worker, not suggested by the editor.
- `$("Decrypt Data").item.json.data.amount` (number): returned by the worker, not suggested by the editor.
- `$("Decrypt Data").item.json.data.currency` (string): returned by the worker, not suggested by the editor.

How it works: Decrypts a `v1.<iv>.<tag>.<ciphertext>` token produced by `crypto.encrypt` and returns the original JSON value under `data`.

1. Resolves the config; `encrypted` is usually `{{ $json.encrypted }}`.
2. Leaves through `error` with `encrypted data is required` when `encrypted` is empty.
3. Picks the key: `connection_id` first, otherwise the literal `key`.
4. Checks the format: four dot-separated parts, the first one `v1`.
5. Decrypts with AES-256-GCM and verifies the authentication tag: a wrong key or an altered token fails.
6. Returns `{ data: <original value> }` on `out`, with the audit record in `meta.crypto`.

Ports at runtime:

- `out`: The token was decrypted and authenticated. Data: `{"data":{"card_last4":"4242","amount":129.9,"currency":"USD"}}`
- `error`: The token is missing or malformed, the key is wrong, or the credential cannot be resolved. Data: `{"error":"Decryption failed: wrong key or tampered value"}`

Errors:

- `encrypted data is required` → `error`: `encrypted` is empty.
- `Invalid encrypted value: expected v1.<iv>.<tag>.<ciphertext>` → `error`: The value is not a token from `crypto.encrypt` (for example the whole `{ encrypted, algorithm }` object was passed instead of `encrypted`).
- `Decryption failed: wrong key or tampered value` → `error`: The key differs from the one used to encrypt, or the token was altered or truncated.
- `A key is required: pass { credential: "<alias>" } (recommended) or { key }` → `error`: Neither `connection_id` nor the literal key field is set. Select a credential in `connection_id`.
- `credential binding 'connection' has no key usable for symmetric` → `error`: The credential resolved, but its secret is empty or is an object without a usable field. Store the key as a string, or as an object with the field this operation reads (see `connection_id`).
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential id does not exist or is not available to this workflow. Check the id and the credential type.

Config behaviour in the code:

- `connection_id`: Takes precedence over the literal `key`. The credential is resolved on the server when the node runs, so the secret never appears in the flow. A string secret is used as the key; an object secret must carry `key` or `secret`. It must hold the same key used by `crypto.encrypt`.
- `key`: A literal key works, but it is stored in the flow, its version history and Git, and `meta.warnings` reports it on every run. Prefer `connection_id`.

Notes and limits:

- The value comes back under `data.data`: read it downstream as `{{ $json.data.amount }}`.
- The decrypted value is plain data in the run from this point on: avoid sending it to logs or external systems you do not need.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-decrypt-payment",
  "label": "Decrypt payment details",
  "operator_slug": "crypto.decrypt",
  "operator_version": "2.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "encrypted": "{{ $json.encrypted }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/crypto.decrypt.md

## Encrypt Data (`crypto.encrypt` 2.0.0)

Status: available

Encrypts data with AES-256-GCM (random IV, authenticated).

Ports: `out` (default), `error`

Config:

- `connection_id` (string): Sommatic AI credential resolved server-side (recommended). Accepts credentials of type `encryption-key`.
- `key` (string): Encryption key (64 hex chars, base64 of 32 bytes, or a passphrase) as a literal. Allowed, but it is stored in the flow, its version history and Git: prefer connection_id.
- `data` (any, required): Data to encrypt (any JSON value)

In expressions (later nodes read its output; use your node's label instead of "Encrypt Data"):

- `$("Encrypt Data").item.json.encrypted` (string): v1.<iv>.<tag>.<ciphertext> (base64url)
- `$("Encrypt Data").item.json.algorithm` (string)

How it works: Encrypts any JSON value with AES-256-GCM and returns a versioned token `v1.<iv>.<tag>.<ciphertext>` (base64url). The key comes from an `encryption-key` credential (`connection_id`) or, discouraged, from a literal `key`.

1. Resolves the config. A pure expression such as `{{ $json.payment }}` in `data` keeps the value type; mixed text always yields a string.
2. Leaves through `error` with `data is required` when `data` is undefined, null or an empty string.
3. Picks the key: `connection_id` first, otherwise the literal `key`. With neither, the node leaves through `error`.
4. Wraps the value as `{ "v": data }`, encrypts it with a random 12-byte IV and joins version, IV, authentication tag and ciphertext with dots.
5. Returns `{ encrypted, algorithm }` on `out`, with a secret-free audit record in `meta.crypto` and literal-key warnings in `meta.warnings`.

Ports at runtime:

- `out`: The value was encrypted. Data: `{"encrypted":"v1.sEZVicEyZQ3qzFNu.L_Y2ciTg_ZoET8aUKmDTuw.SRzvsE_YNuaJMYT7_OF3xFIwECFqgqkxBnj3iyY","algorithm":"aes-256-gcm"}`
- `error`: `data` is missing, no key is configured, or the credential cannot be resolved or has no usable key. Data: `{"error":"data is required"}`

Errors:

- `data is required` → `error`: `data` is empty or its expression resolved to nothing. `0` and `false` are valid values.
- `A key is required: pass { credential: "<alias>" } (recommended) or { key }` → `error`: Neither `connection_id` nor the literal key field is set. Select a credential in `connection_id`.
- `credential binding 'connection' has no key usable for symmetric` → `error`: The credential resolved, but its secret is empty or is an object without a usable field. Store the key as a string, or as an object with the field this operation reads (see `connection_id`).
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential id does not exist or is not available to this workflow. Check the id and the credential type.

Config behaviour in the code:

- `connection_id`: Takes precedence over the literal `key`. The credential is resolved on the server when the node runs, so the secret never appears in the flow. A string secret is used as the key; an object secret must carry `key` or `secret`.
- `key`: Used only when `connection_id` is empty. Accepts 64 hexadecimal characters, base64 of 32 bytes, or any other text as a passphrase. Literal keys work, but they are stored in the flow, its version history and Git, and `meta.warnings` reports them.
- `data`: Any JSON value. Objects, arrays, numbers and booleans come back with their type from `crypto.decrypt`.

Notes and limits:

- Every run uses a fresh random IV, so the same value encrypted twice gives different tokens. Do not compare tokens for equality; use `crypto.hash` for that.
- Only `crypto.decrypt` with the same key reads the token (format `v1`).
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-encrypt-payment",
  "label": "Encrypt payment details",
  "operator_slug": "crypto.encrypt",
  "operator_version": "2.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "data": "{{ $json.payment }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/crypto.encrypt.md

## Hash Data (`crypto.hash` 2.0.0)

Status: available

Hashes data with SHA-256, SHA-384 or SHA-512 (hex).

Ports: `out` (default), `error`

Config:

- `data` (any, required): Data to hash (objects are JSON-serialized)
- `algorithm` (string) one of `sha256`, `sha384`, `sha512`

In expressions (later nodes read its output; use your node's label instead of "Hash Data"):

- `$("Hash Data").item.json.hash` (string)

How it works: Computes the hexadecimal SHA-256, SHA-384 or SHA-512 digest of a value. Strings are hashed as UTF-8; any other value is JSON-serialized first.

1. Resolves the config; use a pure expression such as `{{ $json.email }}` in `data`.
2. Leaves through `error` with `data is required` when `data` is undefined, null or an empty string.
3. Checks `algorithm` (default `sha256`) against `sha256`, `sha384` and `sha512`.
4. Serializes non-string values with `JSON.stringify` and digests the UTF-8 text.
5. Returns `{ hash }` (lowercase hex) on `out`, with `meta.crypto`.

Ports at runtime:

- `out`: The digest was computed. Data: `{"hash":"8c87b489ce35cf2e2f39f80e282cb2e804932a56a213983eeeb428407d43b52d"}`
- `error`: `data` is missing or the algorithm is not supported. Data: `{"error":"Unsupported hash algorithm: md5"}`

Errors:

- `data is required` → `error`: `data` is empty or its expression resolved to nothing. `0` and `false` are valid values.
- `Unsupported hash algorithm: <algorithm>` → `error`: Only `sha256`, `sha384` and `sha512` are accepted.

Config behaviour in the code:

- `data`: Objects are serialized with `JSON.stringify`, so key order matters: `{"a":1,"b":2}` and `{"b":2,"a":1}` give different hashes. Normalize the value first when you compare hashes across systems.

Notes and limits:

- The digest is unkeyed: the same input always gives the same hash, which makes it suitable for equality checks and pseudonymous keys.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-hash-email",
  "label": "Hash customer email",
  "operator_slug": "crypto.hash",
  "operator_version": "2.0.0",
  "config": {
    "data": "{{ $json.email }}",
    "algorithm": "sha256"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/crypto.hash.md

## Redact PII (`pii.redact` 1.0.0)

Status: available

Redacts Personally Identifiable Information (PII) from text or JSON objects to ensure data privacy and compliance.

Ports: `out` (default), `error`

Config:

- `input` (object, required): Text or JSON Object to redact
- `strategy` (string) one of `mask`, `remove`
- `rules` (array): Regex or Predefined Types

In expressions (later nodes read its output; use your node's label instead of "Redact PII"):

- `$("Redact PII").item.json.result` (object): Redacted content
- `$("Redact PII").item.json.result.customer` (string): returned by the worker, not suggested by the editor.
- `$("Redact PII").item.json.result.email` (string): returned by the worker, not suggested by the editor.
- `$("Redact PII").item.json.result.card` (string): returned by the worker, not suggested by the editor.
- `$("Redact PII").item.json.result.note` (string): returned by the worker, not suggested by the editor.

How it works: Masks or removes PII in the node input item with regular expressions: email addresses and card numbers by default, plus US-style SSN and phone patterns or your own patterns when listed in `rules`.

1. Takes the node input item (the previous node output) as the content to redact. The `input` field configured on the node is not used.
2. Serializes the item to a JSON string.
3. Applies each entry of `rules` in order: a preset name (`email`, `credit_card`, `ssn`, `phone`) or, otherwise, the text compiled as a regular expression with the `g` flag. Invalid patterns are skipped without notice.
4. Replaces every match with `*` repeated to the match length (`strategy: "mask"`, the default) or with nothing (`"remove"`).
5. Parses the string back to JSON and returns it under `result` on `out`.

Ports at runtime:

- `out`: The item was redacted and parsed back. Data: `{"result":{"customer":"Jane","email":"****************","card":"*******************","note":"call 555-123-4567"}}`
- `error`: `rules` is not an array, or a replacement broke the serialized JSON. Data: `{"error":"rules.forEach is not a function"}`

Errors:

- `rules.forEach is not a function` → `error`: `rules` is a string or an object. Pass an array, for example `["email", "phone"]`.
- `Unexpected token '*', "<serialized item>" is not valid JSON` → `error`: A pattern matched a JSON number (for example a phone stored as `5551234567`) or JSON syntax (quotes, braces, colons), so the text no longer parses. Store such values as strings or anchor custom patterns to value content. The message includes a fragment of the serialized item.

Config behaviour in the code:

- `input`: Ignored: the runtime replaces it with the node input item. To redact only part of the data, shape the item first with a previous node such as `data.transform`.
- `rules`: Default `["email", "credit_card"]`: `ssn` and `phone` apply only when listed. Presets: `email` (local@domain.tld), `credit_card` (16 digits in four groups of four, optionally separated by `-` or a space), `ssn` (`123-45-6789`), `phone` (10 digits as `555-123-4567`, `555.123.4567` or `5551234567`; no country code, parentheses or spaces). Patterns check format only, with no checksum. Custom patterns are case-sensitive and run over the serialized JSON, so they also match object keys.
- `strategy`: Any value other than `remove` masks. Masking keeps the original length; `remove` leaves an empty string in place of the match.

Notes and limits:

- Only the listed patterns are redacted: names, addresses, national ids in other formats and 15-digit card numbers pass through unchanged.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-redact-ticket",
  "label": "Redact ticket PII",
  "operator_slug": "pii.redact",
  "operator_version": "1.0.0",
  "config": {
    "input": "{{ $json }}",
    "strategy": "mask",
    "rules": [
      "email",
      "credit_card",
      "phone"
    ]
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/pii.redact.md

## Inspect Token (`token.inspect` 2.0.0)

Status: available

Verifies a JWT with a Sommatic AI credential (recommended) or a literal key.

Ports: `out` (default), `invalid`, `error`

Config:

- `token` (string, required)
- `connection_id` (string): Sommatic AI credential resolved server-side (recommended). Accepts credentials of type `jwt-signing`.
- `secret_key` (string): Verification secret or public key as a literal. Allowed, but it is stored in the flow, its version history and Git: prefer connection_id.
- `algorithm` (string) one of `HS256`, `HS384`, `HS512`, `RS256`, `RS384`, `RS512`, `ES256`, `ES384`, `ES512`

In expressions (later nodes read its output; use your node's label instead of "Inspect Token"):

- `$("Inspect Token").item.json.valid` (boolean)
- `$("Inspect Token").item.json.verified` (boolean)
- `$("Inspect Token").item.json.payload` (object)
- `$("Inspect Token").item.json.header` (object)
- `$("Inspect Token").item.json.error` (string) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Inspect Token").item.json.payload.sub` (string): returned by the worker, not suggested by the editor.
- `$("Inspect Token").item.json.payload.role` (string): returned by the worker, not suggested by the editor.
- `$("Inspect Token").item.json.payload.iat` (number): returned by the worker, not suggested by the editor.
- `$("Inspect Token").item.json.payload.exp` (number): returned by the worker, not suggested by the editor.
- `$("Inspect Token").item.json.header.alg` (string): returned by the worker, not suggested by the editor.
- `$("Inspect Token").item.json.header.typ` (string): returned by the worker, not suggested by the editor.

How it works: Verifies a JWT signature and its time claims with the key you provide, and returns the claims and header. Without a key it only decodes the token and sends it to `invalid`.

1. Resolves the config; leaves through `error` with `token is required` when `token` is empty.
2. Picks the key: `connection_id` first, otherwise the literal `secret_key`.
3. With no key, decodes the token without checking it and returns its claims and header on `invalid`, never as valid.
4. Otherwise verifies the signature allowing only `algorithm` (default `HS256`), and checks `exp` and `nbf`.
5. Valid: returns `{ valid: true, verified: true, payload, header }` on `out`. Not valid: returns `{ valid: false, verified: false, error }` on `invalid`.

Ports at runtime:

- `out`: The signature and time claims are valid. Data: `{"valid":true,"verified":true,"payload":{"sub":"usr_123","role":"approver","iat":1795724213,"exp":1795725113},"header":{"alg":"HS256","typ":"JWT"}}`
- `invalid`: Verification failed (bad signature, expired, malformed, other algorithm), or no key is configured. Without a key the data also carries the unverified `payload` and `header`, and there is no `meta`. Data: `{"valid":false,"verified":false,"error":"jwt expired"}`
- `error`: `token` is empty or the credential cannot be resolved. Data: `{"error":"token is required"}`

Errors:

- `token is required` → `error`: `token` is empty.
- `invalid signature` → `invalid`: The token was signed with a different key.
- `jwt expired` → `invalid`: The `exp` claim is in the past.
- `jwt malformed` → `invalid`: The value is not a JWT (three base64url parts).
- `invalid algorithm` → `invalid`: The token header uses an algorithm other than `algorithm`. Set `algorithm` to the one the issuer uses.
- `Signature not verified: no key configured` → `invalid`: Neither `connection_id` nor `secret_key` is set, so the token was only decoded.
- `credential binding 'connection' has no key usable for verify` → `invalid`: The credential resolved, but its secret is empty or is an object without a usable field. Store the key as a string, or as an object with the field this operation reads (see `connection_id`).
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential id does not exist or is not available to this workflow. Check the id and the credential type.

Config behaviour in the code:

- `connection_id`: Takes precedence over `secret_key`. Resolved on the server when the node runs. A string secret is used as the key; an object secret is read as `public_key`, then `secret`, then `key`.
- `secret_key`: A literal key works, but it is stored in the flow, its version history and Git, and `meta.warnings` reports it on every run. Prefer `connection_id`.
- `algorithm`: Exactly one algorithm is accepted. A token signed with any other algorithm goes to `invalid`.

Notes and limits:

- The definition describes `out` as "valid or decoded", but decoded-only tokens (no key) always go to `invalid`.
- Audience (`aud`) and issuer (`iss`) are not checked: compare them yourself with a `flow.if` on `payload` after `out`.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-verify-approval-token",
  "label": "Verify approval token",
  "operator_slug": "token.inspect",
  "operator_version": "2.0.0",
  "config": {
    "token": "{{ $json.token }}",
    "connection_id": "pi-credential-xxxx",
    "algorithm": "HS256"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/token.inspect.md

## Issue Token (`token.issue` 2.0.0)

Status: available

Issues a JWT signed with a Sommatic AI credential (recommended) or a literal secret.

Ports: `out` (default), `error`

Config:

- `connection_id` (string): Sommatic AI credential resolved server-side (recommended). Accepts credentials of type `jwt-signing`.
- `secret_key` (string): Signing secret or private key as a literal. Allowed, but it is stored in the flow, its version history and Git: prefer connection_id.
- `payload` (object, required): Token claims
- `ttl_sec` (integer)
- `algorithm` (string) one of `HS256`, `HS384`, `HS512`, `RS256`, `RS384`, `RS512`, `ES256`, `ES384`, `ES512`

In expressions (later nodes read its output; use your node's label instead of "Issue Token"):

- `$("Issue Token").item.json.token` (string)
- `$("Issue Token").item.json.expires_at` (string)

How it works: Signs a JWT with the claims you provide and an expiry of `ttl_sec` seconds. Supports HS256/384/512, RS256/384/512 and ES256/384/512; the key comes from a `jwt-signing` credential or a literal `secret_key`.

1. Resolves the config. Claims come from `payload`; when the node has no `payload` configured, the node input item is used as the claims.
2. Leaves through `error` with `payload is required` when the claims are missing or not an object.
3. Uses `ttl_sec` when it is a positive number, otherwise 3600 seconds.
4. Picks the key: `connection_id` first, otherwise the literal `secret_key`.
5. Signs with `algorithm` (default `HS256`); the token gets `iat` and `exp` claims.
6. Returns `{ token, expires_at }` on `out`, with `meta.crypto` and `meta.warnings`.

Ports at runtime:

- `out`: The token was signed. Data: `{"token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfMTIzIiwicm9sZSI6ImFwcHJvdmVyIiwiaWF0IjoxNzk1NzI0MjEzLCJleHAiOjE3OTU3MjUxMTN9.<signature>","expires_at":"2026-11-26T15:19:05.000Z"}`
- `error`: Claims are missing, the algorithm or key is not valid, or the credential cannot be resolved. Data: `{"error":"Unsupported JWT algorithm: PS256"}`

Errors:

- `payload is required` → `error`: `payload` resolved to something that is not an object (a string, for example from mixed text).
- `Unsupported JWT algorithm: <algorithm>` → `error`: `algorithm` is not one of the nine listed values.
- `Bad "options.expiresIn" option the payload already has an "exp" property.` → `error`: The claims already contain `exp`. Remove it: the expiry always comes from `ttl_sec`.
- `secretOrPrivateKey must be an asymmetric key when using <algorithm>` → `error`: An RS* or ES* algorithm was chosen with a shared secret. Use a PEM private key of the matching type.
- `A key is required: pass { credential: "<alias>" } (recommended) or { key }` → `error`: Neither `connection_id` nor the literal key field is set. Select a credential in `connection_id`.
- `credential binding 'connection' has no key usable for sign` → `error`: The credential resolved, but its secret is empty or is an object without a usable field. Store the key as a string, or as an object with the field this operation reads (see `connection_id`).
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential id does not exist or is not available to this workflow. Check the id and the credential type.

Config behaviour in the code:

- `connection_id`: Takes precedence over `secret_key`. Resolved on the server when the node runs. A string secret is used as the key; an object secret is read as `private_key`, then `secret`, then `key`.
- `secret_key`: A literal key works, but it is stored in the flow, its version history and Git, and `meta.warnings` reports it on every run. Prefer `connection_id`.
- `payload`: Optional in practice: when it is not configured, the whole input item becomes the claims. Configure it explicitly to avoid signing fields you did not intend to.
- `ttl_sec`: Zero, negative or non-numeric values fall back to 3600. Every token expires; there is no option for tokens without `exp`.

Notes and limits:

- `expires_at` is computed from the worker clock right after signing, so it can differ from the token `exp` by a few milliseconds.
- Audience, issuer and subject cannot be set as options: put `aud`, `iss` or `sub` in the claims if you need them.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-issue-approval-token",
  "label": "Issue approval token",
  "operator_slug": "token.issue",
  "operator_version": "2.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "payload": {
      "sub": "{{ $json.user_id }}",
      "role": "approver"
    },
    "ttl_sec": 900,
    "algorithm": "HS256"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/token.issue.md

## Veripass Policy Evaluation (`veripass.evaluate` 1.0.0)

Status: available

Evaluates access policies against Veripass Identity Contract.

Ports: `allow` (default), `deny`, `challenge`, `error`

Config:

- `connection_id` (string, required): Credential for Veripass policy evaluation. Accepts credentials of type `api-key` (Veripass API key).
- `policy_set` (string): Policy Set ID or Name
- `resource` (string): Resource identifier
- `action` (string, required): Action (read, write, etc.)
- `context` (object): Additional context (user_id, IP, etc.)

In expressions (later nodes read its output; use your node's label instead of "Veripass Policy Evaluation"):

- `$("Veripass Policy Evaluation").item.json.decision` (string)
- `$("Veripass Policy Evaluation").item.json.reason` (string)
- `$("Veripass Policy Evaluation").item.json.obligations` (array)

How it works: Asks Veripass for a policy decision on an action over a resource and routes to `allow`, `challenge` or `deny` according to the `decision` in the response.

1. Resolves the config; leaves through `error` when `connection_id` or `action` is empty.
2. Resolves the credential on the server: its configuration gives the Veripass base URL (`url` or `baseUrl`) and optional extra `headers`; its secret gives the authentication.
3. Sends `POST <base URL>/api/identity/contract/evaluate` with the body `{ policy_set, resource, action, context }` (`context` defaults to `{}`).
4. Reads `decision`, `reason` and `obligations` from the response body.
5. Routes `allow` to `allow` and `challenge` to `challenge`. Any other value, including a missing one, goes to `deny` with `decision: "deny"` and `reason` defaulting to `Policy denied`.
6. A network error or a non-2xx answer leaves through `error` with the message and the response body.

Ports at runtime:

- `allow`: Veripass answered `decision: "allow"`. Data: `{"decision":"allow","reason":"Role approver may approve invoices","obligations":[]}`
- `challenge`: Veripass answered `decision: "challenge"` (for example step-up authentication). Data: `{"decision":"challenge","reason":"Step-up authentication required","obligations":["mfa"]}`
- `deny`: Veripass answered `deny`, any other value, or no `decision` at all. Data: `{"decision":"deny","reason":"Policy denied"}`
- `error`: Missing `connection_id` or `action`, the credential cannot be resolved, or the HTTP call failed. Data: `{"error":"Request failed with status code 401","response":{"message":"Unauthorized"}}`

Errors:

- `connection_id is required` → `error`: No Veripass credential is selected.
- `action is required` → `error`: `action` is empty or its expression resolved to nothing.
- `Request failed with status code <status>` → `error`: Veripass rejected the call: 401/403 usually means the credential secret does not carry a usable `token` or `apiKey`; 404 means the base URL is wrong. `response` holds the body Veripass returned.
- `Failed to resolve connection <connection_id>: <detail>` → `error`: The credential id does not exist or is not available to this workflow.

Config behaviour in the code:

- `connection_id`: The credential configuration must include the Veripass base URL as `url` (or `baseUrl`); `headers` there are added to the request. Authentication comes from the secret: an object with `token` sends `Authorization: Bearer <token>`, an object with `apiKey` sends `x-api-key`. A plain string secret adds no authentication header.
- `context`: Sent as-is. Use a pure expression such as `{{ $json.request_context }}` to pass an object; mixed text arrives as a string.

Notes and limits:

- Unknown or missing decisions route to `deny`, so the node fails closed.
- The returned envelopes carry no `ok` field, and no request timeout is set on the call.
- Leaving through `error` does not fail the run: the engine follows the edges wired to `error`, and if there are none the branch simply ends.

Example node:

```json
{
  "node_id": "node-authorize-approval",
  "label": "Authorize invoice approval",
  "operator_slug": "veripass.evaluate",
  "operator_version": "1.0.0",
  "config": {
    "connection_id": "pi-credential-xxxx",
    "policy_set": "finance-approvals",
    "resource": "invoice:{{ $json.invoice_id }}",
    "action": "approve",
    "context": "{{ $json.request_context }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/veripass.evaluate.md
