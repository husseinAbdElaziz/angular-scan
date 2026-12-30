#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_MCP_PORT } from '../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';
import { createAgentTools } from '../../angular-scan/src/lib/utils/agent-tools/agent-tools';
import { version } from '../package.json';
import { OUR_EXTENSION_IDS, toOrigin } from './origin';
import { listenForPages } from './pages';

const HELP = `
angular-scan-mcp: gives AI agents the angular-scan report of your running Angular app

Options:
  --port <number>   Port for the pages to connect to. Default: ${DEFAULT_MCP_PORT}
  --origin <url>    Allow a page that is not on localhost, like https://staging.example.com
                    You can use it more than once. With the Chrome extension you don't need it,
                    click "Allow this site" in the extension
  --extension-id <id>
                    Trust a fork of the angular-scan extension that has its own id
`.trim();

const NO_PAGE = `
No page is connected. To connect one:
1. Open the Angular app in the browser, in development mode.
2. Turn on the MCP option of angular-scan. In the lib: \`provideAngularScan({ mcp: true })\` or \`scan({ mcp: true })\`. In the extension: "Connect to MCP server" in the settings, with scanning on.
3. A page that is not on localhost: click "Allow this site" in the extension. With the lib, start this server with \`--origin <its url>\`.
`.trim();

/** The page and this server must use the same port, so tell the agent which one this is */
const portHint = (port: number): string =>
  `\n4. This server listens on port ${port}. angular-scan must use the same one: "Port" under "Connect to MCP server" in the extension settings, or \`mcp: { port: ${port} }\` in the lib.`;

const PAGE_PARAM = {
  type: 'string',
  description:
    'A part of the page address, like `4200` or `localhost:4200`. Only needed when more than one page is connected.',
};

const { values } = parseArgs({
  options: {
    port: { type: 'string' },
    origin: { type: 'string', multiple: true },
    'extension-id': { type: 'string', multiple: true },
    help: { type: 'boolean', short: 'h' },
  },
});

if (values.help) {
  console.log(HELP);
  process.exit(0);
}

const port = values.port === undefined ? DEFAULT_MCP_PORT : Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  fail(`--port needs a number from 1 to 65535, got "${values.port}"`);

const extraOrigins = (values.origin ?? []).map((value) => {
  return (
    toOrigin(value) ?? fail(`--origin needs a URL like https://staging.example.com, got "${value}"`)
  );
});

const extensionIds = [...OUR_EXTENSION_IDS, ...(values['extension-id'] ?? [])];
// Chrome makes the id from 32 letters, a to p
const badId = extensionIds.find((id) => !/^[a-p]{32}$/.test(id));
if (badId) fail(`--extension-id needs the 32 letters from chrome://extensions, got "${badId}"`);

const pages = listenForPages(port, {
  origins: extraOrigins,
  extensionIds,
  folders: projectFolders,
});
const server = new Server({ name: 'angular-scan', version }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, () => ({
  // The api is not used to list the tools
  tools: createAgentTools({ getReport: unused, reset: unused }, '').map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: {
      ...tool.inputSchema,
      properties: { ...tool.inputSchema.properties, page: PAGE_PARAM },
    },
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const args = params.arguments ?? {};
  const page = pages.find(typeof args.page === 'string' ? args.page : undefined);
  if (!page) return errorResult(pages.error() ?? notFound(args.page));
  const tool = createAgentTools(page.api, '').find(({ name }) => name === params.name);
  if (!tool) return errorResult(`There is no tool with the name ${params.name}`);
  try {
    const result = await tool.execute(args);
    return textResult({ page: page.origin, ...(result as object) });
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : String(error));
  }
});

/** Where the project can be: the folders that the agent has open, then the folder we started in */
async function projectFolders(): Promise<string[]> {
  const folders: string[] = [];
  if (server.getClientCapabilities()?.roots) {
    const { roots } = await server
      .listRoots(undefined, { timeout: 2000 })
      .catch(() => ({ roots: [] }));
    for (const root of roots) {
      try {
        folders.push(fileURLToPath(root.uri));
      } catch {
        // Not a folder on this computer
      }
    }
  }
  return [...folders, process.cwd()];
}

await server.connect(new StdioServerTransport());

// The agent is gone when stdin ends, but the open port keeps us alive
// The next session then can't take the port
process.stdin.once('end', stop).once('close', stop);
server.onclose = stop;

function stop(): never {
  pages.close();
  process.exit(0);
}

function notFound(filter: unknown): string {
  const origins = pages.origins();
  if (origins.length === 0) return NO_PAGE + portHint(port) + refusedHint();
  return `No connected page has "${String(filter)}" in its address. Connected: ${origins.join(', ')}`;
}

function refusedHint(): string {
  const refused = pages.refused();
  if (refused.length === 0) return '';
  // Any website can get into this list, so the agent gets no ready command for it
  return `\n\nThese sites tried to connect and were refused, because they are not on localhost: ${refused.join(', ')}. Any website can try this, so ask the user if one of them is the app. If yes: with the Chrome extension, click "Allow this site" in the extension. With the lib, start this server with \`--origin <its url>\`.`;
}

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

function errorResult(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

function unused(): never {
  throw new Error('No page');
}

// stdout is for the MCP messages, so errors go to stderr
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
