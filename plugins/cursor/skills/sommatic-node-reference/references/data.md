# data nodes

## Chunk Text (`data.chunk` 1.0.0)

Status: available

Split large text into smaller chunks for parallel processing.

Ports: `success` (default), `error`

Config:

- `chunk_size` (number): Target maximum characters per chunk (~10,000 tokens). Actual chunks may be slightly smaller due to boundary alignment.
- `overlap` (number): Number of characters to repeat between adjacent chunks. Prevents entity loss at boundaries.
- `split_mode` (string) one of `pages`, `paragraphs`, `characters`: Pages: split at page markers from OCR. Paragraphs: split at double newlines. Characters: split at character count.

In expressions (later nodes read its output; use your node's label instead of "Chunk Text"):

- `$("Chunk Text").item.json.chunks` (array): Array of text chunks ready for flow.split.
- `$("Chunk Text").item.json.chunk_count` (number)
- `$("Chunk Text").item.json.total_chars` (number)
- `$("Chunk Text").item.json.avg_chunk_size` (number): returned by the worker, not suggested by the editor.

How it works: Splits a long text into chunks by page markers, paragraphs or characters, with an overlap between neighbours, and returns the chunks with their counts.

1. Resolves the config and merges it over the incoming payload; config keys win over payload keys.
2. Reads the text from `text` (config first, then payload). It must be a non-empty string, otherwise the node fails.
3. Applies the defaults `chunk_size` 40000, `overlap` 500 and `split_mode` `pages` (a value of 0 also falls back to the default).
4. `pages`: splits at markers like `--- PAGE 3 ---` (three or more dashes, any case) and groups whole pages while the chunk stays under `chunk_size`. With one page or none it falls back to `paragraphs`.
5. `paragraphs`: splits at blank lines and groups whole paragraphs the same way. In both modes each new chunk starts with the last `overlap` characters of the previous one.
6. `characters`: cuts every `chunk_size` characters, moving the cut back to the last blank line, `. ` or newline found in the 200 characters before it; the next chunk starts `overlap` characters before the cut.
7. Returns `{ chunks, chunk_count, total_chars, avg_chunk_size }` through `success`.

Ports at runtime:

- `success`: The text was split. `chunks` is an array of strings, trimmed at both ends. Data: `{"chunks":["--- PAGE 1 ---\nContract between the parties...","...last 500 characters of chunk 1\n--- PAGE 9 ---\nAnnex A..."],"chunk_count":2,"total_chars":61234,"avg_chunk_size":30617}`
- `error`: The text is missing or `split_mode` is unknown. Data: `{"error":"Missing input text to chunk."}`

Errors:

- `Missing input text to chunk.` → `error`: Neither the config nor the payload has a non-empty string in `text`. Map the text explicitly, for example `"text": "{{ $json.ocr_text }}"` in the config.
- `Unknown split mode: <split_mode>` → `error`: `split_mode` is not `pages`, `paragraphs` or `characters`.

Config behaviour in the code:

- `text`: Not declared in the schema, but read by the code and resolved like any config key. Use it to point at a field other than `text`; it overrides `text` from the payload.
- `overlap`: In `characters` mode, if `overlap` is equal to or larger than the distance between two cuts, the loop stops after the first chunk and the rest of the text is dropped. Keep it well below `chunk_size`.

Notes and limits:

- In `pages` and `paragraphs` mode a single page or paragraph longer than `chunk_size` is kept whole, so a chunk can exceed `chunk_size`.
- Sizes are counted in characters, not tokens. Feed `chunks` to `flow.split` with `path` `chunks` to process each chunk.
- The incoming payload is replaced by the chunk result; reference earlier data with `$("Node")`.
- The worker does not set `ok` (the example shows `true`); the engine routes only by `port`.

Example node:

```json
{
  "node_id": "node-chunk-contract",
  "label": "Chunk contract",
  "operator_slug": "data.chunk",
  "operator_version": "1.0.0",
  "config": {
    "split_mode": "pages",
    "chunk_size": 40000,
    "overlap": 500
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.chunk.md

## Convert to PDF (`data.convert.to.pdf` 1.0.0)

Status: available

Generic string-to-PDF converter.

Ports: `out` (default), `error`

Config:

- `content` (string, required): The source content (plain text, Markdown, or HTML) to convert into a PDF.
- `input_type` (string) one of `text`, `markdown`, `html`: How to interpret the content string.
- `filename` (string): Logical filename for the produced PDF (used in metadata and echoed in output).
- `page_size` (string) one of `A4`, `Letter`
- `page_margin` (number): Uniform margin in points (72pt = 1in).
- `metadata` (object): Key/value pairs rendered as a small table above the body.
- `document_header` (object): Text painted at the top of every page.
  - `text` (string)
  - `style` (object)
    - `font_size` (number): Font size in points.
    - `bold` (boolean): Whether the text is bold.
    - `color` (string): Text color as hex (e.g. "#666666").
    - `align` (string) one of `left`, `center`, `right`: Horizontal alignment.
- `document_footer` (object): Text painted at the bottom of every page (e.g. legal disclaimer).
  - `text` (string)
  - `style` (object)
    - `font_size` (number): Font size in points.
    - `bold` (boolean): Whether the text is bold.
    - `color` (string): Text color as hex (e.g. "#666666").
    - `align` (string) one of `left`, `center`, `right`: Horizontal alignment.
- `watermark` (object): Rotated background text painted on every page.
  - `text` (string)
  - `opacity` (number): Opacity 0..1 (default 0.06).
  - `rotation` (number): Rotation in degrees (default 45).
  - `color` (string): Hex color (default "#000000").
  - `font_size` (number): Watermark font size (default 60pt).
- `page_numbers` (boolean): If true, prints "Página N de M" on the bottom-right of every page.

In expressions (later nodes read its output; use your node's label instead of "Convert to PDF"):

- `$("Convert to PDF").item.json.pdf_base64` (string): PDF binary base64-encoded (fits Link Loom envelope constraints).
- `$("Convert to PDF").item.json.filename` (string)
- `$("Convert to PDF").item.json.size_bytes` (number): Raw PDF size in bytes (pre-base64).
- `$("Convert to PDF").item.json.input_type` (string): Echo of the input_type used.
- `$("Convert to PDF").item.json.format` (string): Always 'pdf'.

How it works: Renders plain text, Markdown or HTML into a PDF with PDFKit and returns it base64-encoded, with an optional title, data blocks, page header, footer, watermark and page numbers.

1. Resolves the config. `content` comes from the config, or from `content` in the incoming payload; an empty value fails the node.
2. Reads the layout: `input_type` (default `text`, case-insensitive), `filename` (default `document.pdf`), `page_size` (default `A4`) and `page_margin` (default 50 points). A header adds 30 points to the top margin; a footer or page numbers add 30 points to the bottom margin.
3. Draws the optional blocks before the body, in this order: `title` (with `subtitle`), `traceability` and `metadata`. When any of them is present, a fixed bold label precedes the body.
4. Draws the body: `text` as is; `markdown` through the marked lexer (headings, paragraphs, bold, italic, inline code, links, lists, code blocks, blockquotes, rules); `html` through htmlparser2 (`h1`–`h6`, `p`, `pre`, `blockquote`, `li`, `hr`, `br`, `b`/`strong`, `i`/`em`, `code`, `a`).
5. Paints on every page the watermark, `document_header`, `document_footer` and, with `page_numbers`, a bottom-right page counter.
6. Returns `{ pdf_base64, filename, size_bytes, input_type, format: "pdf" }` through `out`.

Ports at runtime:

- `out`: The PDF was generated. `size_bytes` is the raw PDF size before base64. Data: `{"pdf_base64":"JVBERi0xLjMKJf////8KNyAwIG9iago8PAovVHlwZSAvUGFnZQo...","filename":"case-summary.pdf","size_bytes":18432,"input_type":"markdown","format":"pdf"}`
- `error`: `content` is empty or PDFKit failed. Data: `{"error":"content is required"}`

Errors:

- `content is required` → `error`: No `content` in the config or in the payload. Map it, for example `{{ $json.summary_markdown }}`.
- `Cannot read properties of undefined (reading '0')` → `error`: `page_size` is not a size PDFKit knows. Use `A4` or `Letter`.

Config behaviour in the code:

- `page_margin`: The code default is 50 points, not the 40 shown in the schema. Non-numeric values fall back to 50.
- `title`: Not declared. Centered bold title (14 pt) with an optional `subtitle` (also undeclared) and a rule below.
- `traceability`: Not declared. Object of key/value pairs drawn as a small monospaced block; null or empty values are skipped. `metadata` works the same way with a regular font.
- `watermark`: Code defaults: `opacity` 0.06, `rotation` -30 degrees, `font_size` 40, `color` `#000000` (the schema text says 45 degrees and 60 pt).
- `document_header`: `text` plus `style` (`align`, `color`, `font_size` default 8, `bold`). Long text is cut with an ellipsis: one line in the header, two lines in `document_footer`.

Notes and limits:

- Uses the PDF standard fonts Helvetica and Courier: characters outside their Latin set (for example Chinese, Japanese or emoji) are not rendered correctly.
- Fixed labels are in Spanish: "Trazabilidad", "Encabezados del correo", "Contenido del correo" and "Página N de M".
- Images are ignored, Markdown tables are not drawn and HTML tables are flattened into plain paragraphs.
- The whole PDF is held in memory and travels base64-encoded in the payload (about 4/3 of its size). The incoming payload is replaced by the result.
- The worker does not set `ok` (the example shows `true`); the engine routes only by `port`.

Example node:

```json
{
  "node_id": "node-render-summary",
  "label": "Render summary PDF",
  "operator_slug": "data.convert.to.pdf",
  "operator_version": "1.0.0",
  "config": {
    "content": "{{ $json.summary_markdown }}",
    "input_type": "markdown",
    "filename": "case-summary.pdf",
    "page_size": "A4",
    "page_numbers": true,
    "document_footer": {
      "text": "Confidential. Generated by an automated workflow."
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.convert.to.pdf.md

## Date & Time (`data.datetime` 1.0.0)

Status: available

Manipulates date and time values, offering formatting, calculations, and current time generation.

Ports: `out` (default), `error`

Config:

- `operation` (string, required) one of `now`, `format`, `add`, `diff`: The date operation to perform.
- `value` (string, expression): The source date (ISO string). Required for Format, Add, and Diff.
- `format` (string): The output format pattern (e.g., `yyyy-MM-dd HH:mm`). standard Luxon tokens.
- `amount` (integer): Number of units to add (can be negative).
- `unit` (string) one of `minutes`, `hours`, `days`, `weeks`, `months`, `years`
- `to_value` (string, expression): The second date for "Diff" operations.
- `timezone` (string): Target timezone for the operation.

In expressions (later nodes read its output; use your node's label instead of "Date & Time"):

- `$("Date & Time").item.json.result` (string | number): The resulting date string or calculated difference.
- `$("Date & Time").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Date & Time").item.json.created_at` (string): returned by the worker, not suggested by the editor.

How it works: Gets the current time, formats a date, adds time to a date or computes the difference between two dates with Luxon, and adds the value as `result` to the incoming payload.

1. Resolves the config with these defaults: `operation` `now`, `format` `ISO`, `amount` 0, `unit` `hours`, `timezone` `UTC`.
2. `now`: the current time in `timezone`, as ISO 8601.
3. `format`: parses `value` as ISO 8601, converts it to `timezone` and returns ISO 8601, or the Luxon pattern in `format` (for example `yyyy-MM-dd HH:mm`).
4. `add`: parses `value`, converts it to `timezone`, adds `amount` (converted to a number, negative allowed) in `unit` and returns ISO 8601. `format` is not applied.
5. `diff`: returns `value` minus `to_value` (default now) in `unit` as a number that can have decimals; positive when `value` is later. `timezone` is not used.
6. Returns the incoming payload plus `result` through `out`, and repeats the value in `meta.result`.

Ports at runtime:

- `out`: The operation succeeded. `result` is a string, or a number for `diff`. Data: `{"order_id":"ord_123","created_at":"2026-11-26T15:00:00.000Z","result":"2026-11-29T10:00:00.000-05:00"}`
- `error`: A date is invalid or the operation is unknown. Data: `{"ok":false,"errors":["Datetime Error: Invalid date: 26/11/2026 - unparsable"],"port":"error"}`

Errors:

- `Datetime Error: Invalid date: <value> - <reason>` → `error`: `format` received a `value` that is not ISO 8601 (reason `unparsable`) or an unknown `timezone` (reason `unsupported zone`).
- `Datetime Error: Invalid date: <value>` → `error`: `add` received an invalid `value` or `timezone`.
- `Datetime Error: Invalid dates for diff` → `error`: `value` or `to_value` is not ISO 8601.
- `Datetime Error: Unknown operation: <operation>` → `error`: `operation` is not `now`, `format`, `add` or `diff`.

Config behaviour in the code:

- `value`: Only ISO 8601 strings are parsed (`2026-11-26`, `2026-11-26T15:00:00Z`). Other formats such as `26/11/2026` or epoch numbers fail.
- `timezone`: With an unknown zone, `now` returns `result: null` through `out` instead of failing.
- `unit`: Passed to Luxon as is, so other Luxon units such as `seconds` also work.

Notes and limits:

- An existing `result` key in the payload is overwritten.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-due-date",
  "label": "Compute due date",
  "operator_slug": "data.datetime",
  "operator_version": "1.0.0",
  "config": {
    "operation": "add",
    "value": "{{ $json.created_at }}",
    "amount": 3,
    "unit": "days",
    "timezone": "America/Bogota"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.datetime.md

## Data Lookup (`data.lookup` 1.0.0)

Status: available

Retrieves a value from a provided dictionary or map based on a specific key.

Ports: `found` (default), `miss`, `error`

Config:

- `source` (object, required): Key-Value pairs to search within (e.g., {"US": "United States"}).
- `key_template` (string, required, expression): Key or dotted path looked up in the dictionary (lodash get). Use {{ }} to derive it from the payload, e.g. {{ $json.country_code }}. JSONata is not supported.

In expressions (later nodes read its output; use your node's label instead of "Data Lookup"):

- `$("Data Lookup").item.json.value` (any): The retrieved value from the dictionary. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Data Lookup").item.json.found` (boolean) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Data Lookup").item.json.country_code` (string): returned by the worker, not suggested by the editor.
- `$("Data Lookup").item.json.lookup_result` (string): returned by the worker, not suggested by the editor.

How it works: Looks up a key or dotted path in a dictionary with lodash `get` and routes to `found` with the value added as `lookup_result`, or to `miss` with the payload unchanged.

1. Resolves the config: `{{ }}` in `source` and `key_template` are evaluated by the Expression Engine.
2. Fails when `key_template` is missing or resolves to an empty value.
3. Converts the key to a string and reads it with `_.get(source, key)`: dotted paths and indexes such as `regions.north[0]` work. JSONata is not used.
4. Any value other than `undefined` (including `null`) counts as found: returns the payload plus `lookup_result` through `found`.
5. Otherwise returns the payload unchanged through `miss`. Both set `meta` `{ found, key }`.

Ports at runtime:

- `found`: The key exists in `source`. Data: `{"country_code":"US","lookup_result":"United States"}`
- `miss`: The key does not exist in `source`. Data: `{"country_code":"BR"}`
- `error`: `key_template` is empty. Data: `{"ok":false,"errors":["Key template is required"],"port":"error"}`

Errors:

- `Key template is required` → `error`: `key_template` is missing, or its `{{ }}` resolved to `undefined`, `null`, `""`, `0` or `false`.

Config behaviour in the code:

- `key_template`: Text without `{{ }}` is taken as a literal key. To read the key from the payload write `{{ $json.country_code }}`.
- `source`: Defaults to `{}` when missing, so every lookup misses. It can be a `{{ }}` that returns an object from an earlier node.

Notes and limits:

- The output key is `lookup_result`; the `value` and `found` fields of the output contract are not produced (`found` exists only in `meta`).
- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-country-name",
  "label": "Country name",
  "operator_slug": "data.lookup",
  "operator_version": "1.0.0",
  "config": {
    "source": {
      "US": "United States",
      "CO": "Colombia",
      "MX": "Mexico"
    },
    "key_template": "{{ $json.country_code }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.lookup.md

## Math Operations (`data.math` 1.0.0)

Status: available

Performs mathematical calculations or aggregations on data.

Ports: `out` (default), `error`

Config:

- `op` (string) one of `sum`, `avg`, `min`, `max`, `expr`
- `expression` (string, expression): Expression Engine calculation wrapped in {{ }} (required if op is "expr"), e.g. {{ $json.price * 1.2 }}. JSONata is not supported.

In expressions (later nodes read its output; use your node's label instead of "Math Operations"):

- `$("Math Operations").item.json.result` (number): Calculation result.

How it works: Aggregates the `values` array of the incoming payload (sum, average, minimum, maximum) or returns a value computed by an Expression Engine `{{ }}`, as `{ result }`.

1. Resolves the config; `op` defaults to `sum`. `{{ }}` in `expression` are evaluated by the Expression Engine (JavaScript, 100 ms limit).
2. `expr`: `result` is the resolved `expression` as is, of any type. JSONata is not used.
3. `sum`, `avg`, `min`, `max`: read `values` from the incoming payload (not configurable). A string fails; each entry is converted with `Number()` and `NaN` entries are dropped; an empty list gives 0.
4. Returns `{ result }` through `out`; the incoming payload is not passed through.

Ports at runtime:

- `out`: The calculation finished. Data: `{"result":42.5}`
- `error`: Unknown `op`, or `values` cannot be read as a list. Data: `{"ok":false,"errors":["Math Error: Values must be an array for aggregation"],"port":"error"}`

Errors:

- `Math Error: Unknown op: <op>` → `error`: `op` is not `sum`, `avg`, `min`, `max` or `expr`.
- `Math Error: Values must be an array for aggregation` → `error`: `values` in the payload is a string.
- `Math Error: (values || []).map is not a function` → `error`: `values` is a number, an object or `true`.

Config behaviour in the code:

- `expression`: Used only with `op` `expr`. Without `{{ }}` the literal text is returned. If a whole-value `{{ }}` throws, the resolver keeps the original text, so `result` is the `{{ ... }}` string and the node still leaves through `out`.

Notes and limits:

- `null`, empty strings and booleans in `values` convert to 0 or 1 and are counted.
- To aggregate another field, shape it first (for example a `data.transform` that returns `{ "values": items.price }`) or use `expr` with `{{ _.sum($json.items.map(item => item.price)) }}`.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-cart-total",
  "label": "Cart total",
  "operator_slug": "data.math",
  "operator_version": "1.0.0",
  "config": {
    "op": "expr",
    "expression": "{{ Math.round(_.sum($json.items.map(item => item.price * item.qty)) * 100) / 100 }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.math.md

## Parse Data (`data.parse` 1.0.0)

Status: partial. Only `json` and `csv` are implemented; `xml` and `yaml` leave through `error` ("not supported yet"). CSV parsing does not handle quoted fields.

Parses a raw string into a structured data object.

Ports: `out` (default), `error`

Config:

- `input_data` (string): The string to parse. Use expressions to pick a specific field (e.g., {{ $json.raw_text }}). If empty, the entire payload is evaluated.
- `format` (string) one of `json`, `csv`, `xml`, `yaml`
- `csv_options` (object)
  - `has_header` (boolean)
  - `delimiter` (string)

In expressions (later nodes read its output; use your node's label instead of "Parse Data"):

- `$("Parse Data").item.json.parsed` (any): The structured result (Object/Array). **Suggested by the editor, NOT returned by the worker: reads undefined.**

How it works: Parses a JSON or CSV string into structured data, which replaces the payload.

1. Resolves the config. The input is `input_data` when it is set and not empty; otherwise the whole incoming payload.
2. If the input is not a string: with `format` `json` an object is returned unchanged through `out`; anything else fails.
3. `json`: `JSON.parse`; the result (object, array or primitive) becomes the payload.
4. `csv`: splits lines on `\n` or `\r\n` and drops blank lines. With `csv_options.has_header` (default true) returns an array of objects keyed by the trimmed header names; without it, an array of arrays. Values stay strings.
5. `xml` and `yaml` are declared but not implemented: they fail.

Ports at runtime:

- `out`: Parsing succeeded. The parsed value is the whole `data` (here, CSV with header). Data: `[{"sku":"A-1","qty":"3"},{"sku":"B-2","qty":"5"}]`
- `error`: The input is not a string, the text is malformed or the format is not implemented. Data: `{"ok":false,"errors":["Parse Error (json): Unexpected end of JSON input"],"port":"error"}`

Errors:

- `Input data is not a string` → `error`: `input_data` resolved to a non-string (or the payload is an object) and `format` is not `json`. Point `input_data` at the text field, for example `{{ $json.raw_csv }}`.
- `Parse Error (json): <JSON.parse message>` → `error`: The text is not valid JSON.
- `Parse Error (xml): Format xml not supported yet.` → `error`: `xml` (and likewise `yaml`) has no parser.

Config behaviour in the code:

- `csv_options`: `delimiter` (default `,`) and `has_header` (default true). Quotes are not handled: a delimiter inside quotes splits the field and the quotes are kept. Missing trailing values are left out of the row object.

Notes and limits:

- The output contract mentions `parsed`, but the parsed value replaces the payload directly.
- If the parsed value is falsy (`0`, `false`, `null`, `""`), the engine stores the whole envelope `{ ok, data, port }` as the output instead.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-parse-csv",
  "label": "Parse inventory CSV",
  "operator_slug": "data.parse",
  "operator_version": "1.0.0",
  "config": {
    "input_data": "{{ $json.raw_csv }}",
    "format": "csv",
    "csv_options": {
      "has_header": true,
      "delimiter": ","
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.parse.md

## Stringify Data (`data.stringify` 1.0.0)

Status: available

Serializes a structured data object into a string format.

Ports: `out` (default), `error`

Config:

- `format` (string) one of `json`, `csv`, `xml`, `yaml`
- `pretty` (boolean): If true, adds indentation/newlines (JSON/XML only).

In expressions (later nodes read its output; use your node's label instead of "Stringify Data"):

- `$("Stringify Data").item.json.string` (string): The serialized string.

How it works: Serializes the whole incoming payload to JSON, CSV, XML or YAML and returns it as `{ string }`.

1. Resolves the config; `format` defaults to `json` and `pretty` to false. There is no key to pick a field: the input is always the whole payload.
2. `json`: `JSON.stringify`, indented with 2 spaces when `pretty` is true.
3. `csv`: the payload must be an array of objects, or an object whose values are all objects. The header row is the keys of the first row; every value is JSON-encoded (strings in double quotes, `null` as `""`, missing as empty); rows are joined with `\n`.
4. `xml`: fast-xml-parser `XMLBuilder`, wrapped in `<root>`; `pretty` indents the output.
5. `yaml`: js-yaml in block style, indented with 4 spaces when `pretty` is true, otherwise 2.
6. Returns `{ string }` through `out`. An unknown `format` returns `String(payload)`.

Ports at runtime:

- `out`: Serialization finished. Data: `{"string":"{\"order_id\":\"ord_123\",\"total\":42.5}"}`
- `error`: The serializer threw. Data: `{"ok":false,"errors":["Stringify Error: <message>"],"port":"error"}`

Errors:

- `Stringify Error: <message>` → `error`: The XML or YAML library could not serialize the payload.

Config behaviour in the code:

- `pretty`: Also affects `yaml` (indent 4), not only JSON and XML as the schema says.
- `format`: `csv` with a payload that is not tabular (for example `{}` or an object with scalar values) returns `"[object Object]"` through `out`, not an error.

Notes and limits:

- CSV columns come from the first row only: keys that appear only in later rows are dropped.
- The input contract mentions `data`, but the whole payload is serialized. Shape it first with `data.transform` if you need one field.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-to-json",
  "label": "Serialize order",
  "operator_slug": "data.stringify",
  "operator_version": "1.0.0",
  "config": {
    "format": "json",
    "pretty": false
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.stringify.md

## Render Template (`data.template` 1.0.0)

Status: available

Generates dynamic text using the Handlebars templating engine.

Ports: `out` (default), `error`

Config:

- `template` (string, required): The text template using Handlebars syntax.

In expressions (later nodes read its output; use your node's label instead of "Render Template"):

- `$("Render Template").item.json.result` (string): The rendered string. **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Render Template").item.json.customer` (object): returned by the worker, not suggested by the editor.
- `$("Render Template").item.json.customer.name` (string): returned by the worker, not suggested by the editor.
- `$("Render Template").item.json.order_id` (string): returned by the worker, not suggested by the editor.
- `$("Render Template").item.json.text` (string): returned by the worker, not suggested by the editor.

How it works: Renders a Handlebars template against the incoming payload and adds the rendered text as `text`.

1. Reads `template` raw from the config: it is not passed through the Expression Engine, so every `{{ }}` in it belongs to Handlebars. Other config keys are resolved as usual.
2. Compiles it with Handlebars 4 and renders it with the payload as context: `{{customer.name}}`, `{{#each items}}...{{/each}}`, `{{#if paid}}...{{/if}}`.
3. Returns the payload plus `text` through `out`.

Ports at runtime:

- `out`: The template rendered. Data: `{"customer":{"name":"Ana"},"order_id":"ord_123","text":"Hello Ana, your order ord_123 is ready."}`
- `error`: The template has a syntax error. Data: `{"ok":false,"errors":["Template Error: Parse error on line 1: ..."],"port":"error"}`

Errors:

- `Template Error: Parse error on line <n>: <details>` → `error`: Invalid Handlebars syntax, such as an unclosed `{{#if}}` block.

Config behaviour in the code:

- `template`: Only payload fields are visible. Expression Engine variables (`$json`, `$("Node")`, `$now`, `$execution`) do not exist here: write `{{order_id}}`, not `{{ $json.order_id }}`. An empty template renders `""`.

Notes and limits:

- `{{ }}` escapes HTML characters (`&`, `<`, `>`, quotes); use `{{{ }}}` for raw output.
- Only the built-in Handlebars helpers are available (`if`, `unless`, `each`, `with`, `lookup`, `log`); no custom helpers are registered. Missing fields render as empty text.
- The output key is `text` (the output contract says `result`); an existing `text` key is overwritten.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-ready-message",
  "label": "Ready message",
  "operator_slug": "data.template",
  "operator_version": "1.0.0",
  "config": {
    "template": "Hello {{customer.name}}, your order {{order_id}} is ready."
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.template.md

## Transform Data (`data.transform` 1.0.0)

Status: available

Transforms the input payload using powerful JSONata expressions.

Ports: `out` (default), `error`

Config:

- `expr` (string, required, expression): The JSONata expression to evaluate. The result becomes the output payload.

In expressions (later nodes read its output; use your node's label instead of "Transform Data"):

- `$("Transform Data").item.json.result` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Transform Data").item.json.id` (string): returned by the worker, not suggested by the editor.
- `$("Transform Data").item.json.total` (number): returned by the worker, not suggested by the editor.
- `$("Transform Data").item.json.lines` (number): returned by the worker, not suggested by the editor.

How it works: Evaluates a JSONata expression against the incoming payload; the result replaces the payload.

1. Resolves the config: `{{ }}` blocks inside `expr` are evaluated first by the Expression Engine; plain JSONata text is left untouched.
2. Fails when `expr` is empty.
3. If `expr` resolved to an object or array (a whole-value `{{ }}` returning data), that value is the result and JSONata is skipped.
4. Otherwise compiles the string as JSONata 2 and evaluates it with the payload as root: `order.total`, `$sum(items.price)`, `{ "id": order_id, "lines": $count(items) }`.
5. Returns the result as the new payload through `out`.

Ports at runtime:

- `out`: The expression was evaluated. Data: `{"id":"ord_123","total":42.5,"lines":2}`
- `error`: `expr` is empty or JSONata failed. Data: `{"ok":false,"errors":["Transform Error: Unexpected end of expression"],"port":"error"}`

Errors:

- `Transformation expression is required` → `error`: `expr` is missing, or its `{{ }}` resolved to an empty value.
- `Transform Error: <JSONata message>` → `error`: JSONata syntax or runtime error, for example `Unexpected end of expression`.
- `Transform Error: path.charAt is not a function` → `error`: A whole-value `{{ }}` returned a number or boolean, which is neither JSONata text nor data.

Config behaviour in the code:

- `expr`: Expression Engine variables are not bound inside JSONata: `$json.total` evaluates to undefined. Use payload paths and JSONata built-ins (`$now()`, `$sum`, `$map`), or embed engine values with `{{ }}` in mixed text, which inserts their string form: `{ "run": "{{ $execution.id }}", "total": $sum(items.price) }`. A failing `{{ }}` in mixed text becomes `[ERROR: <message>]` inside the expression.

Notes and limits:

- If the result is undefined (a path that matches nothing) or falsy, the engine stores the whole envelope `{ ok, port }` as the output instead of the result.
- The previous payload is replaced; reference earlier data with `{{ $("Node").item.json.field }}` in mixed text.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-shape-order",
  "label": "Shape order",
  "operator_slug": "data.transform",
  "operator_version": "1.0.0",
  "config": {
    "expr": "{ \"id\": order_id, \"total\": $sum(items.price), \"lines\": $count(items) }"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.transform.md

## Generate UUID (`data.uuid` 1.0.0)

Status: available

Generates a cryptographically strong unique identifier (UUID/NanoID).

Ports: `out` (default), `error`

Config:

- `version` (string) one of `v4`, `v5`, `nanoid`: Type of ID to generate.
- `namespace_id` (string): Namespace UUID for deterministic v5 generation.
- `name` (string): Input name used for deterministic v5 generation.

In expressions (later nodes read its output; use your node's label instead of "Generate UUID"):

- `$("Generate UUID").item.json.uuid` (string): The generated unique identifier.
- `$("Generate UUID").item.json.result` (string): returned by the worker, not suggested by the editor.

How it works: Generates a random v4 UUID, a deterministic v5 UUID or a 20-character random hex id, returned as `{ uuid, result }`.

1. Resolves the config; `version` defaults to `v4`.
2. `v4`: random UUID.
3. `v5`: requires `namespace_id` (a UUID) and `name`; the same pair always gives the same UUID.
4. `nanoid`: 10 random bytes as hex (20 characters); it is not a real nanoid.
5. Returns `{ uuid, result }` (same value twice) through `out`; the incoming payload is not passed through.

Ports at runtime:

- `out`: The id was generated. Data: `{"uuid":"3b1f8e2a-6c4d-4f7e-9a2b-8d5c1e0f7a34","result":"3b1f8e2a-6c4d-4f7e-9a2b-8d5c1e0f7a34"}`
- `error`: v5 inputs are missing or invalid, or `version` is unknown. Data: `{"ok":false,"errors":["UUID Error: v5 requires namespace_id and name"],"port":"error"}`

Errors:

- `UUID Error: v5 requires namespace_id and name` → `error`: `version` is `v5` and one of the two keys is empty.
- `UUID Error: Invalid UUID` → `error`: `namespace_id` is not a valid UUID.
- `UUID Error: Unknown UUID version: <version>` → `error`: `version` is not `v4`, `v5` or `nanoid`.

Notes and limits:

- The payload is replaced by `{ uuid, result }`: reference earlier data with `$("Node")`, or generate the id inline with `{{ $uuid }}` in another node.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-order-key",
  "label": "Order key",
  "operator_slug": "data.uuid",
  "operator_version": "1.0.0",
  "config": {
    "version": "v5",
    "namespace_id": "6ba7b811-9dad-11d1-80b4-00c04fd430c8",
    "name": "{{ $json.order_id }}"
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.uuid.md

## Validate Data (`data.validate` 1.0.0)

Status: available

Validates the input payload against a JSON Schema (Draft-07).

Ports: `valid` (default), `invalid`, `error`

Config:

- `schema` (object, required): The schema object to validate against.

In expressions (later nodes read its output; use your node's label instead of "Validate Data"):

- `$("Validate Data").item.json.payload` (object) **Suggested by the editor, NOT returned by the worker: reads undefined.**
- `$("Validate Data").item.json.id` (string): returned by the worker, not suggested by the editor.
- `$("Validate Data").item.json.amount` (number): returned by the worker, not suggested by the editor.

How it works: Validates the incoming payload against a JSON Schema with Ajv 8 and routes the unchanged payload to `valid` or `invalid`.

1. Resolves the config. `schema` can be an object or a JSON string (as the code editor saves it); a string is parsed.
2. Fails when the schema is missing or not an object.
3. Compiles the schema on every run with Ajv (`allErrors: true`, strict mode on, draft-07 by default).
4. Valid: the payload leaves through `valid`.
5. Invalid: the payload leaves through `invalid` and every Ajv error is listed in `meta.validation_errors`.

Ports at runtime:

- `valid`: The payload matches the schema. Data: `{"id":"pay_88","amount":120.5}`
- `invalid`: The payload violates the schema. `data` is the unchanged payload. Data: `{"id":"pay_88","amount":"120.5"}`
- `error`: The schema is missing, is not valid JSON or does not compile. Data: `{"ok":false,"errors":["Validation Error: strict mode: unknown keyword: \"required_fields\""],"port":"error"}`

Errors:

- `Schema is not valid JSON: <message>` → `error`: `schema` is a string that is not valid JSON.
- `Schema definition is required and must be an object` → `error`: `schema` is missing or resolved to a non-object.
- `Validation Error: strict mode: unknown keyword: "<keyword>"` → `error`: The schema uses a keyword Ajv does not know. Strict mode rejects it at compile time.
- `Validation Error: unknown format "<format>" ignored in schema at path "<path>"` → `error`: `format` (`email`, `date-time`, `uri`...) needs ajv-formats, which is not loaded, so any `format` fails compilation. Use `pattern` instead.

Config behaviour in the code:

- `schema`: String values inside the schema containing `{{ }}` are resolved by the Expression Engine before compiling.

Notes and limits:

- `meta` is recorded in the run steps only: downstream nodes receive `data` as their payload and cannot read `meta` through `$json` or `$("Node")`.
- `invalid` is not an error: the envelope has `ok: true`. Connect `invalid` to the branch that handles rejected data.
- When the envelope has no `data` (or `data` is falsy), the engine stores the whole envelope as the node output: on `error` the next node receives `{ ok: false, errors: [...], port: "error" }` as its payload.

Example node:

```json
{
  "node_id": "node-validate-payment",
  "label": "Validate payment",
  "operator_slug": "data.validate",
  "operator_version": "1.0.0",
  "config": {
    "schema": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ],
      "properties": {
        "id": {
          "type": "string"
        },
        "amount": {
          "type": "number",
          "minimum": 0
        }
      }
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/data.validate.md
