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
    }));
    expect(groupComponents(cards)).toEqual([
      { name: 'Card', copies: 2, renders: 8, wasted: 3, newCopies: ['List.items'] },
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
