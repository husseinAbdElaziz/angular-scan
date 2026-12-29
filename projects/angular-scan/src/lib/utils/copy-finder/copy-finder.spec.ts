import { signal } from '@angular/core';
import { createCopyFinder } from './copy-finder';

class Point {
  constructor(readonly x: number) {}
}

describe('createCopyFinder', () => {
  describe('isCopy', () => {
    it.each([
      ['an array', [1, 'a', null], [1, 'a', null]],
      ['an array of objects', [{ id: 1 }], [{ id: 1 }]],
      ['a nested object', { page: 1, sort: { by: 'name' } }, { page: 1, sort: { by: 'name' } }],
      ['a date', new Date(5), new Date(5)],
    ])('is true for %s with the same content', (_, old, value) => {
      expect(createCopyFinder().isCopy(old, value)).toBe(true);
    });

    it.each([
      ['a changed item', [1, 2], [1, 3]],
      ['a longer array', [1], [1, 2]],
      ['another key', { a: undefined }, { b: undefined }],
      ['another date', new Date(5), new Date(6)],
      ['a class instance, it can hide state', new Point(1), new Point(1)],
      ['a function', () => 1, () => 1],
      ['a first value', undefined, []],
      ['a text', 'a', 'b'],
    ])('is false for %s', (_, old, value) => {
      expect(createCopyFinder().isCopy(old, value)).toBe(false);
    });

    it('gives up on very big data, until the next tick', () => {
      const finder = createCopyFinder();
      const big = Array.from({ length: 20_000 }, (_, id) => ({ id }));
      expect(finder.isCopy(big, structuredClone(big))).toBe(false);
      expect(finder.isCopy([1], [1])).toBe(false);
      finder.clear();
      expect(finder.isCopy([1], [1])).toBe(true);
    });

    it('does not hang on an object that points to itself', () => {
      const loop = () => {
        const value: Record<string, unknown> = {};
        return Object.assign(value, { self: value });
      };
      expect(createCopyFinder().isCopy(loop(), loop())).toBe(false);
    });
  });

  it('finds the first component after the sender that got the value', () => {
    class Parent {
      constructor(readonly rows: unknown) {}
    }
    class List {
      readonly items = signal<unknown>(null);
    }
    const copy = [1];
    const [parent, list] = [new Parent(copy), new List()];
    list.items.set(copy);

    const finder = createCopyFinder();
    const checked = () => [parent, list];
    expect(finder.receiver(copy, parent, checked)).toEqual({ instance: list, name: 'List.items' });
    expect(finder.receiver(copy, list, checked)).toBeUndefined();
  });
});
