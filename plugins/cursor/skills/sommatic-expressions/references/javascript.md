# JavaScript Globals in expressions

Expressions run on Node 22 in an isolated context: the ECMAScript standard library exists, Node APIs do not.

## Global functions

- `encodeURIComponent(text)` → string: Encodes a value for safe use inside one URL component (a query value or path segment), escaping `&`, `=`, `/`, `?` and spaces. e.g. `{{ 'https://example.com/search?q=' + encodeURIComponent($json.body.key) }}`
- `decodeURIComponent(text)` → string: Decodes text produced by `encodeURIComponent`; throws `URIError` on a malformed `%` sequence. e.g. `{{ decodeURIComponent($json.body.query.split('=')[1]) }}`
- `encodeURI(text)` → string: Encodes a complete URL but keeps reserved characters such as `:`, `/`, `?` and `&`; do not use it for single parameter values. e.g. `{{ encodeURI('https://example.com/files/' + $json.body.name + '.pdf') }}`
- `decodeURI(text)` → string: Decodes a complete URL encoded with `encodeURI`; escapes that stand for reserved characters stay encoded. e.g. `{{ decodeURI('https://example.com/files/ana%20p%C3%A9rez.pdf') }}`
- `parseInt(text, radix?)` → number: Reads the leading integer of a text and stops at the first invalid character; always pass the radix (`10`), and expect `NaN` when the text does not start with a digit. e.g. `{{ parseInt($json.body.qty, 10) }}`
- `parseFloat(text)` → number: Reads the leading decimal number of a text; only `.` is accepted as decimal separator, so `"1.234,5"` becomes `1.234`. e.g. `{{ parseFloat($json.body.total) }}`
- `isNaN(value)` → boolean: Returns `true` when the value is `NaN` after being coerced to a number, so `isNaN("abc")` is `true`; use `Number.isNaN` for a check without coercion. e.g. `{{ isNaN($json.body.total) }}`
- `isFinite(value)` → boolean: Returns `true` when the value, coerced to a number, is finite (`isFinite("12")` is `true`); use `Number.isFinite` to avoid coercion. e.g. `{{ isFinite($json.body.total) }}`

## Math

- `Math.E` → number: Euler's number, the base of natural logarithms (≈ 2.718). e.g. `{{ Math.E ** $json.body.score }}`
- `Math.LN2` → number: Natural logarithm of 2 (≈ 0.693). e.g. `{{ Math.log($json.body.count) / Math.LN2 }}`
- `Math.LN10` → number: Natural logarithm of 10 (≈ 2.303). e.g. `{{ Math.log($json.body.count) / Math.LN10 }}`
- `Math.LOG2E` → number: Base-2 logarithm of e (≈ 1.443). e.g. `{{ Math.LOG2E * Math.log($json.body.count) }}`
- `Math.LOG10E` → number: Base-10 logarithm of e (≈ 0.434). e.g. `{{ Math.LOG10E * Math.log($json.body.count) }}`
- `Math.PI` → number: Ratio of a circle's circumference to its diameter (≈ 3.14159). e.g. `{{ Math.PI * $json.body.radius ** 2 }}`
- `Math.SQRT1_2` → number: Square root of 1/2 (≈ 0.707). e.g. `{{ Math.SQRT1_2 * $json.body.radius }}`
- `Math.SQRT2` → number: Square root of 2 (≈ 1.414). e.g. `{{ Math.SQRT2 * $json.body.radius }}`
- `Math.abs(x)` → number: Absolute value of a number. e.g. `{{ Math.abs($json.body.amount - 1300) }}`
- `Math.acos(x)` → number: Arccosine in radians, for `x` between -1 and 1. e.g. `{{ Math.acos($json.body.score) }}`
- `Math.acosh(x)` → number: Hyperbolic arccosine, for `x` greater than or equal to 1. e.g. `{{ Math.acosh($json.body.count) }}`
- `Math.asin(x)` → number: Arcsine in radians, for `x` between -1 and 1. e.g. `{{ Math.asin($json.body.score) * 180 / Math.PI }}`
- `Math.asinh(x)` → number: Hyperbolic arcsine. e.g. `{{ Math.asinh($json.body.score) }}`
- `Math.atan(x)` → number: Arctangent in radians, between -π/2 and π/2. e.g. `{{ Math.atan($json.body.score) }}`
- `Math.atan2(y, x)` → number: Angle in radians from the positive x axis to the point (x, y); note that `y` comes first. e.g. `{{ Math.atan2($json.body.lat, $json.body.lon) * 180 / Math.PI }}`
- `Math.atanh(x)` → number: Hyperbolic arctangent, for `x` between -1 and 1. e.g. `{{ Math.atanh($json.body.score) }}`
- `Math.cbrt(x)` → number: Cube root; works with negative numbers. e.g. `{{ Math.cbrt($json.body.count) }}`
- `Math.ceil(x)` → number: Rounds up to the next integer. e.g. `{{ Math.ceil($json.items.length / 2) }}`
- `Math.clz32(x)` → number: Number of leading zero bits in the 32-bit unsigned representation of `x`. e.g. `{{ Math.clz32($json.body.count) }}`
- `Math.cos(x)` → number: Cosine of an angle in radians. e.g. `{{ Math.cos($json.body.lon * Math.PI / 180) }}`
- `Math.cosh(x)` → number: Hyperbolic cosine. e.g. `{{ Math.cosh($json.body.score) }}`
- `Math.exp(x)` → number: e raised to the power `x`. e.g. `{{ Math.exp(-$json.body.retries) }}`
- `Math.expm1(x)` → number: `e^x - 1`, accurate for values of `x` close to 0. e.g. `{{ Math.expm1($json.body.discount) }}`
- `Math.floor(x)` → number: Rounds down toward -Infinity, so `Math.floor(-1.5)` is -2. e.g. `{{ Math.floor($json.body.amount) }}`
- `Math.fround(x)` → number: Nearest 32-bit single-precision float to `x`. e.g. `{{ Math.fround($json.body.amount) }}`
- `Math.hypot(...values)` → number: Square root of the sum of the squares of its arguments. e.g. `{{ Math.hypot($json.body.lat, $json.body.lon) }}`
- `Math.imul(a, b)` → number: 32-bit integer multiplication with overflow, as in C; useful for simple hash functions. e.g. `{{ Math.imul($json.body.count, 31) }}`
- `Math.log(x)` → number: Natural logarithm; `-Infinity` for 0 and `NaN` for negative numbers. e.g. `{{ Math.log($json.body.count) }}`
- `Math.log10(x)` → number: Base-10 logarithm. e.g. `{{ Math.floor(Math.log10($json.body.amount)) + 1 }}`
- `Math.log1p(x)` → number: Natural logarithm of `1 + x`, accurate for values of `x` close to 0. e.g. `{{ Math.log1p($json.body.discount) }}`
- `Math.log2(x)` → number: Base-2 logarithm. e.g. `{{ Math.ceil(Math.log2($json.items.length)) }}`
- `Math.max(...values)` → number: Largest of its arguments; spread an array with `...`, and note it returns `-Infinity` with no arguments. e.g. `{{ Math.max(...$json.items.map(item => item.price)) }}`
- `Math.min(...values)` → number: Smallest of its arguments; spread an array with `...`, and note it returns `Infinity` with no arguments. e.g. `{{ Math.min(...$json.items.map(item => item.price)) }}`
- `Math.pow(base, exponent)` → number: `base` raised to `exponent`, the same as the `**` operator. e.g. `{{ Math.pow(1 + $json.body.discount, 2) }}`
- `Math.random()` → number: Pseudo-random number in [0, 1); it changes on every run, so avoid it where the result must be reproducible and use `$uuid` for identifiers. e.g. `{{ Math.floor(Math.random() * 1000) }}`
- `Math.round(x)` → number: Rounds to the nearest integer, with .5 going toward +Infinity (`Math.round(-2.5)` is -2); for two decimals use `Math.round(x * 100) / 100`. e.g. `{{ Math.round($json.body.amount * 100) / 100 }}`
- `Math.sign(x)` → number: Returns 1, -1, 0 or -0 according to the sign of `x`. e.g. `{{ Math.sign($json.body.amount - 1000) }}`
- `Math.sin(x)` → number: Sine of an angle in radians. e.g. `{{ Math.sin($json.body.lat * Math.PI / 180) }}`
- `Math.sinh(x)` → number: Hyperbolic sine. e.g. `{{ Math.sinh($json.body.score) }}`
- `Math.sqrt(x)` → number: Square root; `NaN` for negative numbers. e.g. `{{ Math.sqrt($json.body.count) }}`
- `Math.tan(x)` → number: Tangent of an angle in radians. e.g. `{{ Math.tan($json.body.lat * Math.PI / 180) }}`
- `Math.tanh(x)` → number: Hyperbolic tangent, between -1 and 1. e.g. `{{ Math.tanh($json.body.score) }}`
- `Math.trunc(x)` → number: Drops the fractional part, rounding toward zero (`Math.trunc(-1.5)` is -1). e.g. `{{ Math.trunc(-$json.body.amount) }}`

