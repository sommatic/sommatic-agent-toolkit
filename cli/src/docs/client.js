/*
 * Reads the static contract that docs.sommatic.ai publishes for agents: the catalog manifest, the Markdown twin of every
 * page, the node and command catalogs, the OpenAPI document and the Git Sync schemas. Responses are cached in memory
 * for `cacheTtlMs`, so a long-lived process (the MCP Worker isolate) fetches each resource once per window.
 */
import { searchPages } from './search.js';
import { resolvePageRef } from './pages.js';
import { findEndpoint, resolveRefs } from './openapi.js';

export const DEFAULT_BASE_URL = 'https://docs.sommatic.ai';
export const SUPPORTED_CATALOG_VERSION = 1;
export const GIT_SYNC_SCHEMA_KINDS = ['package', 'environment', 'resource-header'];

const DEFAULT_TTL_MS = 5 * 60 * 1000;

export class DocsError extends Error {
  constructor(message, { code = 'docs_error', status, suggestions = [] } = {}) {
    super(message);
    this.name = 'DocsError';
    this.code = code;
    this.status = status;
    this.suggestions = suggestions;
  }
}

const trimTrailingSlash = (value) => value.replace(/\/+$/, '');

export class DocsClient {
  #baseUrl;
  #fetch;
  #fetchInit;
  #cacheTtlMs;
  #cache = new Map();
  #now;

  constructor({ baseUrl = DEFAULT_BASE_URL, fetch: fetchImpl = (...args) => globalThis.fetch(...args), fetchInit = {}, cacheTtlMs = DEFAULT_TTL_MS, now = Date.now } = {}) {
    if (!fetchImpl) {
      throw new DocsError('No fetch implementation available.', { code: 'no_fetch' });
    }

    this.#baseUrl = trimTrailingSlash(baseUrl);
    this.#fetch = fetchImpl;
    this.#fetchInit = fetchInit;
    this.#cacheTtlMs = cacheTtlMs;
    this.#now = now;
  }

  get baseUrl() {
    return this.#baseUrl;
  }

  /** Maps a public docs URL (as published in the manifest) to the origin this client reads from. */
  toFetchUrl(url, site = DEFAULT_BASE_URL) {
    const publicSite = trimTrailingSlash(site);
    if (url.startsWith(publicSite)) {
      return `${this.#baseUrl}${url.slice(publicSite.length)}`;
    }

    if (url.startsWith('/')) {
      return `${this.#baseUrl}${url}`;
    }

    return url;
  }

  async #request(url, as) {
    const key = `${as}:${url}`;
    const cached = this.#cache.get(key);
    if (cached && cached.expiresAt > this.#now()) {
      return cached.value;
    }

    const value = this.#load(url, as);
    this.#cache.set(key, { value, expiresAt: this.#now() + this.#cacheTtlMs });
    value.catch(() => this.#cache.delete(key));
    return value;
  }

  async #load(url, as) {
    let response;
    try {
      response = await this.#fetch(url, { ...this.#fetchInit, headers: { accept: as === 'json' ? 'application/json' : 'text/markdown, text/plain' } });
    } catch (error) {
      throw new DocsError(`Could not reach ${url}: ${error.message}`, { code: 'network_error' });
    }

    if (response.status === 404) {
      throw new DocsError(`Not found: ${url}`, { code: 'not_found', status: 404 });
    }

    if (!response.ok) {
      throw new DocsError(`Request to ${url} failed with HTTP ${response.status}.`, { code: 'http_error', status: response.status });
    }

    if (as === 'text') {
      return response.text();
    }

