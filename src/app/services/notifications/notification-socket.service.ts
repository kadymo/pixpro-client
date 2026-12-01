import {
  Injectable,
  InjectionToken,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { BehaviorSubject, EMPTY, Subject, Subscription, filter } from 'rxjs';
import {
  WebSocketSubject,
  WebSocketSubjectConfig,
  webSocket,
} from 'rxjs/webSocket';
import {
  type ClientWsFrame,
  type ImageStatusUpdatedEvent,
  type JobProgressedEvent,
  type JobStatusChangedEvent,
  type RealtimeNotificationEvent,
  type ServerWsFrame,
  type WsConnectionStatus,
} from '../../models/notification.model';
import { AuthService, isJwtExpired } from '../auth/auth.service';

export type WebSocketFactory = (
  config: WebSocketSubjectConfig<ServerWsFrame | ClientWsFrame>,
) => WebSocketSubject<ServerWsFrame | ClientWsFrame>;

export const WS_FACTORY = new InjectionToken<WebSocketFactory>('WS_FACTORY', {
  providedIn: 'root',
  factory: () => (config) => webSocket(config),
});

export const WS_CLOSE_UNAUTHORIZED = 4401;
export const WS_CLOSE_FORBIDDEN = 4403;

const BASE_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 30_000;
const MAX_CONSECUTIVE_AUTH_FAILURES = 3;

@Injectable({
  providedIn: 'root',
})
export class NotificationSocketService implements OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly createSocket = inject(WS_FACTORY);

  private readonly eventsSubject = new Subject<RealtimeNotificationEvent>();
  readonly events$ = this.eventsSubject.asObservable();

  readonly imageStatusUpdated$ = this.events$.pipe(
    filter(
      (event): event is ImageStatusUpdatedEvent =>
        event.type === 'image.status_updated',
    ),
  );

  readonly jobStatusChanged$ = this.events$.pipe(
    filter(
      (event): event is JobStatusChangedEvent =>
        event.type === 'job.status_changed',
    ),
  );

  private readonly jobProgressedSubject = new Subject<JobProgressedEvent>();
  readonly jobProgressed$ = this.jobProgressedSubject.asObservable();

  private readonly reconnectedSubject = new Subject<void>();
  readonly reconnected$ = this.reconnectedSubject.asObservable();

  private readonly fallbackSubject = new BehaviorSubject<boolean>(false);
  readonly fallbackActive$ = this.fallbackSubject.asObservable();
  readonly fallbackActive = signal(false);

  readonly status = signal<WsConnectionStatus>('disconnected');
  readonly lastNotificationId = signal<string | null>(null);

  private authSub: Subscription | null = null;
  private socketSub: Subscription | null = null;
  private socket$: WebSocketSubject<ServerWsFrame | ClientWsFrame> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  private activeToken: string | null = null;
  private reconnectAttempt = 0;
  private consecutiveAuthFailures = 0;
  private manualDisconnect = false;
  private hasAuthenticatedOnce = false;

  constructor() {
    const userStream$ = this.authService.currentUser$ ?? EMPTY;
    this.authSub = userStream$.subscribe((user) => {
      const token = user?.token ?? null;
      if (!token) {
        this.disconnect();
        return;
      }
      if (token === this.activeToken && this.socket$) {
        return;
      }
      this.activeToken = token;
      this.consecutiveAuthFailures = 0;
      this.reconnectAttempt = 0;
      this.hasAuthenticatedOnce = false;
      this.setFallback(false);
      this.connect(token);
    });
  }

  ngOnDestroy(): void {
    this.authSub?.unsubscribe();
    this.authSub = null;
    this.disconnect();
    this.eventsSubject.complete();
    this.jobProgressedSubject.complete();
    this.reconnectedSubject.complete();
    this.fallbackSubject.complete();
  }

  connect(token: string): void {
    this.clearReconnectTimer();
    this.closeActiveSocket();

    if (!token || isJwtExpired(token)) {
      this.status.set('disconnected');
      return;
    }

    this.manualDisconnect = false;
    this.activeToken = token;
    this.status.set(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    const url = this.resolveWsUrl();
    const subject = this.createSocket({
      url,
      openObserver: {
        next: () => {
          // US-3.1 / US-3.2: primeira mensagem obrigatória de autenticação com o token atual.
          const currentToken = this.authService.currentUser?.token ?? token;
          subject.next({ type: 'auth', accessToken: currentToken });
        },
      },
      closeObserver: {
        next: (event: CloseEvent) => {
          this.handleSocketClose(event);
        },
      },
    });

    this.socket$ = subject;
    this.socketSub = subject.subscribe({
      next: (frame) => this.handleFrame(frame as ServerWsFrame),
      error: () => {
        // Queda de transporte: entra em fallback (polling de 3 s) e agenda reconexão.
        if (!this.manualDisconnect && this.activeToken) {
          this.setFallback(true);
          this.scheduleReconnect();
        }
      },
    });
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.activeToken = null;
    this.reconnectAttempt = 0;
    this.consecutiveAuthFailures = 0;
    this.hasAuthenticatedOnce = false;
    this.clearReconnectTimer();
    this.closeActiveSocket();
    this.setFallback(false);
    this.status.set('disconnected');
  }

  /** Calcula atraso de reconexão exponencial (1 s, 2 s, 4 s, …, máx 30 s) com jitter ±20%. */
  computeReconnectDelayMs(attempt: number, randomValue = Math.random()): number {
    const baseDelay = Math.min(
      BASE_RECONNECT_MS * Math.pow(2, attempt),
      MAX_RECONNECT_MS,
    );
    return Math.round(baseDelay * (0.8 + randomValue * 0.4));
  }

  private handleFrame(frame: ServerWsFrame): void {
    if (!frame || typeof frame !== 'object' || !('type' in frame)) {
      return;
    }

    if (frame.type === 'connection.ready') {
      const wasInFallback = this.fallbackActive() || this.hasAuthenticatedOnce;
      this.hasAuthenticatedOnce = true;
      this.reconnectAttempt = 0;
      this.consecutiveAuthFailures = 0;
      this.status.set('authenticated');
      this.setFallback(false);

      if (wasInFallback) {
        this.reconnectedSubject.next();
      }
      return;
    }

    if (frame.type === 'job.progressed') {
      // US-3.3: quadro efêmero — não atualiza lastNotificationId nem dispara toasts.
      this.jobProgressedSubject.next(frame);
      return;
    }

    if (
      frame.type === 'job.status_changed' ||
      frame.type === 'image.status_updated'
    ) {
      if (frame.id) {
        this.lastNotificationId.set(frame.id);
      }
      this.eventsSubject.next(frame);
    }
  }

  private handleSocketClose(event: CloseEvent): void {
    this.socket$ = null;
    this.socketSub?.unsubscribe();
    this.socketSub = null;

    if (this.manualDisconnect || !this.activeToken) {
      this.status.set('disconnected');
      this.setFallback(false);
      return;
    }

    // US-3.2: código 4403 encerra a conta com mensagem clara.
    if (event.code === WS_CLOSE_FORBIDDEN) {
      this.disconnect();
      const message =
        'Seu acesso às atualizações em tempo real foi recusado. Entre novamente na sua conta.';
      if (typeof this.authService.logoutWithMessage === 'function') {
        this.authService.logoutWithMessage(message);
      } else if (typeof this.authService.logout === 'function') {
        this.authService.logout();
      }
      return;
    }

    // US-3.2: falhas consecutivas de autenticação (4401) — após 3 falhas seguidas,
    // ativa fallback de polling e interrompe novas tentativas para evitar loop infinito.
    if (event.code === WS_CLOSE_UNAUTHORIZED) {
      this.consecutiveAuthFailures += 1;
      const latestToken = this.authService.currentUser?.token ?? null;

      if (
        !latestToken ||
        isJwtExpired(latestToken) ||
        this.consecutiveAuthFailures >= MAX_CONSECUTIVE_AUTH_FAILURES
      ) {
        this.setFallback(true);
        this.status.set('disconnected');
        return;
      }

      this.activeToken = latestToken;
      this.scheduleReconnect();
      return;
    }

    // Queda inesperada da conexão: ativa fallback de polling (3 s) e tenta reconectar.
    this.setFallback(true);
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.manualDisconnect || !this.activeToken || this.reconnectTimer) {
      return;
    }

    const delayMs = this.computeReconnectDelayMs(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.status.set('reconnecting');

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      const token = this.authService.currentUser?.token ?? this.activeToken;
      if (!this.manualDisconnect && token && !isJwtExpired(token)) {
        this.connect(token);
      } else {
        this.status.set('disconnected');
      }
    }, delayMs);
  }

  private setFallback(active: boolean): void {
    if (this.fallbackActive() === active) {
      return;
    }
    this.fallbackActive.set(active);
    this.fallbackSubject.next(active);
  }

  private closeActiveSocket(): void {
    this.socketSub?.unsubscribe();
    this.socketSub = null;
    if (this.socket$) {
      try {
        this.socket$.complete();
      } catch {
        // ignore close errors
      }
      this.socket$ = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private resolveWsUrl(): string {
    if (typeof window === 'undefined' || !window.location) {
      return 'ws://localhost:3000/api/notifications/ws';
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/api/notifications/ws`;
  }
}

export { NotificationSocketService as NotificationsService };
