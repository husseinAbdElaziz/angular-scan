import { TestBed } from '@angular/core/testing';
import type { BrowserWindow } from '../models/BrowserWindow';
import { ComponentTracker } from '../services/component-tracker/component-tracker';
import { ScanConfigService } from '../services/scan-config/scan-config.service';
import { ANGULAR_SCAN_OPTIONS, WINDOW } from '../tokens';
import { makeFakeContext, makeHost } from './canvas.fixtures';
import { OverlayService } from './overlay.service';

describe('OverlayService badges', () => {
  let svc: OverlayService;
  let tracker: ComponentTracker;
  let host: HTMLElement;
  let nextFrame: () => string[];

  beforeEach(() => {
    const { ctx, texts } = makeFakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as null);

    let frame: FrameRequestCallback = () => {};
    const win = {
      innerWidth: 800,
      innerHeight: 600,
      performance: { now: () => 0 },
      requestAnimationFrame: (callback: FrameRequestCallback) => {
        frame = callback;
        return 1;
      },
      cancelAnimationFrame: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as BrowserWindow;
    nextFrame = () => {
      texts.length = 0;
      frame(0);
      return texts.map((t) => t.text);
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ANGULAR_SCAN_OPTIONS, useValue: {} },
        { provide: WINDOW, useValue: win },
      ],
    });
    svc = TestBed.inject(OverlayService);
    tracker = TestBed.inject(ComponentTracker);
    svc.initialize();

    host = makeHost(50, 100, 300, 40);
    const instance = {};
    tracker.recordRender(instance, host, 'render');
    tracker.recordRender(instance, host, 'unnecessary');
    tracker.snapshotTrackedComponents();
  });

  afterEach(() => {
    svc.destroy();
    host.remove();
    vi.restoreAllMocks();
  });

  it('shows the renders and the wasted renders of a component', () => {
    expect(nextFrame()).toEqual(['2', '1 wasted']);
  });

  it('does not change the component', () => {
    nextFrame();
    expect(host.childNodes).toHaveLength(0);
    expect(host.getAttribute('style')).toBeNull();
  });

  it('hides and shows the badges as soon as the setting changes', () => {
    const { showBadges } = TestBed.inject(ScanConfigService);
    showBadges.set(false);
    expect(nextFrame()).toEqual([]);
    showBadges.set(true);
    expect(nextFrame()).toEqual(['2', '1 wasted']);
  });

  it('removes the badges after a reset', () => {
    tracker.reset();
    expect(nextFrame()).toEqual([]);
  });

  it('destroy removes the canvas', () => {
    expect(document.body.querySelector('canvas')).not.toBeNull();
    svc.destroy();
    expect(document.body.querySelector('canvas')).toBeNull();
  });
});
