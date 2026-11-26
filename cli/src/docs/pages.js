/*
 * Turns what a person or an agent types into a page reference: a full URL (HTML or `.md`, any origin), a path
 * (`/es/nodes/flow.if/`) or a bare slug (`workflows`, read in the requested or default locale).
 */
export const resolvePageRef = (ref, manifest, { locale } = {}) => {
  const raw = String(ref ?? '').trim();
  if (!raw) {
    return null;
  }

  let path = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      path = new URL(raw).pathname;
    } catch {
      return null;
    }
  }

  path = path.split(/[?#]/)[0];
  const segments = path
    .replace(/\.md$/i, '')
    .split('/')
    .filter(Boolean);

  if (segments.at(-1) === 'index') {
    segments.pop();
  }

  let pageLocale = locale ?? manifest.defaultLocale;
  if (segments.length && manifest.locales.includes(segments[0])) {
    pageLocale = segments.shift();
  }

  if (!segments.length) {
    return null;
  }

  return { locale: pageLocale, slug: segments.join('/') };
};
