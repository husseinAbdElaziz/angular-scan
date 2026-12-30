import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ComponentTracker } from '../services/component-tracker/component-tracker';
import { ScanConfigService } from '../services/scan-config/scan-config.service';
import { ScannerService } from '../services/scanner/scanner.service';
import { ANGULAR_SCAN_OPTIONS } from '../tokens';
import { ToolbarComponent } from './toolbar.component';

function clickAction(fixture: ComponentFixture<ToolbarComponent>, action: string): void {
  const button = (fixture.nativeElement as HTMLElement).querySelector(
    `[data-toolbar-action="${action}"]`,
  );
  button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

describe('ToolbarComponent', () => {
  let fixture: ComponentFixture<ToolbarComponent>;
  let component: ToolbarComponent;
  let tracker: ComponentTracker;
  let config: ScanConfigService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToolbarComponent],
      providers: [{ provide: ANGULAR_SCAN_OPTIONS, useValue: {} }],
    }).compileComponents();

    fixture = TestBed.createComponent(ToolbarComponent);
    component = fixture.componentInstance;
    tracker = TestBed.inject(ComponentTracker);
    config = TestBed.inject(ScanConfigService);
    clickAction(fixture, 'toggle-open');
    fixture.detectChanges();
  });

  it('creates the component', () => {
    expect(component).toBeTruthy();
  });

  function textOf(selector: string): string {
    const el = (fixture.nativeElement as HTMLElement).querySelector(selector);
    return el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  it('shows only a short status when it is small', () => {
    const text = () => {
      fixture.detectChanges();
      return textOf('.toolbar');
    };
    clickAction(fixture, 'toggle-open');
    expect(text()).toBe('No renders yet');
    tracker.recordRender({}, document.createElement('div'), 'unnecessary');
    expect(text()).toBe('100% wasted');
    config.enabled.set(false);
    expect(text()).toBe('Scanning is off');
  });

  describe('summary', () => {
    it('shows how many renders were wasted', () => {
      const host = document.createElement('div');
      for (let i = 0; i < 3; i++) tracker.recordRender({}, host, 'render');
      tracker.recordRender({}, host, 'unnecessary');
      fixture.detectChanges();
      expect(textOf('.toolbar__summary')).toBe(
        '25% of renders were wasted 3 needed1 wasted (nothing changed)',
      );
    });

    it('does not round a few wasted renders down to 0%', () => {
      const host = document.createElement('div');
      for (let i = 0; i < 300; i++) tracker.recordRender({}, host, 'render');
      tracker.recordRender({}, host, 'unnecessary');
      fixture.detectChanges();
      expect(textOf('.toolbar__percent')).toBe('<1%');
    });

    it('says what to do when there are no renders, and when scanning is off', () => {
      expect(textOf('.toolbar__summary')).toBe('No renders yet. Click around in your app.');
      config.enabled.set(false);
      fixture.detectChanges();
      expect(textOf('.toolbar__summary')).toBe('Scanning is off.');
    });
  });

  it('lists the components, most wasted first, with one row for all copies', () => {
    class Card {}
    class Menu {}
    const hosts = [0, 1, 2].map(() => document.body.appendChild(document.createElement('div')));
    tracker.recordRender(new Card(), hosts[0], 'render');
    tracker.recordRender(new Card(), hosts[1], 'render');
    tracker.recordRender(new Menu(), hosts[2], 'unnecessary', ['Card.items']);
    tracker.snapshotTrackedComponents();
    clickAction(fixture, 'toggle-expanded');
    fixture.detectChanges();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.toolbar__component');
    expect([...rows].map((row) => row.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Menu 1 wasted of 1 New copy, same data: Card.items',
      'Card×2 0 wasted of 2',
    ]);
    hosts.forEach((host) => host.remove());
  });

  describe('panel toggles', () => {
    it('toggles the expanded signal', () => {
      expect(component['expanded']()).toBe(false);
      clickAction(fixture, 'toggle-expanded');
      expect(component['expanded']()).toBe(true);
      clickAction(fixture, 'toggle-expanded');
      expect(component['expanded']()).toBe(false);
    });

    it('closes settings when expanding', () => {
      component['settingsOpen'].set(true);
      clickAction(fixture, 'toggle-expanded');
      expect(component['settingsOpen']()).toBe(false);
    });

    it('toggles the settingsOpen signal', () => {
      expect(component['settingsOpen']()).toBe(false);
      clickAction(fixture, 'toggle-settings');
      expect(component['settingsOpen']()).toBe(true);
    });

    it('closes expanded when opening settings', () => {
      component['expanded'].set(true);
      clickAction(fixture, 'toggle-settings');
      expect(component['expanded']()).toBe(false);
    });

    it('repositions the panel when expanding near the bottom of the viewport', async () => {
      vi.stubGlobal('innerWidth', 1000);
      vi.stubGlobal('innerHeight', 800);

      const host = fixture.nativeElement as HTMLElement;
      Object.defineProperty(host, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ left: 700, top: 700, width: 200, height: 200, right: 900, bottom: 900 }),
      });

      component['dragPosition'].set({ left: 700, top: 700 });
      clickAction(fixture, 'toggle-expanded');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component['dragPosition']()).toEqual({ left: 700, top: 584 });
      vi.unstubAllGlobals();
    });
  });

  describe('config toggles', () => {
    function switches(): HTMLInputElement[] {
      return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('[role=switch]')];
    }

    it('turns scanning off and on from the header', () => {
      switches()[0].click();
      expect(config.enabled()).toBe(false);
      switches()[0].click();
      expect(config.enabled()).toBe(true);
    });

    it('turns the flashes and the render counts off from the options', () => {
      clickAction(fixture, 'toggle-settings');
      fixture.detectChanges();
      switches()[1].click();
      switches()[2].click();
      expect([config.showOverlay(), config.showBadges()]).toEqual([false, false]);
    });

    it('does not move the panel when the header switch is pressed', () => {
      const before = component['dragPosition']();
      switches()[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 300 }));
      expect(component['dragPosition']()).toEqual(before);
    });
  });

  describe('reset stats', () => {
    it('resets tracker totals to zero', () => {
      tracker.recordRender({}, document.createElement('div'), 'render');
      clickAction(fixture, 'reset-stats');
      expect(tracker.totalRenders()).toBe(0);
    });

    it('resets through the scanner, so the report for AI agents is empty too', () => {
      const reset = vi.spyOn(TestBed.inject(ScannerService), 'reset');
      clickAction(fixture, 'reset-stats');
      expect(reset).toHaveBeenCalledOnce();
    });
  });

  describe('flash duration input', () => {
    it('updates config.flashDurationMs from the range input', () => {
      component['settingsOpen'].set(true);
      fixture.detectChanges();
      const input = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-toolbar-input="flash-duration"]',
      ) as HTMLInputElement;
      input.value = '1200';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(config.flashDurationMs()).toBe(1200);
    });
  });

  describe('template', () => {
    it.each([
      { action: 'toggle-expanded', selector: '.toolbar__inspector' },
      { action: 'toggle-settings', selector: '.toolbar__settings' },
    ])('shows $selector after $action', async ({ action, selector }) => {
      clickAction(fixture, action);
      fixture.detectChanges();
      await fixture.whenStable();
      expect((fixture.nativeElement as HTMLElement).querySelector(selector)).not.toBeNull();
    });

    it('hides .toolbar__inspector and .toolbar__settings by default', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.toolbar__inspector')).toBeNull();
      expect(el.querySelector('.toolbar__settings')).toBeNull();
    });
  });

});