## JSON

- `JSON.parse(text, reviver?)` → any: Parses JSON text into a value; invalid JSON throws `SyntaxError` and the expression fails. e.g. `{{ JSON.parse($json.body.payload).sku }}`
- `JSON.stringify(value, replacer?, indent?)` → string: Serializes a value to JSON text; drops `undefined` and functions, turns `Map` and `Set` into `{}`, writes dates as ISO text, and throws on circular references. e.g. `{{ JSON.stringify($json.items.map(item => item.sku)) }}`

## Number

- `Number(value)` → number: Converts a value to a number: `""` and `null` become 0 and any non-numeric text becomes `NaN`; unlike `parseFloat`, the whole text must be numeric. e.g. `{{ Number($json.body.total) * Number($json.body.qty) }}`
- `Number.isFinite(value)` → boolean: Returns `true` only for finite values of type number, without coercion. e.g. `{{ Number.isFinite(Number($json.body.total)) }}`
- `Number.isInteger(value)` → boolean: Returns `true` when the value is a number with no fractional part. e.g. `{{ Number.isInteger($json.body.count) }}`
- `Number.isNaN(value)` → boolean: Returns `true` only when the value is exactly `NaN`, without coercion; use it after `Number()` to detect invalid input. e.g. `{{ Number.isNaN(Number($json.body.qty)) }}`
- `Number.isSafeInteger(value)` → boolean: Returns `true` for integers between ±(2^53 − 1); larger numeric ids lose precision, so keep them as text. e.g. `{{ Number.isSafeInteger($json.body.count) }}`
- `Number.parseFloat(text)` → number: Same function as the global `parseFloat`. e.g. `{{ Number.parseFloat($json.body.total) }}`
- `Number.parseInt(text, radix?)` → number: Same function as the global `parseInt`; always pass the radix. e.g. `{{ Number.parseInt($json.body.code.split('-')[1], 10) }}`
- `Number.EPSILON` → number: Smallest difference between 1 and the next representable number (2^-52); use it as tolerance when comparing decimals. e.g. `{{ Math.abs($json.items[0].price * 2 - 91) < Number.EPSILON }}`
- `Number.MAX_SAFE_INTEGER` → number: Largest integer that can be represented exactly (2^53 − 1 = 9007199254740991). e.g. `{{ $json.body.count <= Number.MAX_SAFE_INTEGER }}`
- `Number.MIN_SAFE_INTEGER` → number: Smallest integer that can be represented exactly (−(2^53 − 1)). e.g. `{{ -$json.body.count >= Number.MIN_SAFE_INTEGER }}`
- `Number.MAX_VALUE` → number: Largest finite number (≈ 1.8e308). e.g. `{{ $json.body.amount < Number.MAX_VALUE }}`
- `Number.MIN_VALUE` → number: Smallest positive number greater than 0 (≈ 5e-324), not the most negative number. e.g. `{{ $json.body.discount > Number.MIN_VALUE }}`
- `Number.NaN` → number: The "not a number" value; it is not equal to itself, so test it with `Number.isNaN`. e.g. `{{ $json.body.total ? Number($json.body.total) : Number.NaN }}`
- `Number.POSITIVE_INFINITY` → number: Positive infinity, larger than any number; handy as an "unlimited" default. e.g. `{{ $json.body.limit ?? Number.POSITIVE_INFINITY }}`
- `Number.NEGATIVE_INFINITY` → number: Negative infinity, smaller than any number; handy as the starting value when looking for a maximum. e.g. `{{ $json.items.reduce((max, item) => Math.max(max, item.price), Number.NEGATIVE_INFINITY) }}`
- `number.toExponential(digits?)` → string: Formats the number in exponential notation and returns text. e.g. `{{ $json.body.amount.toExponential(2) }}`
- `number.toFixed(digits?)` → string: Formats with a fixed number of decimals and returns text, not a number; wrap it in `Number()` if you keep calculating. e.g. `{{ $json.body.amount.toFixed(2) }}`
- `number.toLocaleString(locale?, options?)` → string: Formats the number with the separators of a locale (uses `Intl.NumberFormat`); pass the locale explicitly, since the default is the server's. e.g. `{{ $json.body.amount.toLocaleString('es-CO', { maximumFractionDigits: 0 }) }}`
- `number.toPrecision(precision?)` → string: Formats with a given number of significant digits and returns text; may switch to exponential notation. e.g. `{{ $json.body.score.toPrecision(2) }}`
- `number.toString(radix?)` → string: Converts the number to text in the given base (2 to 36, default 10). e.g. `{{ $json.body.count.toString(16) }}`

