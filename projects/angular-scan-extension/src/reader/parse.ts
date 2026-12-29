import type { ComponentReport, SourceLocation } from '@shared/messages';
import { isWhyCount } from '@shared/why';

export interface LoadedReport {
  origin: 'file' | 'live';
  label: string;
  generatedAt?: string;
  rows: ComponentReport[];
}

/**
 * Reads a saved report, JSON or CSV. The formats are in `shared/export.ts`
 * Throws when the file is not valid
 */
export function parseReportFile(name: string, text: string): LoadedReport {
  const trimmed = text.trim();
  const looksJson = /\.json$/i.test(name) || trimmed.startsWith('{') || trimmed.startsWith('[');
  const parsed = looksJson ? parseJson(trimmed) : parseCsv(trimmed);
  return { origin: 'file', label: name, generatedAt: parsed.generatedAt, rows: parsed.rows };
}

function parseJson(text: string): { rows: ComponentReport[]; generatedAt?: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Not valid JSON.');
  }
  // Our files have { generatedAt, report: [...] }, but a plain array works too
  const envelope = data as { report?: unknown; generatedAt?: unknown };
  const rawRows = Array.isArray(data) ? data : envelope?.report;
  if (!Array.isArray(rawRows)) throw new Error('JSON has no "report" array.');
  const generatedAt = typeof envelope?.generatedAt === 'string' ? envelope.generatedAt : undefined;
  return { rows: rawRows.map(coerceRow), generatedAt };
}

function coerceRow(raw: unknown, i: number): ComponentReport {
  const r = (raw ?? {}) as Record<string, unknown>;
  const loc = r.sourceLocation as SourceLocation | null | undefined;
  return {
    id: str(r.id) || `r${i}`,
    name: str(r.name) || 'Unknown',
    renders: num(r.renders),
    wasted: num(r.wasted),
    // Files from older versions don't have it
    newCopies: Array.isArray(r.newCopies) ? r.newCopies.map(str) : [],
    why: Array.isArray(r.why) ? r.why.filter(isWhyCount) : [],
    rps5s: num(r.rps5s),
    rpsPeak: num(r.rpsPeak),
    sourceLocation: loc?.file
      ? { file: String(loc.file), ...optLine(loc.line), ...optCol(loc.column) }
      : null,
  };
}

function parseCsv(text: string): { rows: ComponentReport[]; generatedAt?: string } {
  const records = parseCsvRecords(text);
  if (records.length < 2) throw new Error('CSV has no data rows.');
  const header = records[0].map((h) => h.trim());
  const col = (name: string) => header.indexOf(name);
  const ci = {
    id: col('id'),
    name: col('name'),
    renders: col('renders'),
    wasted: col('wasted'),
    rps5s: col('rps5s'),
    rpsPeak: col('rpsPeak'),
    sourceFile: col('sourceFile'),
    sourceLine: col('sourceLine'),
    newCopies: col('newCopies'),
  };
  if (ci.name === -1) throw new Error('CSV missing a "name" column.');

  const rows: ComponentReport[] = [];
  for (let i = 1; i < records.length; i++) {
    const f = records[i];
    if (f.length === 1 && f[0] === '') continue; // Empty line
    const file = deTab(at(f, ci.sourceFile));
    const line = Number(at(f, ci.sourceLine));
    rows.push({
      id: at(f, ci.id) || `r${i}`,
      name: deTab(at(f, ci.name)) || 'Unknown',
      renders: num(at(f, ci.renders)),
      wasted: num(at(f, ci.wasted)),
      newCopies: deTab(at(f, ci.newCopies)).split('; ').filter(Boolean),
      // Only JSON files have the reasons
      why: [],
      rps5s: num(at(f, ci.rps5s)),
      rpsPeak: num(at(f, ci.rpsPeak)),
      sourceLocation: file
        ? { file, ...(Number.isFinite(line) && line > 0 ? { line } : {}) }
        : null,
    });
  }
  return { rows };
}

/** Fields can be in quotes, with commas, new lines and "" inside */
function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      record.push(field);
      records.push(record);
      field = '';
      record = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}
function num(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
}
function at(arr: string[], i: number): string {
  return i >= 0 && i < arr.length ? arr[i] : '';
}
// `saveCsv` adds a tab before =, +, - and @, so remove it here
function deTab(v: string): string {
  return v.startsWith('\t') ? v.slice(1) : v;
}
function optLine(line: unknown): { line?: number } {
  return typeof line === 'number' ? { line } : {};
}
function optCol(column: unknown): { column?: number } {
  return typeof column === 'number' ? { column } : {};
}
