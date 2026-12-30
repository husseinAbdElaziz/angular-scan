import { makeNgDebugApi } from '../ng-debug/ng-debug.fixtures';
import { readComponentFacts } from './component-facts';

/** A component class with the data that Angular's compiler adds to it */
function makeComponent(selectors: unknown, onPush = false): object {
  class Item {
    static ɵcmp = { selectors, onPush };
  }
  return new Item();
}

function factsOf(component: object, parents: (object | null)[] = [null]) {
  const hosts: Element[] = parents.map(() => document.createElement('div'));
  const ng = makeNgDebugApi({
    getComponent: () => component,
    getOwningComponent: (host) => parents[hosts.indexOf(host)],
  });
  return readComponentFacts(ng, hosts);
}

describe('readComponentFacts', () => {
  it.each([
    [[['app-item']], 'app-item'],
    [[['button', 'appSave', '']], 'button[appSave]'],
    [[['', 'appCard', '']], '[appCard]'],
    [[['input', 'type', 'text']], 'input[type="text"]'],
    [[['app-item', 8, 'big']], 'app-item'],
    [[['app-item'], ['app-row']], 'app-item'],
  ])('reads the selector %j as %s', (selectors, expected) => {
    expect(factsOf(makeComponent(selectors)).selector).toBe(expected);
  });

  it.each([true, false])('says if the component is OnPush: %s', (onPush) => {
    expect(factsOf(makeComponent([['app-item']], onPush)).onPush).toBe(onPush);
  });

  it('lists each parent once, with the name people know', () => {
    class _App {}
    class List {}
    const app = new _App();
    const facts = factsOf(makeComponent([['app-item']]), [app, app, new List()]);
    expect(facts.parents).toEqual(['App', 'List']);
  });

  it('has no parents for the root component', () => {
    expect(factsOf(makeComponent([['app-root']])).parents).toEqual([]);
  });

  it('gives only the parents when the element is not a component any more', () => {
    const ng = makeNgDebugApi({ getComponent: () => null });
    expect(readComponentFacts(ng, [document.createElement('div')])).toEqual({ parents: [] });
  });

  it('does not throw when Angular throws for a host that left the page', () => {
    const ng = makeNgDebugApi({
      getComponent: () => {
        throw new Error('gone');
      },
    });
    expect(readComponentFacts(ng, [document.createElement('div')])).toEqual({ parents: [] });
  });
});
