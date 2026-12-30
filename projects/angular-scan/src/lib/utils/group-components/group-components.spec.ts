import { makeComponentStats } from '../../services/component-tracker/component-tracker.fixtures';
import { groupComponents } from './group-components';

function stats(componentName: string, totalRenders: number, unnecessaryRenders: number) {
  return makeComponentStats({ componentName, totalRenders, unnecessaryRenders });
}

describe('groupComponents', () => {
  it('shows all copies of a component as one row', () => {
    const cards = [stats('Card', 5, 2), stats('Card', 3, 1)].map((card) => ({
      ...card,
      newCopies: ['List.items'],
      ms: 2,
      wastedMs: 0.5,
      why: [{ kind: 'input' as const, name: 'items', count: 2 }],
    }));
    expect(groupComponents(cards)).toEqual([
      {
        name: 'Card',
        copies: 2,
        renders: 8,
        wasted: 3,
        ms: 4,
        wastedMs: 1,
        newCopies: ['List.items'],
        why: [{ kind: 'input', name: 'items', count: 4 }],
        hosts: cards.map((card) => card.hostElement),
      },
    ]);
  });

  it('puts the most wasted first, then the most rendered', () => {
    const groups = groupComponents([stats('Calm', 1, 0), stats('Busy', 9, 0), stats('Bad', 4, 4)]);
    expect(groups.map((g) => g.name)).toEqual(['Bad', 'Busy', 'Calm']);
  });

  it.each([
    ['_App', 'App'],
    ['_private', '_private'],
    ['App', 'App'],
  ])('shows %s as %s', (name, expected) => {
    expect(groupComponents([stats(name, 1, 0)])[0].name).toBe(expected);
  });
});
