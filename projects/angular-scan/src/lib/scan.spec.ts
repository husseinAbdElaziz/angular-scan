import { ApplicationRef, ChangeDetectorRef, Component, createComponent, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { BrowserWindow } from './models/BrowserWindow';
import { makeFakeContext, makeHost } from './overlay/canvas.fixtures';
import { scan } from './scan';
import type { AgentApi } from './utils/agent-tools/agent-tools';

type WindowWithNg = BrowserWindow & { ng?: unknown };

@Component({ selector: 'scan-never-changes', template: '<b>hello</b>' })
class NeverChanges {}

describe('scan', () => {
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

  it.each([
    {
      label: 'enabled is false',
      options: { enabled: false } as const,
    },
  ])('returns a no-op teardown when $label', ({ options }) => {
    const teardown = scan(options);
    expect(typeof teardown).toBe('function');
    expect(() => teardown()).not.toThrow();
  });

  it('warns and returns a no-op when window.ng is absent', () => {
    delete (window as WindowWithNg).ng;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const teardown = scan();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[angular-scan]'));
    expect(() => teardown()).not.toThrow();
    warn.mockRestore();
  });

  it('does not warn when enabled is false', () => {
    delete (window as WindowWithNg).ng;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    scan({ enabled: false });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  describe('when window.ng is available', () => {
    let teardown: () => void;

    beforeEach(() => {
      (window as WindowWithNg).ng = {
        ɵsetProfiler: vi.fn().mockReturnValue(vi.fn()),
        getHostElement: vi.fn().mockReturnValue(null),
        getComponent: vi.fn().mockReturnValue(null),
        getRootComponents: vi.fn().mockReturnValue([]),
        getOwningComponent: vi.fn().mockReturnValue(null),
        getDirectives: vi.fn().mockReturnValue([]),
      };
    });

    afterEach(() => teardown?.());

    it('returns a callable teardown function', () => {
      teardown = scan();
      expect(typeof teardown).toBe('function');
      expect(() => teardown()).not.toThrow();
    });

    it('appends a canvas overlay to the body', () => {
      teardown = scan();
      expect(document.body.querySelector('canvas')).not.toBeNull();
    });

    it('teardown removes the canvas from the body', () => {
      teardown = scan();
      expect(document.body.querySelector('canvas')).not.toBeNull();
      teardown();
      expect(document.body.querySelector('canvas')).toBeNull();
    });
  });

  it('shows the renders and the wasted renders on a real component', async () => {
    const { ctx, texts } = makeFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as null);
    const appRef = TestBed.inject(ApplicationRef);
    const host = makeHost(50, 100, 300, 40);
    const ref = createComponent(NeverChanges, {
      hostElement: host,
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    appRef.attachView(ref.hostView);
    appRef.tick();
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
    const stop = scan();
    // Angular asks for frames too. The first one is from the overlay
    const drawFrame = requestFrame.mock.calls[0][0];

    for (let i = 0; i < 3; i++) {
      ref.injector.get(ChangeDetectorRef).markForCheck();
      appRef.tick();
      await Promise.resolve();
    }
    drawFrame(0);

    expect(texts.map((t) => t.text)).toEqual(['3', '3 wasted']);
    stop();
    ref.destroy();
    host.remove();
    vi.restoreAllMocks();
  });

  it('gives the same numbers to AI agents', async () => {
    const agent = () => (window as BrowserWindow & { __ANGULAR_SCAN__?: AgentApi }).__ANGULAR_SCAN__;
    const appRef = TestBed.inject(ApplicationRef);
    const host = document.body.appendChild(document.createElement('div'));
    const ref = createComponent(NeverChanges, {
      hostElement: host,
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    appRef.attachView(ref.hostView);
    appRef.tick();
    const stop = scan();

    for (let i = 0; i < 3; i++) {
      ref.injector.get(ChangeDetectorRef).markForCheck();
      appRef.tick();
      await Promise.resolve();
    }

    expect(agent()?.getReport()).toEqual({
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
    agent()?.reset();
    expect(agent()?.getReport()).toMatchObject({ runs: 0, triggers: [], components: [] });
    stop();
    expect(agent()).toBeUndefined();
    ref.destroy();
    host.remove();
  });
});
