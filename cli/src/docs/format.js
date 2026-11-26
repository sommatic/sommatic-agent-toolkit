/*
 * Plain-text renderings shared by the CLI and the MCP server. Every rendering names the docs URL it comes from.
 */
const json = (value) => JSON.stringify(value, null, 2);

export const formatSearchResults = (query, results) => {
  if (!results.length) {
    return `No pages match "${query}".`;
  }

  const lines = results.map((result, index) => `${index + 1}. ${result.title} [${result.locale}, ${result.kind}]\n   ${result.description}\n   Page: ${result.url}\n   Markdown: ${result.markdown}`);
  return `Results for "${query}":\n\n${lines.join('\n\n')}`;
};

export const formatNodeList = ({ total, nodes, source }) => {
  const lines = nodes.map((node) => `- ${node.slug} (${node.status}) ${node.name}: ${node.summary}\n  ${node.url}`);
  return `${total} nodes\n\n${lines.join('\n')}\n\nSource: ${source}`;
};

export const formatCommands = ({ total, commands, url, source }) => {
  const lines = commands.map((command) => `- ${command.label} (${command.kind}, ${command.id})${command.isPriority ? ' [priority]' : ''}\n  ${command.description}`);
  return `${total} Command Center commands\n\n${lines.join('\n')}\n\nDocs: ${url}\nSource: ${source}`;
};

export const formatExpressionList = ({ total, groups, source }) => {
  const blocks = groups.map(
    (group) => `${group.title} (${group.id})\n${group.url}\n${group.items.map((item) => `- ${item.signature ?? item.name}${item.summary ? `: ${item.summary}` : ''}`).join('\n')}`,
  );
  return `${total} expression names\n\n${blocks.join('\n\n')}\n\nSource: ${source}`;
};

const describeSchema = (schema) => {
  if (!schema) {
    return 'any';
  }

  if (schema.enum) {
    return schema.enum.map((value) => JSON.stringify(value)).join(' | ');
  }

  if (schema.type === 'array') {
    return `${describeSchema(schema.items)}[]`;
  }

  return schema.type ?? (schema.$ref ? schema.$ref.split('/').at(-1) : 'object');
};

export const formatEndpoint = ({ method, path, servers, security, operation, url, source }) => {
  const sections = [`${method} ${path}`];
  if (operation.summary) {
    sections.push(operation.summary);
  }

  const facts = [
    operation.tags?.length ? `Tags: ${operation.tags.join(', ')}` : null,
    servers.length ? `Server: ${servers.map((server) => server.url).join(', ')}` : null,
    `Auth: ${security.length ? security.map((requirement) => Object.keys(requirement).join(' + ')).join(' or ') : 'none'}`,
    `Docs: ${url}`,
  ].filter(Boolean);
  sections.push(facts.join('\n'));

  if (operation.description) {
    sections.push(operation.description.trim());
  }

  if (operation.parameters?.length) {
    const rows = operation.parameters.map(
      (parameter) => `- ${parameter.name} (${parameter.in}${parameter.required ? ', required' : ''}): ${describeSchema(parameter.schema)}${parameter.description ? ` - ${parameter.description}` : ''}`,
    );
    sections.push(`Parameters:\n${rows.join('\n')}`);
  }

  if (operation.requestBody?.content) {
    const bodies = Object.entries(operation.requestBody.content).map(([type, media]) => `${type}:\n${json(media.schema ?? {})}`);
    sections.push(`Request body${operation.requestBody.required ? ' (required)' : ''}:\n${bodies.join('\n')}`);
  }

  if (operation.responses) {
    const rows = Object.entries(operation.responses).map(([status, response]) => `- ${status}: ${response.description ?? ''}`.trimEnd());
    sections.push(`Responses:\n${rows.join('\n')}`);
  }

  sections.push(`Source: ${source}`);
  return sections.join('\n\n');
};
