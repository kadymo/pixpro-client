import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBell,
  lucideClock,
  lucideSparkles,
  lucideTriangleAlert,
  lucideX,
} from '@ng-icons/lucide';
import type { NotificationToast } from '../../models/notification.model';
import { NotificationToastService } from '../../services/notifications/notification-toast.service';
import { SuccessCheckComponent } from '../success-check/success-check.component';

@Component({
  selector: 'app-notification-toast-container',
  standalone: true,
  imports: [NgIcon, SuccessCheckComponent],
  viewProviders: [
    provideIcons({
      lucideBell,
      lucideClock,
      lucideSparkles,
      lucideTriangleAlert,
      lucideX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      aria-label="Notificações em tempo real"
      aria-live="polite"
      class="pointer-events-none fixed right-3 top-16 z-[70] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2.5 sm:right-4 sm:w-96"
    >
      @for (toast of toastService.toasts(); track toast.id) {
        <article
          [attr.role]="toast.variant === 'error' ? 'alert' : 'status'"
          [attr.data-testid]="'notification-toast-' + toast.status.toLowerCase()"
          (mouseenter)="toastService.pause(toast.id)"
          (mouseleave)="toastService.resume(toast.id)"
          class="t-panel-reveal pointer-events-auto relative overflow-hidden rounded-xl border bg-white/95 p-3.5 shadow-lg ring-1 ring-black/5 backdrop-blur-sm"
          [class]="cardAccentClass(toast)"
        >
          <div class="flex items-start gap-3">
            @if (toast.variant === 'success') {
              <app-success-check
                sizeClass="mt-0.5 h-7 w-7 bg-emerald-50 text-emerald-700 border border-emerald-200"
                [iconSize]="14"
              />
            } @else if (toast.variant === 'error') {
              <span
                class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600"
                aria-hidden="true"
              >
                <ng-icon name="lucideTriangleAlert" size="14" />
              </span>
            } @else if (toast.variant === 'processing') {
              <span
                class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-violet-200 bg-violet-50 text-violet-700"
                aria-hidden="true"
              >
                <ng-icon name="lucideSparkles" size="14" />
              </span>
            } @else {
              <span
                class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-700"
                aria-hidden="true"
              >
                <ng-icon name="lucideClock" size="14" />
              </span>
            }

            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-start justify-between gap-2">
                <h3 class="text-xs font-semibold text-neutral-900">
                  {{ toast.title }}
                </h3>

                <button
                  type="button"
                  (click)="toastService.dismiss(toast.id)"
                  aria-label="Fechar notificação"
                  class="-mr-1 -mt-1 inline-flex shrink-0 items-center justify-center rounded-md p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
                >
                  <ng-icon name="lucideX" size="14" aria-hidden="true" />
                </button>
              </div>

              <p class="break-words text-xs leading-relaxed text-neutral-600">
                {{ toast.message }}
              </p>

              @if (toast.variant === 'success' || toast.variant === 'error') {
                <div class="pt-1">
                  <button
                    type="button"
                    (click)="openGallery(toast.id)"
                    class="text-[11px] font-semibold text-neutral-900 underline underline-offset-2 hover:text-neutral-700"
                  >
                    Ver na galeria
                  </button>
                </div>
              }
            </div>
          </div>
        </article>
      }
    </div>
  `,
})
export class NotificationToastContainerComponent {
  readonly toastService = inject(NotificationToastService);
  private readonly router = inject(Router);

  cardAccentClass(toast: NotificationToast): string {
    switch (toast.variant) {
      case 'success':
        return 'border-emerald-200';
      case 'error':
        return 'border-red-200';
      case 'processing':
        return 'border-violet-200';
      default:
        return 'border-neutral-200';
    }
  }

  openGallery(toastId: string): void {
    this.toastService.dismiss(toastId);
    void this.router.navigate(['/gallery']);
  }
}
