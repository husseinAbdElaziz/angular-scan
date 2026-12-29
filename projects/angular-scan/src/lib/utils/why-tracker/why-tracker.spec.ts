import {
  ApplicationRef,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ComponentRef,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  input,
  Input,
  signal,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createTickProfiler } from '../create-tick-profiler/create-tick-profiler';
import { getNgDebugApi } from '../ng-debug/ng-debug';
import { createWhyTracker, type WhyTracker } from './why-tracker';

const { OnPush, Default } = ChangeDetectionStrategy;

@Injectable({ providedIn: 'root' })
class Store {
  readonly user = signal('Ann');
  plain = 1;
  private readonly secret = { value: 'a' };
  getSecret = () => this.secret.value;
  setSecret = (value: string) => (this.secret.value = value);
}

@Component({ selector: 'why-row', template: '{{ text() }}', changeDetection: OnPush })
class Row {
  readonly text = input('', { alias: 'label' });
  readonly items = input<number[]>([]);
}

@Component({ selector: 'why-old', template: '{{ text }}', changeDetection: Default })
class OldStyle {
  @Input() text = '';
}

@Component({
  template: `
    <i>{{ count() }}</i>
    <why-row [label]="text()" [items]="items()" />
    <why-old [text]="text()" />
    @if (extra()) {
      <why-row label="new" />
    }
  `,
  imports: [Row, OldStyle],
  changeDetection: OnPush,
})
class Page {
  readonly count = signal(0);
  readonly text = signal('a');
  readonly items = signal([1]);
  readonly extra = signal(false);
}

@Component({
  template: '{{ store.user() }} {{ store.plain }} {{ store.getSecret() }}',
  changeDetection: Default,
})
class UsesStore {
  readonly store = inject(Store);
}

describe('createWhyTracker', () => {
  let why: WhyTracker;
  let answers: string[];
  let stop: () => void;

  beforeEach(() => {
    why = createWhyTracker();
    answers = [];
    stop = createTickProfiler({
      ng: getNgDebugApi()!,
      body: document.body,
      onUpdates: (updates) => {
        why.clear();
        for (const { instance, kind } of updates) {
          const name = instance.constructor.name.replace('_', '');
          for (const reason of why.explain(instance, kind === 'render')) {
            answers.push([name, reason.kind, reason.name].filter(Boolean).join(' '));
          }
        }
      },
    });
  });

  afterEach(() => stop());

  function mount<T>(type: Type<T>): ComponentRef<T> {
    const hostElement = document.body.appendChild(document.createElement('div'));
    const environmentInjector = TestBed.inject(EnvironmentInjector);
    const ref = createComponent(type, { environmentInjector, hostElement });
    TestBed.inject(ApplicationRef).attachView(ref.hostView);
    TestBed.tick();
    return ref;
  }

  function tick(change: () => void): string[] {
    answers = [];
    change();
    TestBed.tick();
    return answers;
  }

  it('says that a component is new', () => {
    mount(UsesStore);
    expect(answers).toEqual(['UsesStore first']);
  });

  it('names the own field that changed, and why the child was checked for nothing', () => {
    const { instance } = mount(Page);
    expect(tick(() => instance.count.set(1))).toEqual(['Page field count', 'OldStyle not-on-push']);
  });

  it('names the inputs that changed, by the name in the class', () => {
    const { instance } = mount(Page);
    expect(tick(() => instance.text.set('b'))).toEqual([
      'Page field text',
      'Row input text',
      'OldStyle input text',
    ]);
  });

  it('says when a new input value changed nothing on the page', () => {
    const { instance } = mount(Page);
    expect(tick(() => instance.items.set([1]))).toContain('Row input-no-effect items');
  });

  it('says when something asked for the check, but nothing changed', () => {
    const ref = mount(Page);
    const answer = tick(() => ref.injector.get(ChangeDetectorRef).markForCheck());
    expect(answer).toContain('Page asked');
  });

  it('knows new components from old ones', () => {
    const { instance } = mount(Page);
    const answer = tick(() => instance.extra.set(true));
    expect(answer).toContain('Page field extra');
    expect(answer).toContain('Row first');
  });

  it('names the field of a service', () => {
    const ref = mount(UsesStore);
    const { store } = ref.instance;
    expect(tick(() => store.user.set('Bob'))).toEqual(['UsesStore field store.user']);
    const answer = tick(() => {
      store.plain = 2;
      ref.injector.get(ChangeDetectorRef).markForCheck();
    });
    expect(answer).toEqual(['UsesStore field store.plain']);
  });

  it('says it does not know, when the change is hidden', () => {
    const ref = mount(UsesStore);
    const answer = tick(() => {
      ref.instance.store.setSecret('b');
      ref.injector.get(ChangeDetectorRef).markForCheck();
    });
    expect(answer).toEqual(['UsesStore unknown']);
  });

  it('knows components that were there before the scan', () => {
    const { instance } = mount(UsesStore);
    why = createWhyTracker();
    why.remember(instance);
    expect(tick(() => instance.store.user.set('Eve'))).toEqual(['UsesStore field store.user']);
  });
});
