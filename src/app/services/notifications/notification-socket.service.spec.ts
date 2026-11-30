import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import type { WebSocketSubjectConfig } from 'rxjs/webSocket';
import type { User } from '../../models/auth.model';
import type {
  ClientWsFrame,
  ServerWsFrame,
} from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import {
  NotificationSocketService,
  WS_FACTORY,
} from './notification-socket.service';

describe('NotificationSocketService (US-3.1)', () => {
  let user$: BehaviorSubject<User | null>;
  let sentFrames: Array<ClientWsFrame | ServerWsFrame>;
  let incoming$: Subject<ServerWsFrame>;
  let lastConfig: WebSocketSubjectConfig<ServerWsFrame | ClientWsFrame> | null;

  beforeEach(() => {
    user$ = new BehaviorSubject<User | null>(null);
    sentFrames = [];
    incoming$ = new Subject<ServerWsFrame>();
    lastConfig = null;

    const mockFactory = (
      config: WebSocketSubjectConfig<ServerWsFrame | ClientWsFrame>,
    ) => {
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
          },
        },
        { provide: WS_FACTORY, useValue: mockFactory },
      ],
    });
  });

  it('conecta após login, envia auth na abertura, autentica em connection.ready e emite eventos', () => {
    const service = TestBed.inject(NotificationSocketService);
    const received: unknown[] = [];
    service.events$.subscribe((evt) => received.push(evt));

    expect(service.status()).toBe('disconnected');

    user$.next({
      id: 'user-1',
      name: 'Kadymo',
      email: 'kadymo@test.dev',
      token: 'valid-token',
    });

    expect(service.status()).toBe('connecting');
    lastConfig?.openObserver?.next(new Event('open'));
    expect(sentFrames).toContain(
      jasmine.objectContaining({ type: 'auth', accessToken: 'valid-token' }),
    );

    incoming$.next({ type: 'connection.ready', userId: 'user-1' });
    expect(service.status()).toBe('authenticated');

    incoming$.next({
      type: 'image.status_updated',
      id: '42',
      occurredAt: '2026-11-30T17:00:00.000Z',
      payload: {
        imageId: 'img-1',
        userId: 'user-1',
        currentStatus: 'COMPLETED',
      },
    });

    expect(service.lastNotificationId()).toBe('42');
    expect(received.length).toBe(1);

    user$.next(null);
    expect(service.status()).toBe('disconnected');
  });
});
