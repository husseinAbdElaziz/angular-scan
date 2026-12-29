import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ScanConfigService } from '../services/scan-config/scan-config.service';

export type ToolbarConfigToggleKey = 'enabled' | 'showOverlay' | 'showBadges';

@Component({
  selector: 'angular-scan-toolbar-setting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './toolbar-setting-toggle.component.scss',
  template: `
    <label class="toggle">
      <span>{{ label() }}</span>
      <input
        class="toggle__switch"
        type="checkbox"
        role="switch"
        [checked]="isOn()"
        (change)="onToggle()"
      />
    </label>
  `,
})
export class ToolbarSettingToggleComponent {
  readonly label = input.required<string>();
  readonly configKey = input.required<ToolbarConfigToggleKey>();

  private readonly config = inject(ScanConfigService);

  protected readonly isOn = computed(() => this.config[this.configKey()]());

  protected onToggle(): void {
    this.config[this.configKey()].update((value) => !value);
  }
}