    try {
      return await response.json();
    } catch {
      throw new DocsError(`Invalid JSON at ${url}.`, { code: 'invalid_json' });
    }
  }

  async manifest() {
    const manifest = await this.#request(`${this.#baseUrl}/catalog/manifest.json`, 'json');
    if (manifest?.version !== SUPPORTED_CATALOG_VERSION) {
      throw new DocsError(`Unsupported catalog version ${manifest?.version}; this tool reads version ${SUPPORTED_CATALOG_VERSION}. Update @sommatic/cli.`, {
        code: 'unsupported_version',
      });
    }

    return manifest;
  }

  async #resource(name, fallbackPath) {
    const manifest = await this.manifest();
    const published = name.split('.').reduce((node, key) => node?.[key], manifest.resources);
    const url = published ? this.toFetchUrl(published, manifest.site) : `${this.#baseUrl}${fallbackPath}`;
    return { manifest, url, publicUrl: published ?? `${manifest.site}${fallbackPath}` };
  }

  async #json(name, fallbackPath) {
    const { manifest, url, publicUrl } = await this.#resource(name, fallbackPath);
    return { manifest, publicUrl, data: await this.#request(url, 'json') };
  }

  /** The page of `slug` in `locale`, or null. */
  async pageOf(slug, locale) {
    const manifest = await this.manifest();
    const wanted = locale ?? manifest.defaultLocale;
    return manifest.pages.find((page) => page.slug === slug && page.locale === wanted) ?? null;
  }

  #pageUrl(manifest, slug, locale) {
    const wanted = locale ?? manifest.defaultLocale;
    const page = manifest.pages.find((entry) => entry.slug === slug && entry.locale === wanted);
    return page?.url ?? `${manifest.site}/${wanted}/${slug}/`;
  }

  async search(query, options = {}) {
    if (!query || !String(query).trim()) {
      throw new DocsError('A search query is required.', { code: 'invalid_argument' });
    }

    const manifest = await this.manifest();
    const locale = options.locale ?? manifest.defaultLocale;
    if (!manifest.locales.includes(locale)) {
      throw new DocsError(`Unknown locale "${locale}". Use one of: ${manifest.locales.join(', ')}.`, { code: 'invalid_argument' });
    }

    if (options.product && !manifest.products.some((product) => product.id === options.product)) {
      throw new DocsError(`Unknown product "${options.product}". Use one of: ${manifest.products.map((product) => product.id).join(', ')}.`, {
        code: 'invalid_argument',
      });
    }

    return searchPages(manifest.pages, String(query), { ...options, locale });
  }

  /** Reads the Markdown twin of a page given a URL, a path (`/es/nodes/flow.if`) or a slug (`workflows`). */
  async readPage(ref, { locale } = {}) {
    const manifest = await this.manifest();
    const resolved = resolvePageRef(ref, manifest, { locale });
    if (!resolved) {
      throw new DocsError(`"${ref}" is not a docs page path or URL.`, { code: 'invalid_argument' });
    }

    const page = manifest.pages.find((entry) => entry.slug === resolved.slug && entry.locale === resolved.locale);
    const markdownUrl = page?.markdown ?? `${manifest.site}/${resolved.locale}/${resolved.slug}.md`;
    try {
      const markdown = await this.#request(this.toFetchUrl(markdownUrl, manifest.site), 'text');
      return {
        locale: resolved.locale,
        slug: resolved.slug,
        title: page?.title ?? null,
        url: page?.url ?? `${manifest.site}/${resolved.locale}/${resolved.slug}/`,
        markdownUrl,
        markdown,
      };
    } catch (error) {
      if (error.code !== 'not_found') {
        throw error;
      }

      const terms = resolved.slug.replace(/[/._-]+/g, ' ');
      const suggestions = terms.trim() ? searchPages(manifest.pages, terms, { locale: resolved.locale, limit: 5 }) : [];
      throw new DocsError(`No docs page at /${resolved.locale}/${resolved.slug}.`, { code: 'not_found', status: 404, suggestions });
    }
  }

  async nodes() {
    const { manifest, publicUrl, data } = await this.#json('nodes', '/catalog/nodes.json');
    return { manifest, publicUrl, catalog: data };
  }

  async listNodes({ family, status, locale } = {}) {
    const { manifest, publicUrl, catalog } = await this.nodes();
    const families = catalog.families.map((entry) => entry.id);
    if (family && !families.includes(family)) {
      throw new DocsError(`Unknown node family "${family}". Use one of: ${families.join(', ')}.`, { code: 'invalid_argument' });
    }

    const nodes = catalog.nodes
      .filter((node) => !family || node.family === family)
      .filter((node) => !status || node.status === status)
      .map((node) => ({
        slug: node.slug,
        name: node.name,
        family: node.family,
        status: node.status,
        summary: firstParagraph(node.description),
        url: this.#pageUrl(manifest, `nodes/${node.slug}`, locale),
      }));

    return { source: publicUrl, total: nodes.length, nodes };
  }

  async getNode(slug, { locale } = {}) {
    if (!slug) {
      throw new DocsError('A node slug is required, for example "flow.if".', { code: 'invalid_argument' });
    }

    const { manifest, publicUrl, catalog } = await this.nodes();
    const node = catalog.nodes.find((entry) => entry.slug === slug);
    if (!node) {
      const suggestions = closestSlugs(slug, catalog.nodes.map((entry) => entry.slug));
      throw new DocsError(`Unknown node "${slug}".`, {
        code: 'not_found',
        suggestions,
      });
    }

    const pageSlug = `nodes/${slug}`;
    return {
      node,
      url: this.#pageUrl(manifest, pageSlug, locale),
      markdownUrl: (await this.pageOf(pageSlug, locale))?.markdown ?? `${manifest.site}/${locale ?? manifest.defaultLocale}/${pageSlug}.md`,
      source: publicUrl,
    };
  }

  async openapi() {
    const { manifest, publicUrl, data } = await this.#json('openapi', '/openapi/sommatic.json');
    return { manifest, publicUrl, document: data };
  }

  async getApiEndpoint(method, path, { locale } = {}) {
    if (!method || !path) {
      throw new DocsError('Both an HTTP method and a path are required, for example GET /workflow-orchestration/control-plane/flow-design/flow-definition/all.', {
        code: 'invalid_argument',
      });
    }

    const { manifest, publicUrl, document } = await this.openapi();
    const match = findEndpoint(document, method, path);
    if (!match.ok) {
      throw new DocsError(match.message, { code: 'not_found', suggestions: match.suggestions });
    }

    const tag = match.operation.tags?.[0];
    const groupSlug = tag ? `api/reference/${slugify(tag)}` : 'api';
    return {
      method: match.method.toUpperCase(),
      path: match.path,
      servers: document.servers ?? [],
      security: match.operation.security ?? document.security ?? [],
      operation: resolveRefs(match.operation, document),
      url: this.#pageUrl(manifest, groupSlug, locale),
      source: publicUrl,
    };
  }

  async getGitSyncSchema(kind, { locale } = {}) {
    if (!GIT_SYNC_SCHEMA_KINDS.includes(kind)) {
      throw new DocsError(`Unknown Git Sync schema "${kind}". Use one of: ${GIT_SYNC_SCHEMA_KINDS.join(', ')}.`, { code: 'invalid_argument' });
    }

    const resourceKey = kind === 'resource-header' ? 'resourceHeader' : kind;
    const { manifest, publicUrl, data } = await this.#json(`gitSyncSchemas.${resourceKey}`, `/schemas/git-sync/${kind}.schema.json`);
    const guide = kind === 'environment' ? 'git-sync/environments-and-tokens' : kind === 'package' ? 'git-sync/packages' : 'git-sync/resource-files';
    return { kind, schema: data, source: publicUrl, url: this.#pageUrl(manifest, guide, locale) };
  }

  async listCommands({ kind, locale } = {}) {
    if (kind && !['read', 'exec'].includes(kind)) {
      throw new DocsError(`Unknown command kind "${kind}". Use read or exec.`, { code: 'invalid_argument' });
    }

    const { manifest, publicUrl, data } = await this.#json('commands', '/catalog/commands.json');
    const commands = data.commands
      .filter((command) => !kind || command.kind === kind)
      .map(({ id, name, kind: commandKind, label, description, isPriority, schema }) => ({ id, name, kind: commandKind, label, description, isPriority, schema }));

    return { source: publicUrl, url: this.#pageUrl(manifest, 'command-center', locale), total: commands.length, commands };
  }

  async expressions() {
    const { manifest, publicUrl, data } = await this.#json('expressions', '/catalog/expressions.json');
    return { manifest, publicUrl, catalog: data };
  }

  /** Every expression variable, helper and JavaScript built-in, grouped as the workflow editor groups them. */
  async listExpressions({ group, locale } = {}) {
    const { manifest, publicUrl, catalog } = await this.expressions();
    const wanted = locale ?? manifest.defaultLocale;
    const groups = expressionGroups(catalog);
    if (group && !groups.some((entry) => entry.id === group)) {
      throw new DocsError(`Unknown expression group "${group}". Use one of: ${groups.map((entry) => entry.id).join(', ')}.`, { code: 'invalid_argument' });
    }

    const listed = groups
      .filter((entry) => !group || entry.id === group)
      .map((entry) => ({
        id: entry.id,
        title: localizedText(entry.title, wanted),
        url: this.#pageUrl(manifest, entry.page, locale),
        items: entry.items.map((item) => ({ name: item.label, signature: item.signature, summary: localizedText(item.summary, wanted) })),
      }));

    return { source: publicUrl, total: listed.reduce((sum, entry) => sum + entry.items.length, 0), groups: listed };
  }

  /** One expression name ($json, $now, $ifEmpty, Math.round…) with its contract, examples and the page that documents it. */
  async getExpression(name, { locale } = {}) {
    const wanted = (name ?? '').trim();
    if (!wanted) {
      throw new DocsError('An expression name is required, for example "$json", "$ifEmpty" or "Math.round".', { code: 'invalid_argument' });
    }

    const { manifest, publicUrl, catalog } = await this.expressions();
    const language = locale ?? manifest.defaultLocale;
    const unavailable = [...(catalog.api?.unavailable ?? []), ...(catalog.javascript?.unavailable ?? [])].find((entry) => entry.name === wanted);
    if (unavailable) {
      throw new DocsError(`"${wanted}" does not exist in Sommatic AI expressions. ${localizedText(unavailable.instead, language) ?? ''}`.trim(), { code: 'not_found' });
    }

    const groups = expressionGroups(catalog);
    const keys = expressionKeys(wanted);
    for (const group of groups) {
      const item = group.items.find((entry) => entry.keys.some((key) => keys.includes(key)));
      if (!item) {
        continue;
      }

      const page = await this.pageOf(group.page, locale);
      return {
        name: item.label,
        group: group.id,
        entry: localizedDeep(item.entry, language),
        url: `${this.#pageUrl(manifest, group.page, locale)}${item.anchor ? `#${item.anchor}` : ''}`,
        markdownUrl: page?.markdown ?? `${manifest.site}/${language}/${group.page}.md`,
        source: publicUrl,
      };
    }

    const suggestions = closestSlugs(wanted, groups.flatMap((group) => group.items.map((item) => item.label)));
    throw new DocsError(`Unknown expression "${wanted}".`, { code: 'not_found', suggestions });
  }

  async skills() {
    const { manifest, publicUrl, data } = await this.#json('skills', '/.well-known/agent-skills/index.json');
    return {
      source: publicUrl,
      skills: (data.skills ?? []).map((skill) => ({ ...skill, fetchUrl: this.toFetchUrl(skill.url, manifest.site) })),
    };
  }

  async text(url) {
    return this.#request(url, 'text');
  }
}

export const slugify = (value) =>
  String(value)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const LOCALES = ['en', 'es', 'zh'];
const isLocalized = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0 && Object.keys(value).every((key) => LOCALES.includes(key));
const localizedText = (value, locale) => (isLocalized(value) ? (value[locale] ?? value.en) : value);
const localizedDeep = (value, locale) => {
  if (isLocalized(value)) {
    return value[locale] ?? value.en;
  }

  if (Array.isArray(value)) {
    return value.map((item) => localizedDeep(item, locale));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, localizedDeep(item, locale)]));
  }

  return value;
};

