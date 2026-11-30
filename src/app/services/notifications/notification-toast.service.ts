import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { EMPTY, Subscription } from 'rxjs';
import {
  type NotificationToast,
  type RealtimeNotificationEvent,
  type ToastVariant,
} from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import { NotificationSocketService } from './notification-socket.service';

const MAX_VISIBLE_TOASTS = 4;
const DEDUP_WINDOW_MS = 2500;

interface ToastTimerState {
  timer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  remainingMs: number;
}

@Injectable({
  providedIn: 'root',
})
export class NotificationToastService implements OnDestroy {
  private readonly socketService = inject(NotificationSocketService);
  private readonly authService = inject(AuthService);

  readonly toasts = signal<NotificationToast[]>([]);

  private readonly timers = new Map<string, ToastTimerState>();
  private readonly recentKeys = new Map<string, number>();
  private readonly subscriptions = new Subscription();

  constructor() {
    this.subscriptions.add(
      this.socketService.events$.subscribe((event) => {
        this.pushFromEvent(event);
      }),
    );

    const userStream$ = this.authService.currentUser$ ?? EMPTY;
    this.subscriptions.add(
      userStream$.subscribe((user) => {
        if (!user?.token) {
          this.clearAll();
        }
      }),
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.clearAll();
  }

  pushFromEvent(event: RealtimeNotificationEvent): void {
    const status = String(event.payload.currentStatus ?? '').toUpperCase();
    const imageId = event.payload.imageId;
    if (!status) return;

    // Deduplica eventos equivalentes (ex.: JobStatusChanged + ImageStatusUpdated
    // para o mesmo imageId e status dentro de uma janela curta).
    const dedupKey = `${imageId}:${status}`;
    const now = Date.now();
    this.purgeOldDedupKeys(now);
    const lastSeen = this.recentKeys.get(dedupKey);
    if (lastSeen !== undefined && now - lastSeen < DEDUP_WINDOW_MS) {
      return;
    }
    this.recentKeys.set(dedupKey, now);

    const mapped = this.mapStatusToCopy(status, event.payload.errorMessage);
    const id = `${event.id || now}-${Math.random().toString(36).slice(2, 7)}`;

    const toast: NotificationToast = {
      id,
      title: mapped.title,
      message: mapped.message,
      variant: mapped.variant,
      status,
      imageId,
      createdAt: now,
      durationMs: mapped.durationMs,
    };

    this.addToast(toast);
  }

  dismiss(id: string): void {
    this.clearTimer(id);
    this.toasts.update((list) => list.filter((item) => item.id !== id));
  }

  pause(id: string): void {
    const entry = this.timers.get(id);
    if (!entry || !entry.timer) return;
    clearTimeout(entry.timer);
    entry.timer = null;
    const elapsed = Date.now() - entry.startedAt;
    entry.remainingMs = Math.max(500, entry.remainingMs - elapsed);
  }

  resume(id: string): void {
    const entry = this.timers.get(id);
    if (!entry || entry.timer) return;
    entry.startedAt = Date.now();
    entry.timer = setTimeout(() => {
      this.dismiss(id);
    }, entry.remainingMs);
  }

  clearAll(): void {
    for (const id of this.timers.keys()) {
      this.clearTimer(id);
    }
    this.recentKeys.clear();
    this.toasts.set([]);
  }

  private addToast(toast: NotificationToast): void {
    this.toasts.update((current) => {
      const next = [toast, ...current];
      if (next.length > MAX_VISIBLE_TOASTS) {
        const dropped = next.slice(MAX_VISIBLE_TOASTS);
        for (const item of dropped) {
          this.clearTimer(item.id);
        }
        return next.slice(0, MAX_VISIBLE_TOASTS);
      }
      return next;
    });

    const timer = setTimeout(() => {
      this.dismiss(toast.id);
    }, toast.durationMs);

    this.timers.set(toast.id, {
      timer,
      startedAt: Date.now(),
      remainingMs: toast.durationMs,
    });
  }

  private clearTimer(id: string): void {
    const entry = this.timers.get(id);
    if (entry?.timer) {
      clearTimeout(entry.timer);
    }
    this.timers.delete(id);
  }

  private purgeOldDedupKeys(now: number): void {
    for (const [key, timestamp] of this.recentKeys) {
      if (now - timestamp >= DEDUP_WINDOW_MS) {
        this.recentKeys.delete(key);
      }
    }
  }

  private mapStatusToCopy(
    status: string,
    errorMessage?: string | null,
  ): {
    title: string;
    message: string;
    variant: ToastVariant;
    durationMs: number;
  } {
    switch (status) {
      case 'QUEUED':
        return {
          title: 'Na fila de processamento',
          message: 'Sua imagem foi enfileirada para processamento por IA.',
          variant: 'info',
          durationMs: 4500,
        };
      case 'PROCESSING':
        return {
          title: 'Processamento iniciado',
          message: 'A IA está processando sua imagem agora.',
          variant: 'processing',
          durationMs: 4500,
        };
      case 'COMPLETED':
        return {
          title: 'Processamento concluído',
          message: 'Sua imagem processada já está pronta para visualização.',
          variant: 'success',
          durationMs: 6000,
        };
      case 'FAILED':
        return {
          title: 'Falha no processamento',
          message:
            errorMessage?.trim() ||
            'Não foi possível concluir o processamento da imagem.',
          variant: 'error',
          durationMs: 8000,
        };
      default:
        return {
          title: 'Atualização de imagem',
          message: `Status atualizado para ${status}.`,
          variant: 'info',
          durationMs: 4500,
        };
    }
  }
}
