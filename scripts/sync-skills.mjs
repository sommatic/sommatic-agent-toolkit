/*
 * Copies the agent skills published by the docs portal (/.well-known/agent-skills/index.json) into every plugin of
 * this repo, checking each SKILL.md against the sha256 digest of the index, together with the files it points to
 * (references/*.md, listed by the portal's /.well-known/skills/index.json), and records what was copied in
 * plugins/skills.lock.json. The portal is the source of truth: edit skills there, then run this script.
 *
 * Usage: node scripts/sync-skills.mjs [--base-url http://localhost:4610] [--check]
 *   --check  fails if the vendored skills differ from the portal, without writing anything.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DocsClient, DEFAULT_BASE_URL } from '../cli/src/docs/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_SKILL_DIRS = ['plugins/claude/skills', 'plugins/codex/skills', 'plugins/cursor/skills'];
const LOCK = join(ROOT, 'plugins/skills.lock.json');

const { values } = parseArgs({ options: { 'base-url': { type: 'string' }, check: { type: 'boolean', default: false } } });
const baseUrl = values['base-url'] ?? process.env.SOMMATIC_DOCS_URL ?? DEFAULT_BASE_URL;
const docs = new DocsClient({ baseUrl, cacheTtlMs: 0 });

const sha256 = (content) => `sha256:${createHash('sha256').update(content).digest('hex')}`;

const { skills, source } = await docs.skills();
const unsupported = skills.filter((skill) => skill.type !== 'skill-md');
if (unsupported.length) {
  throw new Error(`Unsupported skill types in ${source}: ${unsupported.map((skill) => `${skill.name} (${skill.type})`).join(', ')}`);
}

/* The v0.2.0 index lists one file per skill; the legacy index lists every file of the skill, references included. */
const legacy = JSON.parse(await docs.text(new URL('/.well-known/skills/index.json', baseUrl).href));
const filesOf = (name) => (legacy.skills ?? []).find((skill) => skill.name === name)?.files ?? ['SKILL.md'];

const downloaded = [];
for (const skill of skills) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(skill.name)) {
    throw new Error(`Refusing skill with unsafe name "${skill.name}".`);
  }

  const content = await docs.text(skill.fetchUrl);
  const digest = sha256(content);
  if (skill.digest && skill.digest !== digest) {
    throw new Error(`Digest mismatch for ${skill.name}: index says ${skill.digest}, file is ${digest}.`);
  }

  const files = [{ path: 'SKILL.md', content }];
  for (const path of filesOf(skill.name).filter((file) => file !== 'SKILL.md')) {
    if (!/^[a-z0-9][a-z0-9./-]*\.md$/.test(path) || path.includes('..')) {
      throw new Error(`Refusing file "${path}" of ${skill.name}.`);
    }
    files.push({ path, content: await docs.text(new URL(path, skill.fetchUrl).href) });
  }

  downloaded.push({ name: skill.name, description: skill.description, url: skill.url, digest, files });
}

const lock = `${JSON.stringify(
  {
    source,
    skills: downloaded.map(({ files, ...entry }) => ({
      ...entry,
      files: files.map((file) => ({ path: file.path, digest: sha256(file.content) })),
    })),
  },
  null,
  2,
)}\n`;

if (values.check) {
  let drift = [];
  for (const directory of PLUGIN_SKILL_DIRS) {
    for (const skill of downloaded) {
      for (const file of skill.files) {
        const path = join(ROOT, directory, skill.name, file.path);
        const current = await readFile(path, 'utf8').catch(() => null);
        if (current !== file.content) {
          drift.push(path);
        }
      }
    }

    const present = await readdir(join(ROOT, directory)).catch(() => []);
    drift = drift.concat(present.filter((name) => !downloaded.some((skill) => skill.name === name)).map((name) => join(directory, name)));
  }

  if (drift.length) {
    console.error(`Skills out of date (run npm run sync:skills):\n${drift.map((path) => `  ${path}`).join('\n')}`);
    process.exit(1);
  }

  console.log(`Skills up to date with ${source} (${downloaded.length}).`);
  process.exit(0);
}

for (const directory of PLUGIN_SKILL_DIRS) {
  await rm(join(ROOT, directory), { recursive: true, force: true });
  for (const skill of downloaded) {
    for (const file of skill.files) {
      const path = join(ROOT, directory, skill.name, file.path);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.content);
    }
  }
}

await writeFile(LOCK, lock);
console.log(`Synced ${downloaded.length} skills from ${source} into ${PLUGIN_SKILL_DIRS.join(', ')}.`);
