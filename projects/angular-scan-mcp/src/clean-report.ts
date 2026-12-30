import type {
  ScanReport,
  ScanReportComponent,
  ScanTrigger,
} from '../../angular-scan/src/lib/models/ScanReport';
import type { WhyCount } from '../../angular-scan/src/lib/utils/why-tracker/why-tracker';

// The report comes from a web page and the agent reads it as text
// So keep only the fields we know, and cut what is too long
const MAX_TEXT = 200;
const MAX_PATH = 500;
const MAX_COMPONENTS = 2000;
const MAX_TRIGGERS = 200;
const MAX_ITEMS = 50;

type Fields = Record<string, unknown>;

/** Returns a safe copy of the report, or null if it is not a report */
export function cleanReport(value: unknown): ScanReport | null {
  if (!isObject(value) || !Array.isArray(value.components)) return null;
  return {
    source: value.source === 'extension' ? 'extension' : 'lib',
    ...(value.paused === true && { paused: true }),
    renders: number(value.renders),
    wasted: number(value.wasted),
    ms: number(value.ms),
    wastedMs: number(value.wastedMs),
    runs: number(value.runs),
    triggers: list(value.triggers, MAX_TRIGGERS).filter(isObject).map(cleanTrigger),
    components: list(value.components, MAX_COMPONENTS).filter(isObject).map(cleanComponent),
  };
}

function cleanTrigger(trigger: Fields): ScanTrigger {
  return {
    name: text(trigger.name),
    runs: number(trigger.runs),
    ms: number(trigger.ms),
    renders: number(trigger.renders),
    wasted: number(trigger.wasted),
  };
}

function cleanComponent(component: Fields): ScanReportComponent {
  const clean: ScanReportComponent = {
    name: text(component.name),
    copies: number(component.copies),
    renders: number(component.renders),
    wasted: number(component.wasted),
    ms: number(component.ms),
    wastedMs: number(component.wastedMs),
    newCopies: texts(component.newCopies),
    why: list(component.why, MAX_ITEMS).filter(isObject).map(cleanWhy),
    parents: texts(component.parents),
  };
  if (typeof component.selector === 'string') clean.selector = text(component.selector);
  if (typeof component.onPush === 'boolean') clean.onPush = component.onPush;
  if (isObject(component.source)) {
    const { file, line, column } = component.source;
    clean.source = {
      ...(typeof file === 'string' && { file: text(file, MAX_PATH) }),
      ...(typeof line === 'number' && { line: number(line) }),
      ...(typeof column === 'number' && { column: number(column) }),
    };
  }
  return clean;
}

function cleanWhy(why: Fields): WhyCount {
  return {
    // The agent only reads the kind, so any short text is fine here
    kind: text(why.kind) as WhyCount['kind'],
    ...(typeof why.name === 'string' && { name: text(why.name) }),
    count: number(why.count),
  };
}

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** One line of text. A new line could look like a new instruction to the agent */
function text(value: unknown, max = MAX_TEXT): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, max);
}

function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

function texts(value: unknown): string[] {
  return list(value, MAX_ITEMS).map((item) => text(item));
}
