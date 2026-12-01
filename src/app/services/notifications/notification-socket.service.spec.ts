import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import type { WebSocketSubjectConfig } from 'rxjs/webSocket';
import type { User } from '../../models/auth.model';
import type {
  ClientWsFrame,
  ImageStatusUpdatedEvent,
  JobStatusChangedEvent,
  ServerWsFrame,
} from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import {
  NotificationSocketService,
  WS_CLOSE_FORBIDDEN,
  WS_CLOSE_UNAUTHORIZED,
  WS_FACTORY,
} from './notification-socket.service';

describe('NotificationSocketService (US-3.1 / US-3.2)', () => {
  let user$: BehaviorSubject<User | null>;
  let sentFrames: Array<ClientWsFrame | ServerWsFrame>;
  let incoming$: Subject<ServerWsFrame>;
  let lastConfig: WebSocketSubjectConfig<ServerWsFrame | ClientWsFrame> | null;
  let logoutWithMessage: jasmine.Spy;
  let logout: jasmine.Spy;
  let connectCount: number;

  const signedInUser: User = {
    id: 'user-1',
    name: 'Kadymo',
    email: 'kadymo@test.dev',
    token: 'valid-token',
  };

  beforeEach(() => {
    user$ = new BehaviorSubject<User | null>(null);
    sentFrames = [];
    incoming$ = new Subject<ServerWsFrame>();
    lastConfig = null;
    connectCount = 0;
    logoutWithMessage = jasmine.createSpy('logoutWithMessage');
    logout = jasmine.createSpy('logout');

    const mockFactory = (
      config: WebSocketSubjectConfig<ServerWsFrame | ClientWsFrame>,
    ) => {
      connectCount += 1;
      lastConfig = config;
      const subject = new Subject<ServerWsFrame | ClientWsFrame>();
      const origNext = subject.next.bind(subject);
      subject.next = (value: ServerWsFrame | ClientWsFrame) => {
        sentFrames.push(value);
        origNext(value);
      };
      incoming$.subscribe((frame) => origNext(frame));
      return subject as any;
    };

    TestBed.configureTestingModule({
      providers: [
        NotificationSocketService,
        {
          provide: AuthService,
          useValue: {
            currentUser$: user$.asObservable(),
            get currentUser() {
              return user$.value;
            },
            logout,
            logoutWithMessage,
          },
        },
        { provide: WS_FACTORY, useValue: mockFactory },
      ],
    });
  });

  it('conecta após login, envia auth, expõe imageStatusUpdated$ e jobStatusChanged$ e desconecta no logout', () => {
    const service = TestBed.inject(NotificationSocketService);
    const imageEvents: ImageStatusUpdatedEvent[] = [];
    const jobEvents: JobStatusChangedEvent[] = [];

    service.imageStatusUpdated$.subscribe((e) => imageEvents.push(e));
    service.jobStatusChanged$.subscribe((e) => jobEvents.push(e));

    expect(service.status()).toBe('disconnected');
    expect(service.fallbackActive()).toBeFalse();

    user$.next(signedInUser);
    expect(service.status()).toBe('connecting');

    lastConfig?.openObserver?.next(new Event('open'));
    expect(sentFrames).toContain(
      jasmine.objectContaining({ type: 'auth', accessToken: 'valid-token' }),
    );

    incoming$.next({ type: 'connection.ready', userId: 'user-1' });
    expect(service.status()).toBe('authenticated');
    expect(service.fallbackActive()).toBeFalse();

    incoming$.next({
      type: 'job.status_changed',
      id: '41',
      occurredAt: '2026-11-30T17:00:00.000Z',
      payload: {
        jobId: 'job-1',
        imageId: 'img-1',
        userId: 'user-1',
        currentStatus: 'PROCESSING',
      },
    });

    incoming$.next({
      type: 'image.status_updated',
      id: '42',
      occurredAt: '2026-11-30T17:00:01.000Z',
      payload: {
        imageId: 'img-1',
        userId: 'user-1',
        currentStatus: 'COMPLETED',
      },
    });

    expect(jobEvents.length).toBe(1);
    expect(imageEvents.length).toBe(1);
    expect(service.lastNotificationId()).toBe('42');

    user$.next(null);
    expect(service.status()).toBe('disconnected');
    expect(service.fallbackActive()).toBeFalse();
  });

  it('calcula backoff exponencial de 1 s até 30 s com variação aleatória', () => {
    const service = TestBed.inject(NotificationSocketService);

    expect(service.computeReconnectDelayMs(0, 0.5)).toBe(1000);
    expect(service.computeReconnectDelayMs(1, 0.5)).toBe(2000);
    expect(service.computeReconnectDelayMs(2, 0.5)).toBe(4000);
    expect(service.computeReconnectDelayMs(5, 0.5)).toBe(30000);
    expect(service.computeReconnectDelayMs(10, 0)).toBe(24000);
    expect(service.computeReconnectDelayMs(10, 1)).toBe(36000);
  });

  it('ativa fallback ao cair, reconecta automaticamente e volta ao tempo real', fakeAsync(() => {
    const service = TestBed.inject(NotificationSocketService);
    const reconnected = jasmine.createSpy('reconnected');
    service.reconnected$.subscribe(reconnected);

    user$.next(signedInUser);
    lastConfig?.openObserver?.next(new Event('open'));
    incoming$.next({ type: 'connection.ready', userId: 'user-1' });
    expect(service.fallbackActive()).toBeFalse();

    // Queda inesperada ativa fallback e agenda reconexão
    lastConfig?.closeObserver?.next(new CloseEvent('close', { code: 1006 }));
    expect(service.fallbackActive()).toBeTrue();
    expect(service.status()).toBe('reconnecting');

    tick(1500);
    expect(connectCount).toBe(2);

    lastConfig?.openObserver?.next(new Event('open'));
    incoming$.next({ type: 'connection.ready', userId: 'user-1' });

    expect(service.status()).toBe('authenticated');
    expect(service.fallbackActive()).toBeFalse();
    expect(reconnected).toHaveBeenCalledTimes(1);
  }));

  it('ativa fallback e interrompe reconexão após 3 falhas seguidas de auth (4401)', fakeAsync(() => {
    const service = TestBed.inject(NotificationSocketService);
    user$.next(signedInUser);

    lastConfig?.closeObserver?.next(
      new CloseEvent('close', { code: WS_CLOSE_UNAUTHORIZED }),
    );
    tick(1500);

    lastConfig?.closeObserver?.next(
      new CloseEvent('close', { code: WS_CLOSE_UNAUTHORIZED }),
    );
    tick(3000);

    lastConfig?.closeObserver?.next(
      new CloseEvent('close', { code: WS_CLOSE_UNAUTHORIZED }),
    );

    expect(service.fallbackActive()).toBeTrue();
    expect(service.status()).toBe('disconnected');

    const attemptsBefore = connectCount;
    tick(40_000);
    expect(connectCount).toBe(attemptsBefore);
  }));

  it('sai da conta com mensagem clara ao receber fechamento 4403', () => {
    const service = TestBed.inject(NotificationSocketService);
    user$.next(signedInUser);

    lastConfig?.closeObserver?.next(
      new CloseEvent('close', { code: WS_CLOSE_FORBIDDEN }),
    );

    expect(service.status()).toBe('disconnected');
    expect(logoutWithMessage).toHaveBeenCalledWith(
      jasmine.stringContaining('recusado'),
    );
  });

  it('encaminha job.progressed em jobProgressed$ sem alterar lastNotificationId nem emitir em events$', () => {
    const service = TestBed.inject(NotificationSocketService);
    const receivedProgress: number[] = [];
    const receivedStatusEvents: string[] = [];

    service.jobProgressed$.subscribe((evt) =>
      receivedProgress.push(evt.payload.progress),
    );
    service.events$.subscribe((evt) => receivedStatusEvents.push(evt.type));

    user$.next(signedInUser);
    incoming$.next({ type: 'connection.ready', userId: 'user-1' });
    incoming$.next({
      type: 'job.status_changed',
      id: '42',
      occurredAt: '2026-12-01T10:00:00Z',
      payload: {
        jobId: 'job-1',
        imageId: 'img-1',
        userId: 'user-1',
        currentStatus: 'PROCESSING',
      },
    });
    incoming$.next({
      type: 'job.progressed',
      id: 'ephemeral-progress-id',
      occurredAt: '2026-12-01T10:00:01Z',
      payload: {
        jobId: 'job-1',
        imageId: 'img-1',
        userId: 'user-1',
        progress: 60,
        occurredAt: '2026-12-01T10:00:01Z',
      },
    });

    expect(receivedProgress).toEqual([60]);
    expect(receivedStatusEvents).toEqual(['job.status_changed']);
    expect(service.lastNotificationId()).toBe('42');
  });
});
