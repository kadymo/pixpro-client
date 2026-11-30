import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import type { User } from '../../models/auth.model';
import type { RealtimeNotificationEvent } from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import { NotificationSocketService } from './notification-socket.service';
import { NotificationToastService } from './notification-toast.service';

describe('NotificationToastService (US-3.1)', () => {
  let events$: Subject<RealtimeNotificationEvent>;
  let user$: BehaviorSubject<User | null>;

  beforeEach(() => {
    events$ = new Subject<RealtimeNotificationEvent>();
    user$ = new BehaviorSubject<User | null>({
      id: 'u1',
      name: 'Ana',
      email: 'ana@test.dev',
      token: 'tok',
    });

    TestBed.configureTestingModule({
      providers: [
        NotificationToastService,
        {
          provide: NotificationSocketService,
          useValue: { events$: events$.asObservable() },
        },
        {
          provide: AuthService,
          useValue: { currentUser$: user$.asObservable() },
        },
      ],
    });
  });

  it('exibe toast traduzido em português, deduplica eventos equivalentes e faz auto-dismiss', fakeAsync(() => {
    const service = TestBed.inject(NotificationToastService);

    events$.next({
      type: 'job.status_changed',
      id: '10',
      occurredAt: '2026-11-30T17:00:00.000Z',
      payload: {
        imageId: 'img-1',
        userId: 'u1',
        currentStatus: 'COMPLETED',
      },
    });

    // Evento espelho image.status_updated dentro da janela de deduplicação
    events$.next({
      type: 'image.status_updated',
      id: '11',
      occurredAt: '2026-11-30T17:00:00.100Z',
      payload: {
        imageId: 'img-1',
        userId: 'u1',
        currentStatus: 'COMPLETED',
      },
    });

    expect(service.toasts().length).toBe(1);
    expect(service.toasts()[0].title).toBe('Processamento concluído');
    expect(service.toasts()[0].variant).toBe('success');

    tick(6100);
    expect(service.toasts().length).toBe(0);
  }));

  it('limpa todos os toasts ao fazer logout', () => {
    const service = TestBed.inject(NotificationToastService);

    events$.next({
      type: 'image.status_updated',
      id: '12',
      occurredAt: '2026-11-30T17:00:00.000Z',
      payload: {
        imageId: 'img-2',
        userId: 'u1',
        currentStatus: 'FAILED',
        errorMessage: 'Memória insuficiente',
      },
    });

    expect(service.toasts().length).toBe(1);
    expect(service.toasts()[0].message).toBe('Memória insuficiente');

    user$.next(null);
    expect(service.toasts().length).toBe(0);
  });
});