## String

- `String(value)` → string: Converts any value to text; `null` becomes `"null"` and objects become `"[object Object]"`, so use `JSON.stringify` for objects. e.g. `{{ String($json.body.count).padStart(6, '0') }}`
- `String.fromCharCode(...codes)` → string: Builds text from UTF-16 code units. e.g. `{{ String.fromCharCode(65 + $json.items.length) }}`
- `String.fromCodePoint(...codePoints)` → string: Builds text from Unicode code points, including characters outside the basic plane such as emoji. e.g. `{{ String.fromCodePoint(0x2713) + ' ' + $json.body.order_id }}`
- `String.raw`template`` → string: Template tag that returns the text without processing backslash escapes; handy for regular expressions and Windows paths. e.g. `{{ new RegExp(String.raw`^ORD-\d+$`).test($json.body.order_id) }}`
- `text.length` → number: Number of UTF-16 code units in the text; an emoji can count as 2. e.g. `{{ $json.body.order_id.length }}`
- `text.at(index)` → string: Character at `index`; negative values count from the end, and out-of-range indexes return `undefined`. e.g. `{{ $json.body.order_id.at(-1) }}`
- `text.charAt(index)` → string: Character at `index`, or `""` when the index is out of range. e.g. `{{ $json.body.name.charAt(0).toUpperCase() + $json.body.name.slice(1) }}`
- `text.charCodeAt(index)` → number: UTF-16 code unit at `index` (0 to 65535), or `NaN` when out of range. e.g. `{{ $json.body.code.charCodeAt(0) }}`
- `text.codePointAt(index)` → number: Unicode code point that starts at `index`, or `undefined` when out of range. e.g. `{{ $json.body.name.codePointAt(5) }}`
- `text.concat(...texts)` → string: Joins the arguments to the end of the text; the same as using `+`. e.g. `{{ $json.body.order_id.concat('-', $json.customer.country) }}`
- `text.endsWith(search, length?)` → boolean: Returns `true` when the text ends with `search` (case-sensitive). e.g. `{{ $json.customer.email.endsWith('@example.com') }}`
- `text.includes(search, position?)` → boolean: Returns `true` when `search` appears in the text; the comparison is case-sensitive, so normalize the case first. e.g. `{{ $json.body.email.toLowerCase().includes('@example.com') }}`
- `text.indexOf(search, position?)` → number: Index of the first occurrence of `search`, or -1 when it is not found. e.g. `{{ $json.customer.email.indexOf('@') }}`
- `text.isWellFormed()` → boolean: Returns `true` when the text contains no lone surrogates, i.e. it can be safely encoded as UTF-8. e.g. `{{ $json.body.name.isWellFormed() }}`
- `text.lastIndexOf(search, position?)` → number: Index of the last occurrence of `search`, or -1 when it is not found. e.g. `{{ $json.body.url.lastIndexOf('/') }}`
- `text.localeCompare(other, locale?, options?)` → number: Compares two texts by the rules of a locale and returns a negative number, 0 or a positive number; use it in `sort` to order names with accents correctly. e.g. `{{ $json.items.map(item => item.name).sort((a, b) => a.localeCompare(b, 'es')) }}`
- `text.match(regexp)` → list: Matches a regular expression: without the `g` flag it returns the first match with its groups, with `g` every match; returns `null` when nothing matches, so guard the result. e.g. `{{ ($json.body.url.match(/id=([^&]+)/) || [])[1] }}`
- `text.matchAll(regexp)` → iterator: Iterator over every match, with groups, of a regex that must have the `g` flag; spread it into a list with `[...]`. e.g. `{{ [...$json.body.url.matchAll(/(\w+)=([^&]+)/g)].map(match => match[1]) }}`
- `text.normalize(form?)` → string: Returns the Unicode normalization form (`NFC` by default); with `NFD` plus a regex you can strip accents. e.g. `{{ $json.body.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '') }}`
- `text.padEnd(length, filler?)` → string: Pads the end of the text with `filler` (a space by default) up to `length`. e.g. `{{ $json.items[0].sku.padEnd(10, '.') }}`
- `text.padStart(length, filler?)` → string: Pads the start of the text with `filler` (a space by default) up to `length`; typical for zero-padded codes. e.g. `{{ String($json.body.count).padStart(8, '0') }}`
- `text.repeat(count)` → string: Repeats the text `count` times. e.g. `{{ '*'.repeat($json.body.order_id.length - 4) + $json.body.order_id.slice(-4) }}`
- `text.replace(pattern, replacement)` → string: Replaces only the first match when `pattern` is text; use a regex with the `g` flag or `replaceAll` to replace every match. `replacement` can be a function or use `$1` for groups. e.g. `{{ $json.body.phone.replace(/\D/g, '') }}`
- `text.replaceAll(pattern, replacement)` → string: Replaces every match; when `pattern` is a regex it must have the `g` flag, otherwise it throws `TypeError`. e.g. `{{ $json.body.key.replaceAll(' ', '_') }}`
- `text.search(regexp)` → number: Index of the first match of a regular expression, or -1. e.g. `{{ $json.body.order_id.search(/\d/) }}`
- `text.slice(start, end?)` → string: Extracts the part between `start` and `end` (exclusive); negative indexes count from the end. e.g. `{{ $json.body.created_at.slice(0, 10) }}`
- `text.split(separator, limit?)` → list: Splits the text into a list by `separator` (text or regex). e.g. `{{ $json.customer.email.split('@')[1] }}`
- `text.startsWith(search, position?)` → boolean: Returns `true` when the text starts with `search` (case-sensitive). e.g. `{{ $json.body.order_id.startsWith('ORD-') }}`
- `text.substring(start, end?)` → string: Like `slice`, but negative indexes are treated as 0 and the arguments are swapped when `start > end`; prefer `slice`. e.g. `{{ $json.body.order_id.substring(4) }}`
- `text.toLocaleLowerCase(locale?)` → string: Converts to lowercase using the rules of a locale (for example Turkish dotted i). e.g. `{{ $json.body.name.toLocaleLowerCase('es-CO') }}`
- `text.toLocaleUpperCase(locale?)` → string: Converts to uppercase using the rules of a locale. e.g. `{{ $json.body.name.toLocaleUpperCase('es-CO') }}`
- `text.toLowerCase()` → string: Converts the text to lowercase; combine it with `trim` to normalize emails. e.g. `{{ $json.body.email.trim().toLowerCase() }}`
- `text.toUpperCase()` → string: Converts the text to uppercase. e.g. `{{ $json.body.status.toUpperCase() }}`
- `text.toWellFormed()` → string: Returns a copy where every lone surrogate is replaced with U+FFFD, so the text can be encoded as UTF-8. e.g. `{{ $json.body.name.toWellFormed() }}`
- `text.trim()` → string: Removes whitespace and line breaks from both ends. e.g. `{{ $json.body.email.trim() }}`
- `text.trimEnd()` → string: Removes whitespace and line breaks from the end. e.g. `{{ $json.body.email.trimEnd() }}`
- `text.trimStart()` → string: Removes whitespace and line breaks from the start. e.g. `{{ $json.body.email.trimStart() }}`