/* A name as people type it: "$json", "json", "$ifEmpty()", `$("My node")`, "$('X').all()" all find their entry. */
const normalizeExpression = (key) =>
  key
    .replace(/"/g, "'")
    .replace(/\([^()]*\)$/, '')
    .replace(/\([^()]*\)/g, '()')
    .trim();

const expressionKeys = (name) => {
  const bare = normalizeExpression(name);
  const withoutDollar = bare.replace(/^\$/, '');
  return [...new Set([bare, withoutDollar, `$${withoutDollar}`])].filter(Boolean);
};

/* The expression catalog flattened into the reference pages of the portal: one per editor group, plus JavaScript. */
const expressionGroups = (catalog) => [
  ...(catalog.api?.groups ?? []).map((group) => ({
    id: group.id,
    title: group.title,
    page: `expressions/reference/${group.id}`,
    items: group.entries.map((entry) => ({
      label: entry.name,
      signature: entry.signature,
      summary: entry.summary,
      anchor: entry.id,
      keys: [entry.name, entry.id, entry.signature].filter(Boolean).map(normalizeExpression),
      entry,
    })),
  })),
  ...(catalog.javascript?.groups ?? []).map((group) => ({
    id: `javascript.${group.id}`,
    title: group.title,
    page: 'expressions/reference/javascript-globals',
    items: group.members.map((member) => {
      const label = member.receiver ? `${member.receiver}.${member.name}` : member.name;
      return { label, signature: member.signature, summary: member.description, anchor: null, keys: [label, member.signature].filter(Boolean).map(normalizeExpression), entry: member };
    }),
  })),
];

const firstParagraph = (text = '') => text.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();

const editDistance = (left, right) => {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const above = previous[column];
      previous[column] = Math.min(previous[column] + 1, previous[column - 1] + 1, diagonal + (left[row - 1] === right[column - 1] ? 0 : 1));
      diagonal = above;
    }
  }

  return previous[right.length];
};

export const closestSlugs = (wanted, slugs, limit = 3) => {
  const needle = wanted.toLowerCase();
  const containing = slugs.filter((slug) => slug.includes(needle) || needle.includes(slug));
  const ranked = slugs
    .map((slug) => ({ slug, distance: editDistance(needle, slug) }))
    .filter((entry) => entry.distance <= Math.max(3, Math.floor(needle.length / 3)))
    .sort((left, right) => left.distance - right.distance)
    .map((entry) => entry.slug);

  return [...new Set([...containing, ...ranked])].slice(0, limit);
};
