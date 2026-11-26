# code nodes

## Code in JavaScript (`code.js` 1.0.0)

Status: available

Execute custom JavaScript code within the workflow.

Ports: `out` (default), `error`

Config:

- `code` (string, required): JavaScript code to execute. Use $json to access input data. Must return a value.

In expressions (later nodes read its output; use your node's label instead of "Code in JavaScript"):

- `$("Code in JavaScript").item.json.result` (object): The value returned by the code.
- `$("Code in JavaScript").item.json.logs` (array): Console.log outputs captured during execution.
- `$("Code in JavaScript").item.json.result.total` (number): returned by the worker, not suggested by the editor.
- `$("Code in JavaScript").item.json.result.count` (number): returned by the worker, not suggested by the editor.

How it works: Runs your JavaScript as the body of an async function, with the node input as `$json`, and returns `{ result, logs }`: the value you `return` and the captured console lines.

1. Resolves the config. `{{ }}` inside `code` is evaluated as an expression before the code runs, like any other config value.
2. Fails through `error` with `No code provided` when `code` is empty.
3. Picks the mode from `execution.mode` (default `sandbox`) and the limit from `execution.timeout_ms` (default 5000 ms).
4. Exposes the input payload (the previous node's output) as `$json`, and as `$input.item`, `$input.first()`, `$input.last()` and `$input.all()` (a one-element array). Unlike in expressions, `$input.item` is the payload itself, not `{ json }`.
5. Runs the code wrapped as `(async () => { <code> })()`, so `await` works and you must `return` the output.
6. Returns `{ result, logs }` through `out`: `result` is the returned value (`null` when nothing is returned) and `logs` the captured `console.log`/`warn`/`error` lines.

Ports at runtime:

- `out`: The code finished without throwing. Downstream nodes read your value as `$json.result`. Data: `{"result":{"total":742.5,"count":3},"logs":["processing 3 items"]}`
- `error`: The code threw, had a syntax error or timed out. Data is `{ error, stack, logs }`, or `{ error: "TIMEOUT", logs }` on a sandbox timeout. With empty `code` the envelope has no `data`, so the next node receives `{ ok: false, errors: ["No code provided"], port: "error" }`. Data: `{"error":"Cannot read properties of undefined (reading 'map')","stack":"TypeError: Cannot read properties of undefined (reading 'map')\n    at code.js:1:31","logs":[]}`

Errors:

- `No code provided` → `error`: `code` is empty or not a string.
- `Script timed out after <timeout_ms>ms` → `error`: Sandbox mode: the script ran longer than `execution.timeout_ms`; `data.error` is `TIMEOUT`. Raise the limit or reduce the work. In process mode a timeout stops the child process and the message is its stderr, or `No output`.
- `<name> is not defined` → `error`: Sandbox mode exposes only the listed globals: `require`, `process`, `Buffer`, `setTimeout` and `fetch` are not available there. Use `execution.mode: "process"` when you need Node.js APIs.

Config behaviour in the code:

- `execution.mode`: `sandbox` (default): an isolated V8 context with `$json`, `$input`, `console`, `_` (lodash), `JSON`, `Math`, `Date`, `String`, `Number`, `Boolean`, `Array`, `Object`, `RegExp`, `Map`, `Set`, `Promise`, `parseInt`, `parseFloat`, `isNaN`, `isFinite` and the URI encode/decode functions. `process`: a separate Node.js process where built-in modules can be required and `_` is lodash; packages of the orchestrator are not resolvable by bare name.
- `execution.timeout_ms`: Default 5000 ms in the code. The schema shows 300000 because the generic execution settings override the field's default; the code does not apply that value.
- `code`: Avoid writing `{{` in your code (for example in template strings or object literals written as `{{`): it is resolved as an expression before execution.

Notes and limits:

- `console.log` arguments are converted with `String()`: objects appear as `[object Object]`. Log `JSON.stringify(value)` instead.
- Process mode: the child process receives only locale, path and proxy environment variables, its input travels through a temporary file that is removed after the run, and the returned value must be JSON-serializable.
- Each run starts from a clean context: nothing persists between runs or between nodes.

Example node:

```json
{
  "node_id": "node-sum-items",
  "label": "Sum items",
  "operator_slug": "code.js",
  "operator_version": "1.0.0",
  "config": {
    "code": "const items = $json.items || [];\nconsole.log(`processing ${items.length} items`);\nreturn { total: _.sumBy(items, 'amount'), count: items.length };",
    "execution": {
      "mode": "sandbox",
      "timeout_ms": 5000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/code.js.md

## Code in Python (`code.python` 1.0.0)

Status: available

Execute custom Python code within the workflow.

Ports: `out` (default), `error`

Config:

- `code` (string, required): Python code to execute. Define a main(input) function that returns a dict.
- `packages` (array): Python packages to install before execution (e.g., "pandas", "pytesseract", "pdf2image"). A temporary virtual environment is created per execution and cleaned up afterward.

In expressions (later nodes read its output; use your node's label instead of "Code in Python"):

- `$("Code in Python").item.json.result` (object): The dictionary returned by main().
- `$("Code in Python").item.json.logs` (string): Stderr output captured during execution (print statements, warnings).
- `$("Code in Python").item.json.result.count` (number): returned by the worker, not suggested by the editor.
- `$("Code in Python").item.json.result.urls` (array): returned by the worker, not suggested by the editor.

How it works: Runs your Python 3 code in a separate process, calls `main(input)` with the node input and returns `{ result, logs }`; optional pip packages are installed in a temporary virtual environment for the run.

1. Resolves the config and fails through `error` with `No code provided` when `code` is empty. Reads `execution.timeout_ms` (default 30000 ms) and `packages` (default `[]`).
2. With `packages`, creates a virtual environment (up to 15 s) and runs `pip install --no-cache-dir` for the valid package specs (up to the timeout, at most 120 s).
3. Writes your code into a wrapper that parses the input JSON, redirects `print` to stderr and then calls `main(input)`, where `input` is the previous node's output as a Python value (usually a dict).
4. Runs it with `python3` (or the venv interpreter) and stops it after `execution.timeout_ms`.
5. Serializes the return value of `main` with `json.dumps(..., default=str)` and returns `{ result, logs }` through `out`, where `logs` is the whole stderr text (your `print` output and warnings).
6. Removes the script and the virtual environment after every run.

Ports at runtime:

- `out`: `main` returned without raising. Downstream nodes read the value as `$json.result`. If the script printed to stdout directly and exited with code 0, `result` is that raw stdout text. Data: `{"result":{"count":2,"urls":["https://example.com/a","https://example.com/b"]},"logs":"loaded 2 items\n"}`
- `error`: `main` raised (data is `{ error, type, logs }` with the exception class name), `main` is missing, the script failed to start or exited non-zero (data is `{ error, exit_code, logs }`), Python is missing (`{ error: "PYTHON_NOT_FOUND" }`), or it timed out (`{ error: "TIMEOUT", logs }`). Data: `{"error":"'items'","type":"KeyError","logs":""}`

Errors:

- `No main(input) function defined. Define a main(input) function that returns a dict.` → `error`: The code defines no callable `main`. Top-level code runs, but only `main(input)` produces the result. `data.type` is `RuntimeError`.
- `Python script timed out after <timeout_ms>ms` → `error`: The script ran longer than `execution.timeout_ms`. Raise it for heavy work such as OCR or model inference.
- `Failed to install packages [<packages>]: <detail>` → `error`: pip could not install a package (unknown name, no network, build failure). This error is thrown, so the engine fails the node and the run unless a `flow.try` scope catches it. `Failed to create virtual environment: <detail>` behaves the same.
- `Python 3 is not available. Ensure python3 is installed in the runtime environment.` → `error`: `python3` is not installed on the host that runs the worker.
- `Failed to parse input payload: <detail>` → `error`: The input could not be decoded as JSON; `data.type` is `InputPayloadError`. The code never runs on an empty payload in that case.

Config behaviour in the code:

- `packages`: pip specs such as `pandas` or `requests==2.32.3`. Entries with characters outside letters, digits and `-_.[]<>=!,` are skipped silently. Packages are installed on every run, which adds their download and install time to the run.
- `execution.timeout_ms`: Default 30000 ms in the code. The schema shows 300000 because the generic execution settings override the field's default; the code does not apply that value. It bounds the script run; package installation has its own limit.

Notes and limits:

- Return JSON-friendly values. Anything `json.dumps` cannot encode (dates, decimals, numpy types) is converted with `str()`.
- `print` goes to `logs`; do not write to stdout directly, it is reserved for the result.
- The process receives only locale, path and proxy environment variables. Without `packages` only the standard library and packages already installed for the host's `python3` are importable.

Example node:

```json
{
  "node_id": "node-extract-urls",
  "label": "Extract URLs",
  "operator_slug": "code.python",
  "operator_version": "1.0.0",
  "config": {
    "code": "def main(input):\n    items = input.get(\"items\", [])\n    print(f\"loaded {len(items)} items\")\n    return {\"count\": len(items), \"urls\": [item[\"url\"] for item in items]}",
    "packages": [],
    "execution": {
      "timeout_ms": 30000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/code.python.md

## Shell Command (`code.shell` 2.0.0)

Status: available

Run a program within the workflow, without a shell.

Ports: `out` (default), `error`

Config:

- `command` (string, required): Program name or path (no spaces, pipes or shell operators).
- `args` (array): Arguments passed to the program as-is. Each one supports {{expressions}}.
- `cwd` (string): Directory to run the program in. Defaults to the application root.

In expressions (later nodes read its output; use your node's label instead of "Shell Command"):

- `$("Shell Command").item.json.stdout` (string): Standard output from the program.
- `$("Shell Command").item.json.stderr` (string): Standard error output from the program.

How it works: Runs one program with a list of arguments, without a shell, on the host that runs the worker, and returns its trimmed stdout and stderr.

1. Resolves the config; each element of `args` can use `{{ }}` expressions.
2. Validates `command`: required, and only a program name or path made of letters, digits and `_ . / @ + -` (no spaces, quotes, pipes or operators). `args` must be an array (default `[]`).
3. Converts every non-string argument to its JSON text.
4. Runs the program in `cwd` (default: the working directory of the orchestrator process) with a timeout of `execution.timeout`, else `timeout`, else 10000 ms.
5. Exit code 0 leaves through `out` with `{ stdout, stderr }` trimmed; a non-zero exit, a timeout or a launch failure leaves through `error` with the untrimmed output.

Ports at runtime:

- `out`: The program exited with code 0. Data: `{"stdout":"total 16\n-rw-r--r--  1 app  app  18342 Nov 25 14:12 orders.csv","stderr":""}`
- `error`: Validation failed (data is `{ error }`), or the program exited non-zero, timed out, exceeded the output buffer or could not start (data is `{ error, stderr, stdout }`). Data: `{"error":"Command failed: ls -la /tmp/missing\nls: /tmp/missing: No such file or directory\n","stderr":"ls: /tmp/missing: No such file or directory\n","stdout":""}`

Errors:

- `command must be a program name or path without a shell (no spaces, pipes or operators); pass its arguments in args` → `error`: `command` contains spaces or shell syntax, for example `ls -la`. Put `ls` in `command` and `["-la"]` in `args`.
- `args must be an array` → `error`: `args` is a string or object. Write it as a JSON array of strings.
- `command is required` → `error`: `command` is empty or not a string.
- `spawn <command> ENOENT` → `error`: The program is not installed or not on the `PATH` of the host that runs the worker.
- `Command failed: <command> <args>
<stderr>` → `error`: The program exited non-zero or was stopped by the timeout. Read `stderr`; raise `execution.timeout` for long programs.

Config behaviour in the code:

- `execution.timeout`: Timeout in ms (default 10000). A top-level `timeout`, not declared in the schema, is used when this is empty. `execution.timeout_ms` from the generic execution settings is ignored by this node.
- `args`: Each element is passed to the program as one argument, exactly as resolved: no globbing, variable expansion or quoting is applied.

Notes and limits:

- Pipes, redirections and `&&` are not available; chain nodes or use `code.js` or `code.python` instead.
- The program receives only locale, path and proxy environment variables. Output above about 1 MB on stdout or stderr makes the run fail. The exit code is not included in the output.

Example node:

```json
{
  "node_id": "node-list-uploads",
  "label": "List uploads",
  "operator_slug": "code.shell",
  "operator_version": "2.0.0",
  "config": {
    "command": "ls",
    "args": [
      "-la",
      "{{ $json.folder }}"
    ],
    "cwd": "/tmp",
    "execution": {
      "timeout": 10000
    }
  }
}
```

Full reference (contracts, ports with data, errors): https://docs.sommatic.ai/en/nodes/code.shell.md