## Array

- `Array.isArray(value)` → boolean: Reliable check for a list; use it instead of `instanceof Array`, which returns `false` for list literals written inside an expression. e.g. `{{ Array.isArray($json.items) ? $json.items.length : 0 }}`
- `Array.from(source, mapFn?)` → list: Creates a list from an iterable or array-like value (`Set`, `Map`, text, `{ length: n }`), optionally mapping each element. e.g. `{{ Array.from(new Set($json.body.tags)) }}`
- `Array.of(...values)` → list: Creates a list from its arguments. e.g. `{{ Array.of($json.body.order_id, $json.customer.id) }}`
- `list.length` → number: Number of elements in the list. e.g. `{{ $json.items.length }}`
- `list.at(index)` → any: Element at `index`; negative values count from the end (`at(-1)` is the last element). e.g. `{{ $json.items.at(-1).sku }}`
- `list.concat(...values)` → list: Returns a new list with the values (or the elements of lists) appended; does not mutate. e.g. `{{ $json.items.concat([{ sku: 'SKU-9', qty: 1, price: 5 }]).length }}`
- `list.copyWithin(target, start, end?)` → list: Mutates the list: copies a slice of it over another position and returns the same list. e.g. `{{ [...$json.body.tags].copyWithin(0, 1) }}`
- `list.entries()` → iterator: Iterator of `[index, element]` pairs; spread it with `[...]` to get a list. e.g. `{{ [...$json.items.entries()].map(([index, item]) => (index + 1) + '. ' + item.name) }}`
- `list.every(predicate)` → boolean: Returns `true` when `predicate` is true for every element (and for an empty list). e.g. `{{ $json.items.every(item => item.qty > 0) }}`
- `list.fill(value, start?, end?)` → list: Mutates the list: sets every position between `start` and `end` to `value`. e.g. `{{ new Array($json.items.length).fill(0) }}`
- `list.filter(predicate)` → list: New list with the elements for which `predicate` returns true. e.g. `{{ $json.items.filter(item => item.category === 'hardware') }}`
- `list.find(predicate)` → any: First element that matches `predicate`, or `undefined`; combine it with `?.` before reading a field. e.g. `{{ $json.items.find(item => item.sku === 'SKU-2')?.price }}`
- `list.findIndex(predicate)` → number: Index of the first element that matches `predicate`, or -1. e.g. `{{ $json.items.findIndex(item => item.sku === 'SKU-3') }}`
- `list.findLast(predicate)` → any: Last element that matches `predicate`, or `undefined`. e.g. `{{ $json.items.findLast(item => item.category === 'hardware').sku }}`
- `list.findLastIndex(predicate)` → number: Index of the last element that matches `predicate`, or -1. e.g. `{{ $json.items.findLastIndex(item => item.category === 'hardware') }}`
- `list.flat(depth?)` → list: New list with nested lists flattened up to `depth` levels (1 by default). e.g. `{{ $json.matrix.flat() }}`
- `list.flatMap(fn)` → list: Maps each element and flattens the result one level; return a list to emit several values per element. e.g. `{{ $json.items.flatMap(item => Array(item.qty).fill(item.sku)) }}`
- `list.forEach(fn)` → undefined: Runs `fn` for each element and returns `undefined`, so on its own the expression yields nothing; use `map` or `reduce` to produce a value. e.g. `{{ (() => { let units = 0; $json.items.forEach(item => { units += item.qty; }); return units; })() }}`
- `list.includes(value, fromIndex?)` → boolean: Returns `true` when the list contains `value` (finds `NaN`; objects are compared by reference, not by content). e.g. `{{ $json.body.tags.includes('vip') }}`
- `list.indexOf(value, fromIndex?)` → number: Index of the first element strictly equal to `value`, or -1. e.g. `{{ $json.body.tags.indexOf('b2b') }}`
- `list.join(separator?)` → string: Joins the elements into text with `separator` (`,` by default); `null` and `undefined` become empty text. e.g. `{{ $json.items.map(item => item.sku).join(', ') }}`
- `list.keys()` → iterator: Iterator of the indexes; spread it with `[...]` to get a list. e.g. `{{ [...$json.items.keys()] }}`
- `list.lastIndexOf(value, fromIndex?)` → number: Index of the last element strictly equal to `value`, or -1. e.g. `{{ $json.body.tags.lastIndexOf('vip') }}`
- `list.map(fn)` → list: New list with the result of calling `fn` on every element; to return an object literal from an arrow function, wrap it in parentheses. e.g. `{{ $json.items.map(item => ({ sku: item.sku, subtotal: item.qty * item.price })) }}`
- `list.pop()` → any: Mutates the list: removes the last element and returns it; use `at(-1)` to read it without changing the list. e.g. `{{ [...$json.items].pop().sku }}`
- `list.push(...values)` → number: Mutates the list: appends the values and returns the new length, not the list; use `concat` or `[...list, value]` to get a new list. e.g. `{{ [...$json.body.tags].push('priority') }}`
- `list.reduce(fn, initial?)` → any: Folds the list into a single value; always pass `initial`, because an empty list without it throws `TypeError`. e.g. `{{ $json.items.reduce((total, item) => total + item.qty * item.price, 0) }}`
- `list.reduceRight(fn, initial?)` → any: Like `reduce`, but from the last element to the first. e.g. `{{ $json.matrix.reduceRight((acc, row) => acc.concat(row), []) }}`
- `list.reverse()` → list: Mutates the list: reverses it in place; use `toReversed` to get a reversed copy. e.g. `{{ [...$json.body.tags].reverse() }}`
- `list.shift()` → any: Mutates the list: removes the first element and returns it; use `[0]` or `at(0)` to read it without changing the list. e.g. `{{ [...$json.items].shift().sku }}`
- `list.slice(start?, end?)` → list: Copy of the part between `start` and `end` (exclusive) without mutating; negative indexes count from the end. e.g. `{{ $json.items.slice(0, 2) }}`
- `list.some(predicate)` → boolean: Returns `true` when `predicate` is true for at least one element. e.g. `{{ $json.items.some(item => item.price > 100) }}`
- `list.sort(compare?)` → list: Mutates the list and, without `compare`, sorts the elements as text (`10` comes before `9`); pass `(a, b) => a - b` for numbers and copy first, or use `toSorted`. e.g. `{{ [...$json.items].sort((a, b) => b.price - a.price)[0].sku }}`
- `list.splice(start, deleteCount?, ...items)` → list: Mutates the list: removes `deleteCount` elements from `start`, inserts `items`, and returns the removed elements; use `toSpliced` to get a copy. e.g. `{{ [...$json.items].splice(1, 1)[0].sku }}`
- `list.toLocaleString(locale?, options?)` → string: Joins the elements with commas, formatting each one with its own `toLocaleString`. e.g. `{{ $json.items.map(item => item.price).toLocaleString('es-CO') }}`
- `list.toReversed()` → list: Reversed copy of the list; does not mutate. e.g. `{{ $json.body.tags.toReversed() }}`
- `list.toSorted(compare?)` → list: Sorted copy of the list; does not mutate. Without `compare` it also sorts as text. e.g. `{{ $json.items.toSorted((a, b) => a.price - b.price).map(item => item.sku) }}`
- `list.toSpliced(start, deleteCount?, ...items)` → list: Copy of the list with elements removed or inserted, like `splice` but without mutating. e.g. `{{ $json.items.toSpliced(0, 1).length }}`
- `list.toString()` → string: Joins the elements with commas, the same as `join(",")`. e.g. `{{ $json.body.tags.toString() }}`
- `list.unshift(...values)` → number: Mutates the list: inserts the values at the start and returns the new length; use `[value, ...list]` to get a new list. e.g. `{{ [...$json.body.tags].unshift('new') }}`
- `list.values()` → iterator: Iterator of the elements; spread it with `[...]` to get a list. e.g. `{{ [...$json.body.tags.values()].length }}`
- `list.with(index, value)` → list: Copy of the list with the element at `index` replaced by `value`; does not mutate. e.g. `{{ $json.body.tags.with(0, 'gold') }}`

