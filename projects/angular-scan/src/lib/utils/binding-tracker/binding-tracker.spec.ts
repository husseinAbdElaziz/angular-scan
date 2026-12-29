import {
  ApplicationRef,
  ChangeDetectorRef,
  Component,
  ComponentRef,
  createComponent,
  Directive,
  EnvironmentInjector,
  inject,
  input,
  signal,
  Type,
  ViewContainerRef,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PendingUpdate } from '../../models/PendingUpdate';
import { createTickProfiler } from '../create-tick-profiler/create-tick-profiler';
import { getNgDebugApi } from '../ng-debug/ng-debug';
import { createBindingTracker } from './binding-tracker';

@Component({ selector: 'scan-label', template: '{{ text() }}' })
class Label {
  readonly text = input('');
}

@Component({ selector: 'scan-static', template: '<b>hello</b>' })
class Static {}

@Component({
  selector: 'scan-input',
  template: '<scan-label [text]="value()" />',
  imports: [Label],
})
class PassesInput {
  readonly value = signal('a');
}

@Component({ template: '<input [value]="value()" />' })
class SetsDomProperty {
  readonly value = signal('a');
}

@Component({
  template: `
    @for (row of [1, 2]; track row) {
      @if (row === 2) {
        <scan-label [text]="value()" />
      }
    }
  `,
  imports: [Label],
})
class PassesInputInsideBlocks {
  readonly value = signal('a');
}

@Component({ template: '<scan-label [text]="value()" />', imports: [Label] })
class InjectsViewContainer {
  readonly container = inject(ViewContainerRef);
  readonly value = signal('a');
}

@Component({
  selector: 'scan-mounts',
  template: '@if (show()) {<div><scan-static /></div>}',
  imports: [Static],
})
class MountsStatic {
  readonly show = signal(false);
}

@Component({ template: '@if (value(); as name) {<i>{{ name }}</i>}' })
class StringAlias {
  readonly value = signal('a');
}

interface Item {
  id: number;
}

@Component({ selector: 'scan-list', template: '@for (item of items(); track item.id) {<b>{{ item.id }}</b>}' })
class List {
  readonly items = input<Item[]>([]);
}

@Component({ selector: 'scan-middle', template: '<scan-list [items]="rows()" />', imports: [List] })
class Middle {
  readonly rows = input<Item[]>([]);
}

@Component({
  template: '<i>{{ text() }}</i><scan-middle [rows]="data()" />',
  imports: [Middle],
})
class SendsData {
  readonly text = signal('a');
  readonly data = signal<Item[]>([{ id: 1 }, { id: 2 }]);
}

@Component({ selector: 'scan-form', template: '<input [value]="user().name" />' })
class Form {
  readonly user = input.required<{ name: string }>();
}

@Component({ template: '<scan-form [user]="data()" />', imports: [Form] })
class SendsUser {
  readonly data = signal({ name: 'a' });
}

@Directive({ selector: '[scanTip]' })
class Tip {
  readonly scanTip = input<object>();
}

@Component({ template: '<b [scanTip]="data()"></b>', imports: [Tip] })
class SendsToDirective {
  readonly data = signal({ side: 'left' });
}

