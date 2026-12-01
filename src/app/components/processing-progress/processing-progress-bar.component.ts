import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ImageStatus } from '../../models/image.model';

@Component({
  selector: 'app-processing-progress-bar',
  standalone: true,
  template: `
    @if (status() === 'PROCESSING' && hasProgress()) {
      @if (compact()) {
        <div class="flex w-full items-center gap-2">
          <div
            role="progressbar"
            aria-label="Progresso do processamento"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="clampedProgress()"
            class="h-1.5 flex-1 overflow-hidden rounded-full bg-violet-100"
          >
            <div
              class="h-full rounded-full bg-violet-600 transition-[width] duration-300 ease-out"
              [style.width.%]="clampedProgress()"
            ></div>
          </div>

          <span
            class="shrink-0 text-xs font-semibold tabular-nums text-violet-800"
            data-testid="processing-progress-percent"
          >
            {{ clampedProgress() }}%
          </span>
        </div>
      } @else {
        <div class="w-full space-y-1.5">
          <div class="flex items-center justify-between gap-2 text-xs text-violet-800">
            <span class="font-medium">Progresso do processamento</span>
            <span
              class="font-semibold tabular-nums"
              data-testid="processing-progress-percent"
            >
              {{ clampedProgress() }}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Progresso do processamento"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="clampedProgress()"
            class="h-2 w-full overflow-hidden rounded-full bg-violet-100"
          >
            <div
              class="h-full rounded-full bg-violet-600 transition-[width] duration-300 ease-out"
              [style.width.%]="clampedProgress()"
            ></div>
          </div>
        </div>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessingProgressBarComponent {
  readonly status = input.required<ImageStatus>();
  readonly progress = input<number | null>(null);
  readonly compact = input(false);

  readonly hasProgress = computed(() => {
    const value = this.progress();
    return typeof value === 'number' && Number.isFinite(value);
  });

  readonly clampedProgress = computed(() => {
    const value = this.progress();
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return 0;
    }
    return Math.max(0, Math.min(100, Math.round(value)));
  });
}