## Object

- `Object.assign(target, ...sources)` → object: Copies the own enumerable properties of `sources` into `target`, mutating it, and returns `target`; pass `{}` as target to get a new object. e.g. `{{ Object.assign({}, $json.customer, { tier: 'gold' }) }}`
- `Object.create(prototype, descriptors?)` → object: Creates an object with the given prototype; `Object.create(null)` gives a dictionary with no inherited keys. e.g. `{{ Object.assign(Object.create(null), $json.customer).email }}`
- `Object.defineProperties(target, descriptors)` → object: Mutates `target`: defines several properties from descriptors; they are non-enumerable unless you set `enumerable: true`. e.g. `{{ JSON.stringify(Object.defineProperties({}, { sku: { value: 'SKU-1', enumerable: true } })) }}`
- `Object.defineProperty(target, key, descriptor)` → object: Mutates `target`: defines one property from a descriptor; it is non-enumerable by default, so `JSON.stringify` and `Object.keys` skip it. e.g. `{{ Object.keys(Object.defineProperty({ ...$json.customer }, 'internal', { value: true })) }}`
- `Object.entries(value)` → list: List of `[key, value]` pairs of the own enumerable properties. e.g. `{{ Object.entries($json.customer).map(([key, value]) => key + '=' + value).join('&') }}`
- `Object.freeze(value)` → object: Makes the object shallowly immutable and returns it; it freezes the argument itself, so freeze a copy, never `$json`. e.g. `{{ Object.isFrozen(Object.freeze({ ...$json.customer })) }}`
- `Object.fromEntries(entries)` → object: Builds an object from a list of `[key, value]` pairs or a `Map`; the inverse of `Object.entries`. e.g. `{{ Object.fromEntries($json.items.map(item => [item.sku, item.qty])) }}`
- `Object.getOwnPropertyDescriptor(value, key)` → object: Descriptor (`value`, `writable`, `enumerable`, `configurable`, or `get`/`set`) of one own property, or `undefined`. e.g. `{{ Object.getOwnPropertyDescriptor($json.customer, 'email').writable }}`
- `Object.getOwnPropertyDescriptors(value)` → object: Descriptors of every own property, keyed by property name. e.g. `{{ Object.keys(Object.getOwnPropertyDescriptors($json.customer)) }}`
- `Object.getOwnPropertyNames(value)` → list: Names of every own string key, including non-enumerable ones such as `length` on a list. e.g. `{{ Object.getOwnPropertyNames($json.body.tags) }}`
- `Object.getOwnPropertySymbols(value)` → list: Own symbol keys; workflow data parsed from JSON never has any. e.g. `{{ Object.getOwnPropertySymbols($json.customer).length }}`
- `Object.getPrototypeOf(value)` → object: Prototype of the object, or `null`. e.g. `{{ Object.getPrototypeOf($json.customer) === Object.prototype }}`
- `Object.groupBy(items, keyFn)` → object (Node 22): Groups a list into an object whose keys are the results of `keyFn` and whose values are lists of matching elements. e.g. `{{ Object.groupBy($json.items, item => item.category) }}`
- `Object.hasOwn(value, key)` → boolean: Returns `true` when the object has `key` as its own property (not inherited); safer than `in` or `obj.hasOwnProperty`. e.g. `{{ Object.hasOwn($json.customer, 'email') }}`
- `Object.is(a, b)` → boolean: SameValue comparison: like `===`, but `NaN` equals `NaN` and `0` differs from `-0`. e.g. `{{ Object.is(Number($json.body.qty), 3) }}`
- `Object.isExtensible(value)` → boolean: Returns `true` when new properties can be added to the object. e.g. `{{ Object.isExtensible($json.customer) }}`
- `Object.isFrozen(value)` → boolean: Returns `true` when the object is frozen. e.g. `{{ Object.isFrozen($json.customer) }}`
- `Object.isSealed(value)` → boolean: Returns `true` when the object is sealed. e.g. `{{ Object.isSealed($json.customer) }}`
- `Object.keys(value)` → list: List of the own enumerable keys. e.g. `{{ Object.keys($json.customer) }}`
- `Object.preventExtensions(value)` → object: Mutates the object so no new properties can be added, and returns it. e.g. `{{ Object.isExtensible(Object.preventExtensions({ ...$json.customer })) }}`
- `Object.seal(value)` → object: Mutates the object so properties cannot be added or removed (existing ones stay writable), and returns it. e.g. `{{ Object.isSealed(Object.seal({ ...$json.customer })) }}`
- `Object.setPrototypeOf(value, prototype)` → object: Mutates the object by replacing its prototype; rarely needed in expressions. e.g. `{{ Object.getPrototypeOf(Object.setPrototypeOf({ ...$json.customer }, null)) }}`
- `Object.values(value)` → list: List of the own enumerable values. e.g. `{{ Object.values($json.customer) }}`

