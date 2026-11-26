/*
 * Lexical search over the catalog manifest: titles, slugs and descriptions of every page, folded for case and accents.
 * CJK text has no word boundaries, so Han/Kana/Hangul runs are indexed as character bigrams.
 */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

const fold = (value) =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export const tokenize = (value) => {
  const tokens = [];
  for (const run of fold(value).match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (!CJK.test(run)) {
      tokens.push(run);
      continue;
    }

    const chars = [...run];
    if (chars.length === 1) {
      tokens.push(run);
      continue;
    }

    for (let index = 0; index < chars.length - 1; index += 1) {
      tokens.push(chars[index] + chars[index + 1]);
    }
  }

  return tokens;
};

const FIELD_WEIGHTS = { title: 6, slug: 4, description: 2 };
const KIND_BOOST = { guide: 1.15, 'node-family': 1.05, 'api-group': 1, node: 1 };

const indexOf = new WeakMap();

const fieldsOf = (page) => {
  const cached = indexOf.get(page);
  if (cached) {
    return cached;
  }

  const fields = {
    title: new Set(tokenize(page.title)),
    slug: new Set(tokenize(page.slug.replace(/[/._-]+/g, ' '))),
    description: new Set(tokenize(page.description)),
    titleText: fold(page.title),
    slugText: fold(page.slug),
  };
  indexOf.set(page, fields);
  return fields;
};

const scoreToken = (token, field) => {
  if (field.has(token)) {
    return 1;
  }

  if (token.length < 3) {
    return 0;
  }

  for (const candidate of field) {
    if (candidate.startsWith(token)) {
      return 0.6;
    }
  }

  return 0;
};

/**
 * Ranks pages for `query`. Every query token must appear somewhere in the page (AND semantics), which keeps results
 * precise; if nothing matches all tokens, pages matching most of them are returned instead.
 */
export const searchPages = (pages, query, { locale, product, kind, limit = 10 } = {}) => {
  const tokens = [...new Set(tokenize(query))];
  if (!tokens.length) {
    return [];
  }

  const phrase = fold(query).trim();
  const candidates = pages.filter((page) => (!locale || page.locale === locale) && (!product || page.product === product) && (!kind || page.kind === kind));

  const scored = candidates.map((page) => {
    const fields = fieldsOf(page);
    let score = 0;
    let matched = 0;
    for (const token of tokens) {
      const perField = Object.entries(FIELD_WEIGHTS).map(([name, weight]) => scoreToken(token, fields[name]) * weight);
      const best = Math.max(...perField);
      if (best > 0) {
        matched += 1;
        score += best + perField.reduce((sum, value) => sum + value, 0) * 0.1;
      }
    }

    if (phrase.length > 2 && fields.titleText.includes(phrase)) {
      score += 8;
    }

    if (phrase.length > 2 && fields.slugText.includes(phrase)) {
      score += 6;
    }

    return { page, matched, score: score * (KIND_BOOST[page.kind] ?? 1) };
  });

  const complete = scored.filter((entry) => entry.matched === tokens.length);
  const pool = complete.length ? complete : scored.filter((entry) => entry.matched >= Math.ceil(tokens.length / 2));

  return pool
    .sort((left, right) => right.score - left.score || left.page.slug.localeCompare(right.page.slug))
    .slice(0, limit)
    .map(({ page, score }) => ({
      title: page.title,
      description: page.description,
      locale: page.locale,
      slug: page.slug,
      kind: page.kind,
      product: page.product,
      url: page.url,
      markdown: page.markdown,
      score: Math.round(score * 100) / 100,
    }));
};
