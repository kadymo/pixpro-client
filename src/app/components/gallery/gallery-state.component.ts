import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

@Component({
  selector: 'app-gallery-state',
  standalone: true,
  template: `
    <div
      [attr.role]="variant() === 'error' ? 'alert' : 'status'"
      class="flex flex-col items-center rounded-xl border border-neutral-200
             bg-white px-6 py-14 text-center shadow-sm"
    >
      <div
        [class]="
          'mb-4 flex h-12 w-12 items-center justify-center rounded-full ' +
          (variant() === 'error'
            ? 'bg-red-50 text-red-600'
            : 'bg-neutral-100 text-neutral-500')
        "
      >
        <svg
          class="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          @if (variant() === 'error') {
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="1.5"
              d="M12 9v4m0 4h.01M10.3 4.9 2.8 18a2 2 0 001.7 3h15a2 2 0 001.7-3L13.7 4.9a2 2 0 00-3.4 0z"
            />
          } @else {
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="1.5"
              d="M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M8 8h.01"
            />
          }
        </svg>
      </div>

      <h2 class="text-sm font-semibold text-neutral-900">
        {{ title() }}
      </h2>

      <p class="mt-2 max-w-sm text-xs leading-relaxed text-neutral-500">
        {{ description() }}
      </p>

      @if (actionLabel()) {
        <button
          type="button"
          (click)="action.emit()"
          class="mt-5 rounded-lg bg-neutral-900 px-4 py-2 text-xs
                 font-medium text-white transition-colors hover:bg-neutral-800"
        >
          {{ actionLabel() }}
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryStateComponent {
  readonly variant = input<'empty' | 'error'>('empty');
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly actionLabel = input('');

  readonly action = output<void>();
}
