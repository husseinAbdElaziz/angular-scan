/**
 * Shows a common OnPush problem: the parent sends a new array with the same items,
 * so Angular checks this component for nothing and you see a red render
 */
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

export interface ListItem {
  id: number;
  label: string;
  done: boolean;
}

@Component({
  selector: 'demo-item-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './item-list.component.html',
  styleUrl: './item-list.component.scss',
})
export class ItemListComponent {
  readonly items = input<ListItem[]>([]);

  protected readonly filter = signal('');

  protected readonly doneCount = computed(() => this.items().filter((i) => i.done).length);

  protected onFilterInput(event: Event): void {
    this.filter.set((event.target as HTMLInputElement).value);
  }
}
