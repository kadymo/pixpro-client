import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-success-check',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="t-success-check inline-flex shrink-0 items-center justify-center rounded-full"
      [class]="sizeClass()"
      aria-hidden="true"
    >
      <svg
        [attr.width]="iconSize()"
        [attr.height]="iconSize()"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path class="t-success-check-path" d="M5 13l4 4L19 7" />
      </svg>
    </span>
  `,
})
export class SuccessCheckComponent {
  readonly sizeClass = input('h-8 w-8 bg-emerald-50 text-emerald-700 border border-emerald-200');
  readonly iconSize = input(16);
}