## Boolean

- `Boolean(value)` → boolean: Converts a value to `true` or `false`: `""`, `0`, `NaN`, `null` and `undefined` are false, while any non-empty text, including `"false"` and `"0"`, is true; compare text flags with `=== "true"`. e.g. `{{ Boolean($json.customer.email) && $json.body.paid === 'true' }}`

## Date

- `new Date(value?)` → Date: Creates a date from ISO text, a timestamp in milliseconds or parts; a date-only text (`"2026-12-01"`) is read as UTC midnight, a date-time without offset as server time, and invalid input gives an Invalid Date. e.g. `{{ new Date($json.body.created_at).toISOString() }}`
- `Date.now()` → number: Current time as milliseconds since the Unix epoch. e.g. `{{ Date.now() - new Date($json.body.created_at).getTime() }}`
- `Date.parse(text)` → number: Parses date text and returns its timestamp in milliseconds, or `NaN` when it cannot be parsed. e.g. `{{ Date.parse($json.body.due_date) }}`
- `Date.UTC(year, monthIndex, day?, hours?, minutes?, seconds?, ms?)` → number: Timestamp in milliseconds for a UTC date built from parts; `monthIndex` starts at 0 (January is 0, December is 11). e.g. `{{ new Date(Date.UTC(2026, 11, 31)).toISOString() }}`
- `date.getDate()` → number: Day of the month (1–31) in the server's time zone. e.g. `{{ new Date($json.body.created_at).getDate() }}`
- `date.getDay()` → number: Day of the week (0 = Sunday to 6 = Saturday) in the server's time zone. e.g. `{{ new Date($json.body.created_at).getDay() }}`
- `date.getFullYear()` → number: Four-digit year in the server's time zone. e.g. `{{ new Date($json.body.created_at).getFullYear() }}`
- `date.getHours()` → number: Hour (0–23) in the server's time zone. e.g. `{{ new Date($json.body.created_at).getHours() }}`
- `date.getMilliseconds()` → number: Milliseconds (0–999) in the server's time zone. e.g. `{{ new Date($json.body.created_at).getMilliseconds() }}`
- `date.getMinutes()` → number: Minutes (0–59) in the server's time zone. e.g. `{{ new Date($json.body.created_at).getMinutes() }}`
- `date.getMonth()` → number: Month index (0 = January to 11 = December) in the server's time zone; add 1 for the calendar month. e.g. `{{ new Date($json.body.created_at).getMonth() + 1 }}`
- `date.getSeconds()` → number: Seconds (0–59) in the server's time zone. e.g. `{{ new Date($json.body.created_at).getSeconds() }}`
- `date.getTime()` → number: Timestamp in milliseconds since the Unix epoch; `NaN` for an Invalid Date. e.g. `{{ new Date($json.body.created_at).getTime() }}`
- `date.getTimezoneOffset()` → number: Difference in minutes between UTC and the server's time zone, positive west of UTC (300 for UTC−5). e.g. `{{ new Date($json.body.created_at).getTimezoneOffset() }}`
- `date.getUTCDate()` → number: Day of the month (1–31) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCDate() }}`
- `date.getUTCDay()` → number: Day of the week (0 = Sunday to 6 = Saturday) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCDay() }}`
- `date.getUTCFullYear()` → number: Four-digit year in UTC. e.g. `{{ new Date($json.body.created_at).getUTCFullYear() }}`
- `date.getUTCHours()` → number: Hour (0–23) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCHours() }}`
- `date.getUTCMilliseconds()` → number: Milliseconds (0–999) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCMilliseconds() }}`
- `date.getUTCMinutes()` → number: Minutes (0–59) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCMinutes() }}`
- `date.getUTCMonth()` → number: Month index (0 = January to 11 = December) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCMonth() + 1 }}`
- `date.getUTCSeconds()` → number: Seconds (0–59) in UTC. e.g. `{{ new Date($json.body.created_at).getUTCSeconds() }}`
- `date.setDate(day)` → number: Mutates the date: sets the day of the month in the server's time zone (overflow rolls into the next month) and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setDate(new Date($json.body.created_at).getDate() + 30)).toISOString() }}`
- `date.setFullYear(year, monthIndex?, day?)` → number: Mutates the date: sets the year in the server's time zone and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setFullYear(2027) }}`
- `date.setHours(hours, minutes?, seconds?, ms?)` → number: Mutates the date: sets the time of day in the server's time zone and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setHours(0, 0, 0, 0)).getDate() }}`
- `date.setMilliseconds(ms)` → number: Mutates the date: sets the milliseconds in the server's time zone and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setMilliseconds(0) }}`
- `date.setMinutes(minutes, seconds?, ms?)` → number: Mutates the date: sets the minutes in the server's time zone and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setMinutes(0, 0, 0) }}`
- `date.setMonth(monthIndex, day?)` → number: Mutates the date: sets the month index (0–11) in the server's time zone and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setMonth(0) }}`
- `date.setSeconds(seconds, ms?)` → number: Mutates the date: sets the seconds in the server's time zone and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setSeconds(0, 0) }}`
- `date.setTime(timestamp)` → number: Mutates the date: sets the whole date from a timestamp in milliseconds and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date().setTime(Date.parse($json.body.due_date))).toISOString() }}`
- `date.setUTCDate(day)` → number: Mutates the date: sets the day of the month in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setUTCDate(new Date($json.body.created_at).getUTCDate() + 30)).toISOString() }}`
- `date.setUTCFullYear(year, monthIndex?, day?)` → number: Mutates the date: sets the year in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setUTCFullYear(2027)).toISOString() }}`
- `date.setUTCHours(hours, minutes?, seconds?, ms?)` → number: Mutates the date: sets the time of day in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setUTCHours(0, 0, 0, 0)).toISOString() }}`
- `date.setUTCMilliseconds(ms)` → number: Mutates the date: sets the milliseconds in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setUTCMilliseconds(0) }}`
- `date.setUTCMinutes(minutes, seconds?, ms?)` → number: Mutates the date: sets the minutes in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setUTCMinutes(0, 0, 0)).toISOString() }}`
- `date.setUTCMonth(monthIndex, day?)` → number: Mutates the date: sets the month index (0–11) in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date(new Date($json.body.created_at).setUTCMonth(11, 31)).toISOString() }}`
- `date.setUTCSeconds(seconds, ms?)` → number: Mutates the date: sets the seconds in UTC and returns the new timestamp in milliseconds; wrap it in `new Date(...)` to keep working with a date. e.g. `{{ new Date($json.body.created_at).setUTCSeconds(0, 0) }}`
- `date.toDateString()` → string: Date part as English text in the server's time zone (`"Fri Nov 20 2026"`). e.g. `{{ new Date($json.body.created_at).toDateString() }}`
- `date.toISOString()` → string: ISO 8601 text in UTC (`"2026-11-20T14:30:00.000Z"`); throws `RangeError` for an Invalid Date. e.g. `{{ new Date($json.body.created_at).toISOString() }}`
- `date.toJSON()` → string: Same as `toISOString`, but returns `null` for an Invalid Date; `JSON.stringify` calls it. e.g. `{{ new Date($json.body.created_at).toJSON() }}`
- `date.toLocaleDateString(locale?, options?)` → string: Date part formatted for a locale; pass `timeZone` in `options` to avoid the server's zone. e.g. `{{ new Date($json.body.created_at).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }) }}`
- `date.toLocaleString(locale?, options?)` → string: Date and time formatted for a locale; pass `timeZone` in `options` to avoid the server's zone. e.g. `{{ new Date($json.body.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) }}`
- `date.toLocaleTimeString(locale?, options?)` → string: Time part formatted for a locale; pass `timeZone` in `options` to avoid the server's zone. e.g. `{{ new Date($json.body.created_at).toLocaleTimeString('en-US', { timeZone: 'America/New_York' }) }}`
- `date.toString()` → string: Full English text with the server's time zone; not meant for storage or exchange. e.g. `{{ new Date($json.body.created_at).toString() }}`
- `date.toTimeString()` → string: Time part as text with the server's time zone. e.g. `{{ new Date($json.body.created_at).toTimeString() }}`
- `date.toUTCString()` → string: RFC 7231 text in UTC (`"Fri, 20 Nov 2026 14:30:00 GMT"`), the format of HTTP headers. e.g. `{{ new Date($json.body.created_at).toUTCString() }}`

## RegExp

- `new RegExp(pattern, flags?)` → RegExp: Builds a regular expression from text, for patterns that include dynamic values; escape special characters that come from data, and double the backslashes inside the text. e.g. `{{ new RegExp('^' + $json.customer.country + '-', 'i').test('co-1042') }}`
- `regexp.test(text)` → boolean: Returns `true` when the text matches; with the `g` or `y` flag it advances `lastIndex`, so repeated calls on the same regex can alternate results. e.g. `{{ /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test($json.customer.email) }}`
- `regexp.exec(text)` → list: Returns the first match as a list (full match, then groups) with `index` and named groups in `.groups`, or `null` when nothing matches. e.g. `{{ /ORD-(?<number>\d+)/.exec($json.body.order_id).groups.number }}`

## Map and Set

- `new Map(entries?)` → Map: Creates a map from `[key, value]` pairs; keys can be of any type and keep insertion order. e.g. `{{ new Map($json.items.map(item => [item.sku, item])).get('SKU-2').price }}`
- `Map.groupBy(items, keyFn)` → Map (Node 22): Groups a list into a `Map` whose keys are the results of `keyFn`; unlike `Object.groupBy`, keys are not converted to text. e.g. `{{ Object.fromEntries(Map.groupBy($json.items, item => item.category)) }}`
- `map.get(key)` → any: Value stored under `key`, or `undefined`. e.g. `{{ new Map(Object.entries($json.customer)).get('country') }}`
- `map.set(key, value)` → Map: Mutates the map: stores `value` under `key` and returns the map, so calls can be chained. e.g. `{{ new Map().set('total', $json.items.length).get('total') }}`
- `map.has(key)` → boolean: Returns `true` when the map contains `key`. e.g. `{{ new Map($json.items.map(item => [item.sku, item.qty])).has('SKU-3') }}`
- `map.delete(key)` → boolean: Mutates the map: removes `key` and returns `true` if it existed. e.g. `{{ new Map(Object.entries($json.customer)).delete('id') }}`
- `map.clear()` → undefined: Mutates the map: removes every entry. e.g. `{{ new Map(Object.entries($json.customer)).clear() }}`
- `map.size` → number: Number of entries in the map. e.g. `{{ new Map($json.items.map(item => [item.category, item])).size }}`
- `map.keys()` → iterator: Iterator of the keys in insertion order; spread it with `[...]`. e.g. `{{ [...new Map($json.items.map(item => [item.category, item])).keys()] }}`
- `map.values()` → iterator: Iterator of the values in insertion order; spread it with `[...]`. e.g. `{{ [...new Map($json.items.map(item => [item.sku, item.price])).values()] }}`
- `map.entries()` → iterator: Iterator of `[key, value]` pairs; pass it to `Object.fromEntries` to get an object. e.g. `{{ Object.fromEntries(new Map(Object.entries($json.customer)).entries()) }}`
- `map.forEach(fn)` → undefined: Runs `fn(value, key)` for each entry and returns `undefined`. e.g. `{{ (() => { const parts = []; new Map(Object.entries($json.customer)).forEach((value, key) => parts.push(key + ':' + value)); return parts.join(';'); })() }}`
- `new Set(values?)` → Set: Creates a set of unique values (objects are compared by reference); spread it with `[...]` to deduplicate a list. e.g. `{{ [...new Set($json.body.tags)] }}`
- `set.add(value)` → Set: Mutates the set: adds `value` and returns the set, so calls can be chained. e.g. `{{ new Set($json.body.tags).add('priority').size }}`
- `set.has(value)` → boolean: Returns `true` when the set contains `value`; faster than `includes` on large lists. e.g. `{{ new Set($json.body.tags).has('vip') }}`
- `set.delete(value)` → boolean: Mutates the set: removes `value` and returns `true` if it existed. e.g. `{{ new Set($json.body.tags).delete('b2b') }}`
- `set.clear()` → undefined: Mutates the set: removes every value. e.g. `{{ new Set($json.body.tags).clear() }}`
- `set.size` → number: Number of unique values in the set. e.g. `{{ new Set($json.items.map(item => item.category)).size }}`
- `set.values()` → iterator: Iterator of the values in insertion order; spread it with `[...]`. e.g. `{{ [...new Set($json.body.tags).values()] }}`
- `set.keys()` → iterator: Same as `values()`; it exists for symmetry with `Map`. e.g. `{{ [...new Set($json.body.tags).keys()] }}`
- `set.entries()` → iterator: Iterator of `[value, value]` pairs, for symmetry with `Map`. e.g. `{{ [...new Set($json.body.tags).entries()].length }}`
- `set.forEach(fn)` → undefined: Runs `fn(value)` for each value and returns `undefined`. e.g. `{{ (() => { const upper = []; new Set($json.body.tags).forEach(tag => upper.push(tag.toUpperCase())); return upper; })() }}`
- `set.union(other)` → Set (Node 22): New set with the values of both sets. e.g. `{{ [...new Set($json.body.tags).union(new Set(['priority']))] }}`
- `set.intersection(other)` → Set (Node 22): New set with the values present in both sets. e.g. `{{ [...new Set($json.body.tags).intersection(new Set(['vip', 'retail']))] }}`
- `set.difference(other)` → Set (Node 22): New set with the values of this set that are not in `other`. e.g. `{{ [...new Set($json.body.tags).difference(new Set(['vip']))] }}`
- `set.symmetricDifference(other)` → Set (Node 22): New set with the values that are in exactly one of the two sets. e.g. `{{ [...new Set($json.body.tags).symmetricDifference(new Set(['vip', 'retail']))] }}`
- `set.isSubsetOf(other)` → boolean (Node 22): Returns `true` when every value of this set is in `other`. e.g. `{{ new Set($json.body.tags).isSubsetOf(new Set(['vip', 'b2b', 'retail'])) }}`
- `set.isSupersetOf(other)` → boolean (Node 22): Returns `true` when every value of `other` is in this set. e.g. `{{ new Set($json.body.tags).isSupersetOf(new Set(['vip'])) }}`
- `set.isDisjointFrom(other)` → boolean (Node 22): Returns `true` when the two sets have no values in common. e.g. `{{ new Set($json.body.tags).isDisjointFrom(new Set(['blocked'])) }}`

## Intl

- `new Intl.NumberFormat(locale?, options?).format(value)` → string: Formats numbers, currencies (`style: "currency"`, `currency`), percentages (`style: "percent"`) and units for a locale. e.g. `{{ new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP' }).format($json.body.amount) }}`
- `new Intl.DateTimeFormat(locale?, options?).format(date)` → string: Formats a `Date` for a locale (`dateStyle`, `timeStyle` or individual fields); pass `timeZone`, otherwise the server's zone is used. e.g. `{{ new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeZone: 'America/Bogota' }).format(new Date($json.body.created_at)) }}`
- `new Intl.RelativeTimeFormat(locale?, options?).format(value, unit)` → string: Formats a relative time such as "in 3 days" or "2 hours ago"; with `numeric: "auto"` it uses words like "yesterday". e.g. `{{ new Intl.RelativeTimeFormat('es', { numeric: 'auto' }).format(-$json.body.retries, 'day') }}`
- `new Intl.ListFormat(locale?, options?).format(list)` → string: Joins a list of texts with the locale's conjunction ("a, b y c") or disjunction (`type: "disjunction"`). e.g. `{{ new Intl.ListFormat('es', { type: 'conjunction' }).format($json.items.map(item => item.name)) }}`
- `new Intl.PluralRules(locale?, options?).select(count)` → string: Returns the plural category of a number for a locale (`"one"`, `"other"`, …), to pick the right word form. e.g. `{{ new Intl.PluralRules('en-US').select($json.items.length) === 'one' ? 'item' : 'items' }}`
- `new Intl.Collator(locale?, options?).compare` → function: Locale-aware comparison function for `sort`; `sensitivity: "base"` ignores case and accents. e.g. `{{ $json.items.map(item => item.name).sort(new Intl.Collator('es', { sensitivity: 'base' }).compare) }}`

## Not available

- `require`: There is no module system. Use the built-ins on this page, lodash as `_`, or a Code node (`code.js`) for logic that needs more.
- `process`: Not defined. Pass the values you need from the trigger or a previous node and read them from `$json`.
- `Buffer`: Not defined. Use `$base64Encode` / `$base64Decode` for Base64, and a Code node for binary data.
- `atob`: Not defined. Use `$base64Decode(text)`.
- `btoa`: Not defined. Use `$base64Encode(text)`.
- `setTimeout`: Not defined: expressions are synchronous and limited to 100 ms. Use a `flow.wait` node to pause a workflow.
- `setInterval`: Not defined. For repeated runs use a `cron.trigger` trigger; for retries, the node's retry settings.
- `fetch`: Not defined: expressions cannot make network calls. Use an `io.http` node and read its output in the next node.
- `structuredClone`: Not defined. Use `_.cloneDeep(value)`, or `JSON.parse(JSON.stringify(value))` for plain JSON data.
- `URL`: Not defined. Build URLs with `encodeURIComponent` and read their parts with `split` or a regular expression.
- `URLSearchParams`: Not defined. Use `$toQueryString(object)` to build a query string, or `Object.entries` with `encodeURIComponent`.
- `TextEncoder`: Not defined. Text is handled as JavaScript strings; use a Code node when you need UTF-8 bytes.
- `TextDecoder`: Not defined. Decode bytes in a Code node, or use `$base64Decode` for Base64 text.
- `crypto`: Not defined. Use `$uuid` for unique identifiers.
- `async / await`: Expressions are synchronous: `await` is a syntax error and an async function returns a Promise that is never awaited (it becomes `{}` in text). Do asynchronous work in a node.
- `console.log`: Accepted but discarded, and `console.error` / `console.warn` do not exist. To inspect a value, return it from the expression and check the node's output in the run.
