import { DEFAULT_MCP_PORT } from '../../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';

export interface ScanOptions {
  enabled: boolean;
  showOverlay: boolean;
  showBadges: boolean;
  showHeatmap: boolean;
  flashDurationMs: number;
  log: boolean;
  /** Connect to `angular-scan-mcp` on this computer, so an AI agent can read the report */
  mcp: boolean;
  /** The port of `angular-scan-mcp`. One value for all sites */
  mcpPort: number;
}

export const DEFAULT_OPTIONS: ScanOptions = {
  enabled: false,
  showOverlay: true,
  showBadges: true,
  showHeatmap: false,
  flashDurationMs: 500,
  log: false,
  mcp: false,
  mcpPort: DEFAULT_MCP_PORT,
};

export interface TickSummary {
  tickId: number;
  checked: number;
  rendered: number;
  unnecessary: number;
  durationMs: number;
}

export interface DetectionState {
  mode: 'yes' | 'prod' | 'no' | 'unknown';
  angularVersion?: string;
}

export const STORAGE_KEYS = {
  origin: (host: string) => `origin:${host}`,
  defaults: 'defaults',
} as const;
