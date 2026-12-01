import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IMAGE_STATUS_LABELS, ImageStatus } from '../../models/image.model';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

const classes: Record<ImageStatus, string> = {
  UPLOADED: 'bg-blue-50 text-blue-700 border-blue-200',
  QUEUED: 'bg-amber-50 text-amber-700 border-amber-200',
  PROCESSING: 'bg-violet-50 text-violet-700 border-violet-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
};

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [AnimateOnChangeDirective],
  template: `
    <span
      role="status"
      [attr.data-status]="status()"
      class="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium transition-colors duration-200"
      [class]="classes[status()]"
    >
      <span [tAnimateOnChange]="status()" tAnimateClass="t-text-swap">
        {{ status() === 'PROCESSING' ? 'Processando…' : labels[status()] }}
      </span>
    </span>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBadgeComponent {
  readonly status = input.required<ImageStatus>();
  readonly classes = classes;
  readonly labels = IMAGE_STATUS_LABELS;
}
