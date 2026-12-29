import type { WhyCount } from './messages';

const TEXT: Record<WhyCount['kind'], (name: string) => string> = {
  first: () => 'It was new on the page',
  input: (name) => `Input “${name}” changed`,
  field: (name) => `“${name}” changed`,
  unknown: () => 'Something outside it changed, for example in a service or an async pipe',
  'input-no-effect': (name) => `Wasted: input “${name}” got a new value, but the page is the same`,
  'not-on-push': () => 'Wasted: it is not OnPush, so Angular checks it every time',
  asked: () => 'Wasted: an event, a signal or markForCheck() asked for it, but nothing changed',
};

export function whyText({ kind, name }: WhyCount): string {
  return TEXT[kind](name ?? '');
}

/** Checks data from a saved file */
export function isWhyCount(value: unknown): value is WhyCount {
  const { kind, name, count } = (value ?? {}) as Partial<Record<keyof WhyCount, unknown>>;
  return (
    typeof kind === 'string' &&
    Object.hasOwn(TEXT, kind) &&
    typeof count === 'number' &&
    (name === undefined || typeof name === 'string')
  );
}
