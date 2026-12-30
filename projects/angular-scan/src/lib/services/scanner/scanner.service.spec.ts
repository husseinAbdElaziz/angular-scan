import { ApplicationRef, ChangeDetectorRef, Component, createComponent, EnvironmentInjector, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { BrowserWindow } from '../../models/BrowserWindow';
import { OverlayService } from '../../overlay/overlay.service';
import { ScanConfigService } from '../scan-config/scan-config.service';
import { ANGULAR_SCAN_OPTIONS, WINDOW } from '../../tokens';
import { ComponentTracker } from '../component-tracker/component-tracker';
import { ScannerService } from './scanner.service';
import type { AgentApi } from '../../utils/agent-tools/agent-tools';

type WindowWithNg = BrowserWindow & { ng?: unknown };

function setup(
  options: Record<string, unknown> = {},
  win: BrowserWindow | null = window,
) {
  TestBed.configureTestingModule({
    providers: [
      { provide: ANGULAR_SCAN_OPTIONS, useValue: options },
      { provide: WINDOW, useValue: win },
    ],
  });
  return TestBed.inject(ScannerService);
}

@Component({ selector: 'scan-never-changes', template: '<b>hello</b>' })
class NeverChanges {}

@Component({ selector: 'scan-label', template: '{{ text() }}' })
class Label {
  readonly text = input('');
}

@Component({
  selector: 'scan-counter',
  imports: [Label],
  template: `<button (click)="count.set(count() + 1)">+</button><scan-label [text]="'' + count()" />`,
})
class Counter {
  readonly count = signal(0);
}

describe('ScannerService', () => {
  let originalNg: unknown;

  beforeEach(() => {
    originalNg = (window as WindowWithNg).ng;
  });

  afterEach(() => {
    if (originalNg === undefined) {
      delete (window as WindowWithNg).ng;
    } else {
      (window as WindowWithNg).ng = originalNg;
    }
  });

  describe('setToolbar', () => {
    it('stores the toolbar instance and host without throwing', () => {
      const svc = setup();
      const host = document.createElement('angular-scan-toolbar');
      expect(() => svc.setToolbar({}, host)).not.toThrow();
    });
  });

  describe('initialize', () => {
    it('is a no-op when WINDOW is null (SSR)', () => {
      const svc = setup({}, null);
      delete (window as WindowWithNg).ng;
      expect(() => svc.initialize()).not.toThrow();
    });

    it('starts with scanning disabled when options.enabled is false', () => {
      setup({ enabled: false });
      expect(TestBed.inject(ScanConfigService).enabled()).toBe(false);
    });

    it('warns when the Angular debug API (window.ng) is absent', () => {
      const svc = setup();
      delete (window as WindowWithNg).ng;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      svc.initialize();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('[angular-scan]'));
      warn.mockRestore();
    });

    it('warns when options.enabled is false but window.ng is absent', () => {
      const svc = setup({ enabled: false });
      delete (window as WindowWithNg).ng;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      svc.initialize();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('[angular-scan]'));
      warn.mockRestore();
    });
  });

  describe('ngOnDestroy', () => {
    it('calls overlay.destroy()', () => {
      const svc = setup();
      const overlay = TestBed.inject(OverlayService);
      const spy = vi.spyOn(overlay, 'destroy');
      svc.ngOnDestroy();
      expect(spy).toHaveBeenCalledOnce();
    });

    it('can be called multiple times without throwing', () => {
      const svc = setup();
      expect(() => { svc.ngOnDestroy(); svc.ngOnDestroy(); }).not.toThrow();
    });
  });

  describe('with a real component', () => {
    it('counts every wasted render when badges are on', () => {
      const svc = setup();
      const appRef = TestBed.inject(ApplicationRef);
      const host = document.body.appendChild(document.createElement('div'));
      const ref = createComponent(NeverChanges, {
        hostElement: host,
        environmentInjector: TestBed.inject(EnvironmentInjector),
      });
      appRef.attachView(ref.hostView);
      appRef.tick();
      svc.initialize();

      for (let i = 0; i < 6; i++) {
        ref.injector.get(ChangeDetectorRef).markForCheck();
        appRef.tick();
      }

      // The scanner saves the updates of a tick in the next tick, so the last one is still waiting
      const { totalRenders, totalUnnecessary } = TestBed.inject(ComponentTracker);
      expect(totalRenders()).toBe(5);
      expect(totalUnnecessary()).toBe(5);
      ref.destroy();
      host.remove();
    });

    it('gives the report to AI agents until it is destroyed', () => {
      const agent = () =>
        (window as BrowserWindow & { __ANGULAR_SCAN__?: AgentApi }).__ANGULAR_SCAN__;
      const svc = setup();
      const appRef = TestBed.inject(ApplicationRef);
      const host = document.body.appendChild(document.createElement('div'));
      const ref = createComponent(NeverChanges, {
        hostElement: host,
        environmentInjector: TestBed.inject(EnvironmentInjector),
      });
      appRef.attachView(ref.hostView);
      appRef.tick();
      svc.initialize();

      for (let i = 0; i < 3; i++) {
        ref.injector.get(ChangeDetectorRef).markForCheck();
        appRef.tick();
      }

      // The report doesn't wait for the next tick, so all 3 are here
      const report = agent()?.getReport();
      expect(report).toEqual({
        source: 'lib',
        renders: 3,
        wasted: 3,
        ms: expect.any(Number),
        wastedMs: expect.any(Number),
        runs: 3,
        triggers: [{ name: 'unknown', runs: 3, ms: expect.any(Number), renders: 3, wasted: 3 }],
        components: [
          {
            name: 'NeverChanges',
            selector: 'scan-never-changes',
            onPush: true,
            parents: [],
            copies: 1,
            renders: 3,
            wasted: 3,
            ms: expect.any(Number),
            wastedMs: expect.any(Number),
            newCopies: [],
            why: [{ kind: 'asked', count: 3 }],
          },
        ],
      });
      // Angular did real work for it, so the time can't be zero
      expect(report?.components[0].ms).toBeGreaterThan(0);
      expect(report?.components[0].wastedMs).toBe(report?.components[0].ms);
      agent()?.reset();
      expect(agent()?.getReport().components).toEqual([]);

      // A tick that still waits when the reset comes must not come back after it
      ref.injector.get(ChangeDetectorRef).markForCheck();
      appRef.tick();
      svc.reset();
      ref.injector.get(ChangeDetectorRef).markForCheck();
      appRef.tick();
      expect(agent()?.getReport()).toMatchObject({
        renders: 1,
        runs: 1,
        components: [{ name: 'NeverChanges', renders: 1 }],
      });
      svc.ngOnDestroy();
      expect(agent()).toBeUndefined();
      ref.destroy();
      host.remove();
    });

    it('tells agents what started a run, why a component rendered and who its parent is', () => {
      const agent = () =>
        (window as BrowserWindow & { __ANGULAR_SCAN__?: AgentApi }).__ANGULAR_SCAN__;
      const svc = setup();
      const appRef = TestBed.inject(ApplicationRef);
      const host = document.body.appendChild(document.createElement('div'));
      const ref = createComponent(Counter, {
        hostElement: host,
        environmentInjector: TestBed.inject(EnvironmentInjector),
      });
      appRef.attachView(ref.hostView);
      appRef.tick();
      svc.initialize();

      host.querySelector('button')?.click();
      appRef.tick();

      const report = agent()?.getReport();
      expect(report?.triggers).toContainEqual({
        name: 'click on <button> in Counter',
        runs: 1,
        ms: expect.any(Number),
        renders: 2,
        wasted: 0,
      });
      expect(report?.components.find((c) => c.name === 'Counter')).toMatchObject({
        selector: 'scan-counter',
        parents: [],
        why: [{ kind: 'field', name: 'count', count: 1 }],
      });
      expect(report?.components.find((c) => c.name === 'Label')).toMatchObject({
        selector: 'scan-label',
        parents: ['Counter'],
        why: [{ kind: 'input', name: 'text', count: 1 }],
      });
      svc.ngOnDestroy();
      ref.destroy();
      host.remove();
    });
  });
});
