import {
  Injectable,
  InjectionToken,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { EMPTY, Subject, Subscription } from 'rxjs';
import {
  WebSocketSubject,
  WebSocketSubjectConfig,
  webSocket,
} from 'rxjs/webSocket';
import {
  type ClientWsFrame,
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
      this.connect(token);
    });
  }

  ngOnDestroy(): void {
    this.authSub?.unsubscribe();
    this.authSub = null;
    this.disconnect();
    this.eventsSubject.complete();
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
          // US-3.1: primeira mensagem obrigatória de autenticação em até 5 s.
          subject.next({ type: 'auth', accessToken: token });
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
        // Erros de transporte também encerram o socket; o agendamento de reconexão
        // evita duplicação verificando `reconnectTimer`.
        if (!this.manualDisconnect && this.activeToken) {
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
    this.clearReconnectTimer();
    this.closeActiveSocket();
    this.status.set('disconnected');
  }

  private handleFrame(frame: ServerWsFrame): void {
    if (!frame || typeof frame !== 'object' || !('type' in frame)) {
      return;
    }

    if (frame.type === 'connection.ready') {
      this.reconnectAttempt = 0;
      this.consecutiveAuthFailures = 0;
      this.status.set('authenticated');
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
      return;
    }

    if (event.code === WS_CLOSE_FORBIDDEN) {
      this.disconnect();
      return;
    }

    if (event.code === WS_CLOSE_UNAUTHORIZED) {
      this.consecutiveAuthFailures += 1;
      const latestToken = this.authService.currentUser?.token ?? null;
      if (
        !latestToken ||
        isJwtExpired(latestToken) ||
        this.consecutiveAuthFailures >= MAX_CONSECUTIVE_AUTH_FAILURES
      ) {
        this.status.set('disconnected');
        return;
      }
      this.activeToken = latestToken;
    }

    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.manualDisconnect || !this.activeToken || this.reconnectTimer) {
      return;
    }

    const baseDelay = Math.min(
      BASE_RECONNECT_MS * Math.pow(2, this.reconnectAttempt),
      MAX_RECONNECT_MS,
    );
    const jitter = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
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
    }, jitter);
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
