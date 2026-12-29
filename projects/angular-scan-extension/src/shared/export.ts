import type { ComponentReport } from './messages';

export function saveJson(tabId: number, report: ComponentReport[]): void {
  const payload = { generatedAt: new Date().toISOString(), tabId, report };
  download('json', JSON.stringify(payload, null, 2), 'application/json');
}

export function saveCsv(report: ComponentReport[]): void {
  const headers = ['id', 'name', 'renders', 'wasted', 'rps5s', 'rpsPeak', 'sourceFile', 'sourceLine', 'newCopies'];
  const lines = [headers.join(',')];
  for (const r of report) {
    lines.push(
      [
        r.id,
        csvEscape(r.name),
        r.renders,
        r.wasted,
        r.rps5s,
        r.rpsPeak,
        csvEscape(r.sourceLocation?.file ?? ''),
        r.sourceLocation?.line ?? '',
        csvEscape(r.newCopies.join('; ')),
      ].join(','),
    );
  }
  download('csv', lines.join('\n'), 'text/csv');
}

function csvEscape(value: string): string {
  if (!value) return '';
  // Excel runs a cell that starts with =, +, - or @ as a formula
  // A tab before it keeps it as text
  const safe = /^[=+\-@]/.test(value) ? `\t${value}` : value;
  if (/[",\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function download(extension: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `angular-scan-report-${Date.now()}.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
