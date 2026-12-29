import type { Badge } from '../models/Badge';
import type { BrowserWindow } from '../models/BrowserWindow';
import { drawBadges } from './badge';
import { makeFakeContext, makeHost } from './canvas.fixtures';

const win = { innerWidth: 800, innerHeight: 600 } as BrowserWindow;

function draw(...badges: Badge[]) {
  const { ctx, texts } = makeFakeContext();
  drawBadges(ctx, badges, win);
  return texts;
}

describe('drawBadges', () => {
  afterEach(() => document.body.replaceChildren());

  it.each([
    { name: 'only the renders when nothing was wasted', width: 300, wasted: 0, expected: ['14'] },
    { name: 'the word "wasted" on a wide component', width: 300, wasted: 3, expected: ['14', '3 wasted'] },
    { name: 'only the numbers on a small component', width: 100, wasted: 3, expected: ['14', '3'] },
  ])('shows $name', ({ width, wasted, expected }) => {
    const texts = draw({ host: makeHost(50, 100, width, 40), renders: 14, wasted });
    expect(texts.map((t) => t.text)).toEqual(expected);
  });

  it('sits above the component, and goes inside at the top of the screen', () => {
    const [low] = draw({ host: makeHost(50, 100, 300, 40), renders: 1, wasted: 0 });
    expect(low.y).toBeLessThan(100);

    const [top] = draw({ host: makeHost(50, 0, 300, 40), renders: 1, wasted: 0 });
    expect(top.y).toBeGreaterThan(0);
  });

  it('puts the badges of a parent and its child side by side', () => {
    const [parent, child] = draw(
      { host: makeHost(50, 100, 300, 40), renders: 11, wasted: 0 },
      { host: makeHost(50, 100, 300, 40), renders: 22, wasted: 0 },
    );
    expect(child.y).toBe(parent.y);
    expect(child.x).toBeLessThan(parent.x - 12);
  });

  it('hides a badge that would land on another component', () => {
    const texts = draw(
      { host: makeHost(100, 100, 40, 20), renders: 11, wasted: 0 },
      { host: makeHost(142, 100, 10, 20), renders: 22, wasted: 0 },
    );
    expect(texts.map((t) => t.text)).toEqual(['11']);
  });

  it.each([
    { name: 'has no renders', make: () => makeHost(50, 100, 300, 40), renders: 0 },
    { name: 'has no size', make: () => makeHost(50, 100, 0, 0), renders: 1 },
    { name: 'is off the screen', make: () => makeHost(50, 900, 300, 40), renders: 1 },
    { name: 'left the page', make: () => document.createElement('div'), renders: 1 },
  ])('draws nothing when the component $name', ({ make, renders }) => {
    expect(draw({ host: make(), renders, wasted: 0 })).toEqual([]);
  });
});
