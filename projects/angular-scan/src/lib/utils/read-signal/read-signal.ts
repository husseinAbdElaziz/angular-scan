/** Reads a signal without calling it, so nothing starts to depend on it. Other values come back as they are */
export function readSignal(field: unknown): unknown {
  if (typeof field !== 'function') return field;
  const key = Object.getOwnPropertySymbols(field).find((s) => s.description === 'SIGNAL');
  return key && (field as unknown as Record<symbol, { value?: unknown }>)[key].value;
}
