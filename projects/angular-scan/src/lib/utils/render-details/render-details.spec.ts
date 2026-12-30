import { addRenderDetails } from './render-details';

describe('addRenderDetails', () => {
  it('starts from zero for a component that has no renders yet', () => {
    const details = addRenderDetails(undefined, {
      kind: 'render',
      newCopies: [],
      ms: 0.4,
      why: [{ kind: 'first' }],
    });
    expect(details).toEqual({
      newCopies: [],
      ms: 0.4,
      wastedMs: 0,
      why: [{ kind: 'first', count: 1 }],
    });
  });

  it('adds the time to `wastedMs` only for a wasted render', () => {
    const first = addRenderDetails(undefined, { kind: 'render', newCopies: [], ms: 1, why: [] });
    const second = addRenderDetails(first, { kind: 'unnecessary', newCopies: [], ms: 2, why: [] });
    expect(second).toMatchObject({ ms: 3, wastedMs: 2 });
  });

  it('keeps each new copy once, and counts the same reason together', () => {
    const update = {
      kind: 'unnecessary' as const,
      newCopies: ['List.items'],
      ms: 0,
      why: [{ kind: 'input-no-effect' as const, name: 'items' }],
    };
    const details = addRenderDetails(addRenderDetails(undefined, update), update);
    expect(details.newCopies).toEqual(['List.items']);
    expect(details.why).toEqual([{ kind: 'input-no-effect', name: 'items', count: 2 }]);
  });
});
