import {
  DEFAULT_MCP_PORT,
  isPort,
} from '../../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';

// What the extension saves for the MCP server. On this computer only:
// a yes or a port from one machine should not move to another one
const SITES_KEY = 'mcpSites';
const PORT_KEY = 'mcpPort';

/** Sites that are not on this computer, and the user allowed them to talk to the MCP server */
export async function getMcpSites(): Promise<string[]> {
  const result = await chrome.storage.local.get(SITES_KEY);
  return Array.isArray(result[SITES_KEY]) ? (result[SITES_KEY] as string[]) : [];
}

export async function allowMcpSite(origin: string): Promise<void> {
  const sites = await getMcpSites();
  if (!sites.includes(origin)) await chrome.storage.local.set({ [SITES_KEY]: [...sites, origin] });
}

/** One port for all sites, the server runs once on this computer */
export async function getMcpPort(): Promise<number> {
  const result = await chrome.storage.local.get(PORT_KEY);
  return isPort(result[PORT_KEY]) ? result[PORT_KEY] : DEFAULT_MCP_PORT;
}

export async function setMcpPort(port: number): Promise<void> {
  if (isPort(port)) await chrome.storage.local.set({ [PORT_KEY]: port });
}
