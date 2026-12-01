import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import type { JobAcceptedResponse } from '../../api/generated/openapi.types';
import type { User } from '../../models/auth.model';
import type {
  ImageStatusUpdatedEvent,
  JobProgressedEvent,
  JobStatusChangedEvent,
} from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import { NotificationSocketService } from '../notifications/notification-socket.service';
import { ProcessingProgressService } from './processing-progress.service';

describe('ProcessingProgressService (US-3.3)', () => {
  let user$: BehaviorSubject<User | null>;
  let jobProgressed$: Subject<JobProgressedEvent>;
  let jobStatusChanged$: Subject<JobStatusChangedEvent>;
  let imageStatusUpdated$: Subject<ImageStatusUpdatedEvent>;
  let service: ProcessingProgressService;

  const signedInUser: User = {
    id: 'user-1',
    name: 'Tester',
    email: 'tester@example.com',
    token: 'jwt-token',
  };

  beforeEach(() => {
    user$ = new BehaviorSubject<User | null>(signedInUser);
    jobProgressed$ = new Subject<JobProgressedEvent>();
    jobStatusChanged$ = new Subject<JobStatusChangedEvent>();
    imageStatusUpdated$ = new Subject<ImageStatusUpdatedEvent>();

    TestBed.configureTestingModule({
      providers: [
        ProcessingProgressService,
        {
          provide: AuthService,
          useValue: { currentUser$: user$.asObservable() },
        },
        {
          provide: NotificationSocketService,
          useValue: {
            jobProgressed$: jobProgressed$.asObservable(),
            jobStatusChanged$: jobStatusChanged$.asObservable(),
            imageStatusUpdated$: imageStatusUpdated$.asObservable(),
          },
        },
      ],
    });

    service = TestBed.inject(ProcessingProgressService);
  });

  it('mantém o progresso apenas em memória e limpa ao concluir ou ao sair da conta', () => {
    const localSetSpy = spyOn(Storage.prototype, 'setItem');

    expect(service.getProgress('img-1')).toBeNull();

    jobProgressed$.next({
      type: 'job.progressed',
      id: 'evt-1',
      occurredAt: '2026-12-01T10:00:00Z',
      payload: {
        jobId: 'job-1',
        imageId: 'img-1',
        userId: 'user-1',
        progress: 40,
        occurredAt: '2026-12-01T10:00:00Z',
      },
    });

    expect(service.getProgress('img-1')).toBe(40);
    expect(localSetSpy).not.toHaveBeenCalled();

    jobStatusChanged$.next({
      type: 'job.status_changed',
      id: 'evt-2',
      occurredAt: '2026-12-01T10:00:05Z',
      payload: {
        jobId: 'job-1',
        imageId: 'img-1',
        userId: 'user-1',
        currentStatus: 'COMPLETED',
      },
    });

    expect(service.getProgress('img-1')).toBeNull();

    jobProgressed$.next({
      type: 'job.progressed',
      id: 'evt-3',
      occurredAt: '2026-12-01T10:01:00Z',
      payload: {
        jobId: 'job-2',
        imageId: 'img-2',
        userId: 'user-1',
        progress: 70,
        occurredAt: '2026-12-01T10:01:00Z',
      },
    });
    expect(service.getProgress('img-2')).toBe(70);

    user$.next(null);
    expect(service.getProgress('img-2')).toBeNull();
  });

  it('calcula o contador do lote ("3 de 12 concluídas") a partir dos jobs de POST /jobs', () => {
    const response: JobAcceptedResponse = {
      jobId: 'job-0',
      status: 'QUEUED',
      queuedAt: '2026-12-01T10:00:00Z',
      jobs: Array.from({ length: 12 }, (_, i) => ({
        id: `job-${i}`,
        jobId: `job-${i}`,
        imageId: `img-${i}`,
        modelId: 'espcn-enhance',
        modelType: 'ENHANCE' as const,
        parameters: { scale: 2 },
        status: 'QUEUED' as const,
        sequence: 1,
        queuedAt: '2026-12-01T10:00:00Z',
      })),
    };

    service.registerBatch(response);
    expect(service.batchProgress()?.counterLabel).toBe('0 de 12 concluídas');
    expect(service.batchProgress()?.isDone).toBeFalse();

    for (let i = 0; i < 3; i++) {
      jobStatusChanged$.next({
        type: 'job.status_changed',
        id: `done-${i}`,
        occurredAt: '2026-12-01T10:00:05Z',
        payload: {
          jobId: `job-${i}`,
          imageId: `img-${i}`,
          userId: 'user-1',
          currentStatus: 'COMPLETED',
        },
      });
    }

    const mid = service.batchProgress();
    expect(mid?.completed).toBe(3);
    expect(mid?.total).toBe(12);
    expect(mid?.counterLabel).toBe('3 de 12 concluídas');
    expect(mid?.isDone).toBeFalse();

    service.dismissBatch();
    expect(service.batchProgress()).toBeNull();
  });
});
