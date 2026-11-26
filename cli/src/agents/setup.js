/*
 * `sommatic agent setup`: finds the coding agents installed on this machine and plans how to connect each one to the
 * Sommatic AI docs. Claude Code gets the plugin (skills + MCP), Codex and Cursor get the docs MCP server, and with no
 * agent found the skills are installed through `npx skills add`. Planning never writes anything; `applyPlan` does.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, copyFileSync, statSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { homedir } from 'node:os';

export const MARKETPLACE_REPO = 'sommatic/sommatic-agent-toolkit';
export const MARKETPLACE_NAME = 'sommatic';
export const PLUGIN_NAME = 'sommatic';
export const MCP_SERVER_NAME = 'sommatic-docs';
export const DEFAULT_MCP_URL = 'https://docs.sommatic.ai/mcp';
export const AGENTS = ['claude', 'codex', 'cursor', 'skills'];

export const createSystem = ({ env = process.env, home = homedir(), platform = process.platform, run } = {}) => ({
  env,
  home,
  platform,
  exists: (path) => existsSync(path),
  read: (path) => readFileSync(path, 'utf8'),
  write: (path, content) => {
    mkdirSync(dirname(path), { recursive: true });
    const temporary = `${path}.sommatic-tmp`;
    writeFileSync(temporary, content);
    renameSync(temporary, path);
  },
  backup: (path) => {
    const target = `${path}.bak`;
    copyFileSync(path, target);
    return target;
  },
  which: (name) => which(name, env, platform),
  run:
    run ??
    ((command, args, { capture = false } = {}) => {
      const result = spawnSync(command, args, { encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', shell: platform === 'win32' });
      return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error?.message };
    }),
});

const which = (name, env, platform) => {
  const extensions = platform === 'win32' ? (env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
  for (const directory of (env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = join(directory, `${name}${extension}`);
      try {
        if (statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        continue;
      }
    }
  }

  return null;
};

const codexHome = (system) => system.env.CODEX_HOME || join(system.home, '.codex');

export const detectAgents = (system) => {
  const claudeBin = system.which('claude');
  const codexBin = system.which('codex');
  const cursorBin = system.which('cursor-agent') ?? system.which('cursor');
  const cursorDir = join(system.home, '.cursor');

  return {
    claude: { found: Boolean(claudeBin), binary: claudeBin },
    codex: { found: Boolean(codexBin) || system.exists(codexHome(system)), binary: codexBin, configDir: codexHome(system) },
    cursor: { found: Boolean(cursorBin) || system.exists(cursorDir), binary: cursorBin, configDir: cursorDir },
  };
};

const readJson = (system, path) => {
  try {
    return JSON.parse(system.read(path));
  } catch {
    return null;
  }
};

const runJson = (system, binary, args) => {
  const result = system.run(binary, args, { capture: true });
  if (result.status !== 0) {
    return null;
  }

  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
};

const planClaude = (system, detected) => {
  const actions = [];
  const marketplaces = runJson(system, detected.binary, ['plugin', 'marketplace', 'list', '--json']) ?? [];
  const hasMarketplace = marketplaces.some((entry) => entry?.name === MARKETPLACE_NAME);
  actions.push({
    agent: 'claude',
    kind: 'command',
    summary: `Add the ${MARKETPLACE_NAME} plugin marketplace (${MARKETPLACE_REPO}) to Claude Code`,
    command: [detected.binary, 'plugin', 'marketplace', 'add', MARKETPLACE_REPO],
    display: `claude plugin marketplace add ${MARKETPLACE_REPO}`,
    touches: [join(system.home, '.claude', 'plugins', 'known_marketplaces.json'), join(system.home, '.claude', 'settings.json')],
    skip: hasMarketplace ? 'marketplace already added' : null,
  });

  const plugins = runJson(system, detected.binary, ['plugin', 'list', '--json']) ?? [];
  const pluginId = `${PLUGIN_NAME}@${MARKETPLACE_NAME}`;
  const installed = plugins.some((entry) => entry?.id === pluginId || (entry?.name === PLUGIN_NAME && entry?.marketplace === MARKETPLACE_NAME));
  actions.push({
    agent: 'claude',
    kind: 'command',
    summary: 'Install the sommatic plugin (docs skills + docs MCP server) for your user',
    command: [detected.binary, 'plugin', 'install', pluginId],
    display: `claude plugin install ${pluginId}`,
    touches: [join(system.home, '.claude', 'settings.json'), join(system.home, '.claude', 'plugins')],
    skip: installed ? 'plugin already installed' : null,
  });

  return actions;
};

const CODEX_TABLE = new RegExp(`^\\s*\\[\\s*mcp_servers\\.(?:"${MCP_SERVER_NAME}"|${MCP_SERVER_NAME})\\s*\\]`, 'm');

const planCodex = (system, detected, mcpUrl) => {
  const configPath = join(detected.configDir, 'config.toml');
  const current = system.exists(configPath) ? system.read(configPath) : '';
  const configured = CODEX_TABLE.test(current);
  const block = `[mcp_servers.${MCP_SERVER_NAME}]\nurl = "${mcpUrl}"\n`;

  if (detected.binary) {
    return [
      {
        agent: 'codex',
        kind: 'command',
        summary: `Register the Sommatic AI docs MCP server in Codex (${configPath})`,
        command: [detected.binary, 'mcp', 'add', MCP_SERVER_NAME, '--url', mcpUrl],
        display: `codex mcp add ${MCP_SERVER_NAME} --url ${mcpUrl}`,
        touches: [configPath],
        preview: block,
        skip: configured ? `${MCP_SERVER_NAME} already in ${configPath}` : null,
      },
    ];
  }

  const separator = current && !current.endsWith('\n') ? '\n\n' : current ? '\n' : '';
  return [
    {
      agent: 'codex',
      kind: 'edit-file',
      summary: `Add the Sommatic AI docs MCP server to ${configPath}`,
      file: configPath,
      createsFile: !current,
      preview: block,
      content: `${current}${separator}${block}`,
      touches: [configPath],
      skip: configured ? `${MCP_SERVER_NAME} already in ${configPath}` : null,
    },
  ];
};

const planCursor = (system, detected, mcpUrl) => {
  const configPath = join(detected.configDir, 'mcp.json');
  const exists = system.exists(configPath);
  const current = exists ? readJson(system, configPath) : {};
  if (current === null || typeof current !== 'object' || Array.isArray(current)) {
    return [
      {
        agent: 'cursor',
        kind: 'edit-file',
        summary: `Add the Sommatic AI docs MCP server to ${configPath}`,
        file: configPath,
        touches: [configPath],
        skip: `${configPath} is not valid JSON; fix it or add "${MCP_SERVER_NAME}": { "url": "${mcpUrl}" } under mcpServers by hand`,
      },
    ];
  }

  const entry = { url: mcpUrl };
  const previous = current.mcpServers?.[MCP_SERVER_NAME];
  const next = { ...current, mcpServers: { ...(current.mcpServers ?? {}), [MCP_SERVER_NAME]: entry } };
  return [
    {
      agent: 'cursor',
      kind: 'edit-file',
      summary: `${previous ? 'Update' : 'Add'} the Sommatic AI docs MCP server in ${configPath}`,
      file: configPath,
      createsFile: !exists,
      backup: exists,
      preview: `${previous ? `- "${MCP_SERVER_NAME}": ${JSON.stringify(previous)}\n` : ''}+ "${MCP_SERVER_NAME}": ${JSON.stringify(entry)}   (under "mcpServers")\n`,
      content: `${JSON.stringify(next, null, 2)}\n`,
      touches: [configPath],
      skip: previous?.url === mcpUrl && Object.keys(previous).length === 1 ? `${MCP_SERVER_NAME} already in ${configPath}` : null,
    },
  ];
};

const planSkills = (system, docsUrl, { yes }) => {
  const npx = system.which('npx') ?? 'npx';
  const args = ['skills', 'add', docsUrl, ...(yes ? ['--yes'] : [])];
  return [
    {
      agent: 'skills',
      kind: 'command',
      summary: `Install the Sommatic AI skills with the skills CLI (from ${docsUrl}/.well-known/agent-skills/)`,
      command: [npx, ...args],
      display: `npx ${args.join(' ')}`,
      touches: ['the skills folder of each agent the skills CLI finds (for example ~/.claude/skills, ~/.agents/skills)'],
      skip: null,
    },
  ];
};

export const planSetup = (system, { agents, mcpUrl = DEFAULT_MCP_URL, docsUrl, yes = false } = {}) => {
  const detected = detectAgents(system);
  const wanted = agents?.length ? agents : ['claude', 'codex', 'cursor'].filter((agent) => detected[agent].found);
  const actions = [];
  const notes = [];

  for (const agent of wanted) {
    if (agent === 'skills') {
      actions.push(...planSkills(system, docsUrl, { yes }));
      continue;
    }

    const found = detected[agent];
    if (!found.found) {
      notes.push(`${agent}: not found on this machine, skipped.`);
      continue;
    }

    if (agent === 'claude') {
      actions.push(...planClaude(system, found));
    }

    if (agent === 'codex') {
      actions.push(...planCodex(system, found, mcpUrl));
    }

    if (agent === 'cursor') {
      actions.push(...planCursor(system, found, mcpUrl));
    }
  }

  if (!actions.length && !agents?.length) {
    notes.push('No Claude Code, Codex or Cursor installation found: falling back to the skills CLI.');
    actions.push(...planSkills(system, docsUrl, { yes }));
  }

  return { detected, actions, notes };
};

export const formatPlan = ({ actions, notes }) => {
  const lines = [];
  const pending = actions.filter((action) => !action.skip);
  for (const note of notes) {
    lines.push(note);
  }

  if (notes.length) {
    lines.push('');
  }

  if (!pending.length) {
    lines.push('Nothing to change: everything is already set up.');
  }

  for (const action of actions) {
    lines.push(`${action.skip ? '[skip]' : '[ ]   '} ${action.agent}: ${action.summary}`);
    if (action.skip) {
      lines.push(`       ${action.skip}`);
      continue;
    }

    if (action.display) {
      lines.push(`       runs: ${action.display}`);
    }

    if (action.file) {
      lines.push(`       ${action.createsFile ? 'creates' : 'edits'}: ${action.file}${action.backup ? ` (backup at ${action.file}.bak)` : ''}`);
    } else {
      lines.push(`       may change: ${action.touches.join(', ')}`);
    }

    if (action.preview) {
      lines.push(...action.preview.trimEnd().split('\n').map((line) => `       | ${line}`));
    }
  }

  return lines.join('\n');
};

export const applyPlan = (system, { actions }, { capture = false } = {}) =>
  actions.map((action) => {
    if (action.skip) {
      return { agent: action.agent, summary: action.summary, status: 'skipped', reason: action.skip };
    }

    if (action.kind === 'edit-file') {
      try {
        const backup = action.backup ? system.backup(action.file) : null;
        system.write(action.file, action.content);
        return { agent: action.agent, summary: action.summary, status: 'done', file: action.file, backup };
      } catch (error) {
        return { agent: action.agent, summary: action.summary, status: 'failed', error: error.message };
      }
    }

    const [command, ...args] = action.command;
    const result = system.run(command, args, { capture });
    if (result.status !== 0) {
      return { agent: action.agent, summary: action.summary, status: 'failed', command: action.display, error: (result.error ?? result.stderr ?? '').trim() || `exit code ${result.status}` };
    }

    return { agent: action.agent, summary: action.summary, status: 'done', command: action.display };
  });