describe('binding tracker with real Angular components', () => {
  let updates: PendingUpdate[];
  let appRef: ApplicationRef;
  let cleanups: (() => void)[];

  beforeEach(() => {
    appRef = TestBed.inject(ApplicationRef);
    updates = [];
    cleanups = [
      createTickProfiler({
        ng: getNgDebugApi()!,
        body: document.body,
        onUpdates: (list) => updates.push(...list),
      }),
    ];
  });

  afterEach(() => cleanups.forEach((cleanup) => cleanup()));

  function mount<T>(type: Type<T>): ComponentRef<T> {
    const ref = createComponent(type, { environmentInjector: TestBed.inject(EnvironmentInjector) });
    document.body.appendChild(ref.location.nativeElement);
    appRef.attachView(ref.hostView);
    cleanups.push(() => {
      ref.destroy();
      ref.location.nativeElement.remove();
    });
    appRef.tick();
    return ref;
  }

  /** Runs one tick and returns the kind of each checked component, by class */
  function tick(): Map<unknown, string> {
    updates = [];
    appRef.tick();
    return new Map(updates.map((u) => [u.instance.constructor, u.kind]));
  }

  it.each([
    ['passes a new input to a child', PassesInput],
    ['sets a new DOM property', SetsDomProperty],
    ['passes a new input inside @for and @if', PassesInputInsideBlocks],
    ['injects ViewContainerRef and passes a new input', InjectsViewContainer],
  ])('is a render when the component %s, and unnecessary when nothing changed', (_, type) => {
    const ref = mount<{ value: { set(value: string): void } }>(type);

    ref.instance.value.set('b');
    expect(tick().get(type)).toBe('render');

    ref.injector.get(ChangeDetectorRef).markForCheck();
    expect(tick().get(type)).toBe('unnecessary');
  });

  describe('new copies of the same data', () => {
    /** Runs one tick and returns "kind, copies" of each checked component */
    function tickCopies(): Record<string, string> {
      tick();
      return Object.fromEntries(
        updates.map((u) => [
          u.instance.constructor.name.replace('_', ''),
          [u.kind, ...u.newCopies].join(', '),
        ]),
      );
    }

    it('are wasted, and only the component that made the copy gets the hint', () => {
      const ref = mount(SendsData);
      ref.instance.data.set([{ id: 1 }, { id: 2 }]);
      expect(tickCopies()).toEqual({
        SendsData: 'unnecessary, Middle.rows',
        Middle: 'unnecessary',
        List: 'unnecessary',
      });
    });

    it('give the hint also when the same render had real work', () => {
      const ref = mount(SendsData);
      ref.instance.text.set('b');
      ref.instance.data.set([{ id: 1 }, { id: 2 }]);
      expect(tickCopies()).toMatchObject({ SendsData: 'render, Middle.rows', Middle: 'unnecessary' });
    });

    it('are real work when the content changed', () => {
      const ref = mount(SendsData);
      ref.instance.data.set([{ id: 1 }, { id: 3 }]);
      expect(tickCopies()).toEqual({ SendsData: 'render', Middle: 'render', List: 'render' });
    });

    it('are real work after a push into the old array', () => {
      const ref = mount(SendsData);
      const items = ref.instance.data();
      items.push({ id: 3 });
      ref.instance.data.set([...items]);
      expect(tickCopies()).toEqual({ SendsData: 'render', Middle: 'render', List: 'render' });
    });

    it('are real work when only the value of an <input> changed', () => {
      const ref = mount(SendsUser);
      const user = ref.instance.data();
      user.name = 'b';
      ref.instance.data.set({ ...user });
      expect(tickCopies()).toEqual({ SendsUser: 'render', Form: 'render' });
    });

    it('give a hint without a name when a directive gets the copy', () => {
      const ref = mount(SendsToDirective);
      ref.instance.data.set({ side: 'left' });
      expect(tickCopies()).toEqual({
        SendsToDirective: 'unnecessary, a directive or element',
      });
    });
  });

  it('is a render the first time a component without bindings shows up', () => {
    const ref = mount(MountsStatic);
    ref.instance.show.set(true);
    expect(tick().get(Static)).toBe('render');
  });

  it('does not break when the @if alias is a string', () => {
    const ref = mount(StringAlias);
    ref.instance.value.set('b');
    expect(tick().get(StringAlias)).toBe('render');
    expect(ref.location.nativeElement.textContent).toBe('b');
  });
});

describe('createBindingTracker', () => {
  it('says "no new values" when Angular internals are not there', () => {
    const host = Object.assign(document.createElement('div'), {
      __ngContext__: { lView: [['unknown shape']], nodeIndex: 0 },
    });
    const tracker = createBindingTracker({ getHostElement: () => host });
    const instance = { __ngContext__: 1 };
    tracker.beforeUpdate(instance);
    expect(tracker.check(instance, host, new Set())).toEqual({ didWork: false, newCopies: [] });
  });
});
