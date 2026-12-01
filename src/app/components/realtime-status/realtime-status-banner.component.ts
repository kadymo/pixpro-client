import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideWifiOff } from '@ng-icons/lucide';
import { AuthService } from '../../services/auth/auth.service';
import { NotificationSocketService } from '../../services/notifications/notification-socket.service';

@Component({
  selector: 'app-realtime-status-banner',
  standalone: true,
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideWifiOff })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (authService.currentUser && notifications.fallbackActive()) {
      <div
        role="status"
        aria-live="polite"
        data-testid="realtime-unavailable-banner"
        class="t-panel-reveal mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-900"
      >
        <ng-icon
          name="lucideWifiOff"
          size="14"
          class="shrink-0 text-amber-700"
          aria-hidden="true"
        />
        <span class="font-medium">Atualização em tempo real indisponível</span>
        <span class="text-amber-800/80">
          · Usando atualização periódica enquanto tentamos reconectar.
        </span>
      </div>
    }
  `,
})
export class RealtimeStatusBannerComponent {
  readonly authService = inject(AuthService);
  readonly notifications = inject(NotificationSocketService);
}
