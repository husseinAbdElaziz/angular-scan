import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ComponentTracker } from '../services/component-tracker/component-tracker';
import { ScanConfigService } from '../services/scan-config/scan-config.service';
import { ScannerService } from '../services/scanner/scanner.service';
import { clampFloatingPanelToViewport } from '../utils/floating-panel-clamp/floating-panel-clamp';
import { FloatingPanelDrag } from '../utils/floating-panel-drag/floating-panel-drag';
import {
  DEFAULT_FLOATING_PANEL_MARGIN_PX,
  buildFloatingPanelHostStyles,
} from '../utils/floating-panel-host-styles/floating-panel-host-styles';
import { groupComponents } from '../utils/group-components/group-components';
import { ToolbarSettingToggleComponent } from './toolbar-setting-toggle.component';

type PanelSection = 'expanded' | 'settings';

type ToolbarAction = 'toggle-open' | 'toggle-settings' | 'toggle-expanded' | 'reset-stats';

@Component({
  selector: 'angular-scan-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ToolbarSettingToggleComponent],
  templateUrl: './toolbar.component.html',
  styleUrl: './toolbar.component.scss',
  host: {
    '[style]': 'hostStyles()',
    '(click)': 'onHostClick($event)',
    '(input)': 'onHostInput($event)',
    '(pointerdown)': 'onHostPointerDown($event)',
  },
})
export class ToolbarComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  private readonly tracker = inject(ComponentTracker);
  private readonly config = inject(ScanConfigService);
  private readonly scanner = inject(ScannerService);

  protected readonly enabled = this.config.enabled;
  protected readonly flashDurationMs = this.config.flashDurationMs;
  protected readonly renders = this.tracker.totalRenders;
  protected readonly wasted = this.tracker.totalUnnecessary;

  /** Starts small, so it doesn't cover the app */
  protected readonly open = signal(false);
  protected readonly expanded = signal(false);
  protected readonly settingsOpen = signal(false);
  protected readonly dragPosition = signal<{ left: number; top: number } | null>(null);

  protected readonly wastedPercent = computed(() => {
    const percent = (this.wasted() / this.renders()) * 100;
    return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
  });

  /** The text of the small toolbar */
  protected readonly status = computed(() => {
    if (!this.enabled()) return 'Scanning is off';
    return this.renders() ? `${this.wastedPercent()} wasted` : 'No renders yet';
  });

  protected readonly groups = computed(() => groupComponents(this.tracker.trackedComponents()));
  protected readonly maxRenders = computed(() => Math.max(...this.groups().map((g) => g.renders)));

  protected readonly hostStyles = computed(() =>
    buildFloatingPanelHostStyles(this.dragPosition(), DEFAULT_FLOATING_PANEL_MARGIN_PX),
  );

  private readonly panelDrag: FloatingPanelDrag;

  private readonly toolbarActions: Record<ToolbarAction, () => void> = {
    'toggle-open': () => this.open.update((value) => !value),
    'toggle-settings': () => this.togglePanel('settings'),
    'toggle-expanded': () => this.togglePanel('expanded'),
    'reset-stats': () => this.scanner.reset(),
  };

  constructor() {
    this.panelDrag = new FloatingPanelDrag({
      host: this.hostEl.nativeElement,
      getPosition: () => this.dragPosition(),
      setPosition: (position) => this.dragPosition.set(position),
    });
    this.destroyRef.onDestroy(() => this.panelDrag.destroy());

    afterRenderEffect(() => {
      this.open();
      this.expanded();
      this.settingsOpen();
      this.ensurePanelInViewport();
    });
  }

  /** The yellow part of a bar */
  protected neededPart(renders: number, wasted: number): string {
    return `${((renders - wasted) / renders) * 100}%`;
  }

  protected onHostClick(event: Event): void {
    const action = (event.target as HTMLElement).closest('[data-toolbar-action]')?.getAttribute(
      'data-toolbar-action',
    ) as ToolbarAction | null;
    if (!action) {
      return;
    }
    this.toolbarActions[action]();
  }

  protected onHostInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.dataset['toolbarInput'] !== 'flash-duration') {
      return;
    }
    this.flashDurationMs.set(Number(input.value));
  }

  protected onHostPointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('[data-toolbar-drag-handle]')) {
      return;
    }
    if (target.closest('label, button')) {
      return;
    }
    this.panelDrag.onPointerDown(event);
  }

  private togglePanel(section: PanelSection): void {
    const target = section === 'expanded' ? this.expanded : this.settingsOpen;
    const other = section === 'expanded' ? this.settingsOpen : this.expanded;
    target.update((value) => !value);
    if (target()) {
      other.set(false);
    }
  }

  private ensurePanelInViewport(): void {
    const host = this.hostEl.nativeElement;
    const rect = host.getBoundingClientRect();
    const current = this.dragPosition() ?? { left: rect.left, top: rect.top };
    const clamped = clampFloatingPanelToViewport(rect, current, DEFAULT_FLOATING_PANEL_MARGIN_PX);

    if (
      Math.abs(clamped.left - current.left) > 0.5 ||
      Math.abs(clamped.top - current.top) > 0.5
    ) {
      this.dragPosition.set(clamped);
    }
  }
}
