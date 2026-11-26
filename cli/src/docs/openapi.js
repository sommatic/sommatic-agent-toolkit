/*
 * Finds one operation in the public OpenAPI document from a method and a concrete or templated path, and inlines its
 * local `$ref`s so the answer is self-contained.
 */
const METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace'];

const isParam = (segment) => /^\{[^}]+\}$/.test(segment) || /^:[^/]+$/.test(segment);

const segmentsOf = (path) => path.split('/').filter(Boolean);

export const normalizePath = (input, servers = []) => {
  let path = String(input).trim();
  for (const server of servers) {
    if (server?.url && path.startsWith(server.url)) {
      path = path.slice(server.url.length);
    }
  }

  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return path;
    }
  }

  path = path.split(/[?#]/)[0];
  return path.startsWith('/') ? path : `/${path}`;
};

/** Literal segments must match; template segments (`{id}`, `:id`) match anything. Returns the number of literal matches, or -1. */
const matchScore = (specPath, requested) => {
  const spec = segmentsOf(specPath);
  const wanted = segmentsOf(requested);
  if (spec.length !== wanted.length) {
    return -1;
  }

  let literal = 0;
  for (let index = 0; index < spec.length; index += 1) {
    if (isParam(spec[index]) || isParam(wanted[index])) {
      continue;
    }

    if (spec[index] !== wanted[index]) {
      return -1;
    }

    literal += 1;
  }

  return literal;
};

const methodsOf = (pathItem) => METHODS.filter((method) => pathItem?.[method]);

export const findEndpoint = (document, method, path) => {
  const wantedMethod = String(method).toLowerCase();
  if (!METHODS.includes(wantedMethod)) {
    return { ok: false, message: `Unknown HTTP method "${method}".`, suggestions: [] };
  }

  const requested = normalizePath(path, document.servers);
  const paths = Object.keys(document.paths ?? {});
  const candidates = paths
    .map((specPath) => ({ specPath, score: specPath === requested ? Number.MAX_SAFE_INTEGER : matchScore(specPath, requested) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => right.score - left.score || left.specPath.length - right.specPath.length);

  const withMethod = candidates.find((entry) => document.paths[entry.specPath][wantedMethod]);
  if (withMethod) {
    return { ok: true, method: wantedMethod, path: withMethod.specPath, operation: document.paths[withMethod.specPath][wantedMethod] };
  }

  if (candidates.length) {
    const available = candidates.flatMap((entry) => methodsOf(document.paths[entry.specPath]).map((verb) => `${verb.toUpperCase()} ${entry.specPath}`));
    return { ok: false, message: `${method.toUpperCase()} is not defined for ${requested}. Available: ${available.join(', ')}.`, suggestions: available };
  }

  const wanted = new Set(segmentsOf(requested).filter((segment) => !isParam(segment)));
  const suggestions = paths
    .map((specPath) => ({ specPath, shared: segmentsOf(specPath).filter((segment) => wanted.has(segment)).length }))
    .filter((entry) => entry.shared > 0)
    .sort((left, right) => right.shared - left.shared)
    .slice(0, 5)
    .flatMap((entry) => methodsOf(document.paths[entry.specPath]).map((verb) => `${verb.toUpperCase()} ${entry.specPath}`));

  return { ok: false, message: `No API path matches ${requested}.${suggestions.length ? ` Closest: ${suggestions.join(', ')}.` : ''}`, suggestions };
};

const lookup = (document, pointer) =>
  pointer
    .replace(/^#\//, '')
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((node, key) => node?.[key], document);

/** Inlines local `$ref`s. A reference already being expanded higher up the tree is left as `{ $ref }` to stop cycles. */
export const resolveRefs = (value, document, trail = []) => {
  if (Array.isArray(value)) {
    return value.map((item) => resolveRefs(item, document, trail));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  if (typeof value.$ref === 'string' && value.$ref.startsWith('#/')) {
    if (trail.includes(value.$ref)) {
      return { $ref: value.$ref };
    }

    const target = lookup(document, value.$ref);
    if (target === undefined) {
      return value;
    }

    const { $ref, ...siblings } = value;
    return { ...resolveRefs(target, document, [...trail, $ref]), ...resolveRefs(siblings, document, trail) };
  }

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveRefs(item, document, trail)]));
};
