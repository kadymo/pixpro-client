import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { EMPTY, Subscription, merge } from 'rxjs';
import type { JobAcceptedResponse, JobStatus } from '../../api/generated/openapi.types';
import type { ImageSummary } from '../../models/image.model';
import type {
  JobProgressedEvent,
  RealtimeNotificationEvent,
} from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import { NotificationSocketService } from '../notifications/notification-socket.service';

export interface JobProgressEntry {
  jobId: string;
  progress: number;
  occurredAt: string;
}

interface BatchItemState {
  jobId: string;
  imageId: string;
  status: JobStatus;
}

interface ActiveBatchState {
  items: ReadonlyArray<BatchItemState>;
}

export interface BatchProgressView {
  total: number;
  completed: number;
  failed: number;
  processing: number;
  queued: number;
  finished: number;
  isDone: boolean;
  percent: number;
  counterLabel: string;
}

const TERMINAL_JOB_STATUSES = new Set<JobStatus>([
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

function normalizeJobStatus(status: string): JobStatus | null {
  switch (status.toUpperCase()) {
    case 'QUEUED':
      return 'QUEUED';
    case 'PROCESSING':
      return 'PROCESSING';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'FAILED':
      return 'FAILED';
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return null;
  }
}

/**
 * Estado 100% em memória do progresso percentual de jobs (`job.progressed`)
 * e do acompanhamento de lotes criados via `POST /jobs` (US-3.3).
 *
 * Não persiste dados em `localStorage` ou `sessionStorage`: ao recarregar a
 * página, o estado começa vazio e imagens em `PROCESSING` exibem apenas
 * "Processando…" sem barra/percentual até chegar um novo evento ao vivo.
 */
@Injectable({
  providedIn: 'root',
})
export class ProcessingProgressService implements OnDestroy {
  private readonly notifications = inject(NotificationSocketService, {
    optional: true,
  });
  private readonly auth = inject(AuthService, { optional: true });

  private readonly progressMap = signal<ReadonlyMap<string, JobProgressEntry>>(
    new Map(),
  );
  readonly progressByImageId = this.progressMap.asReadonly();

  private readonly activeBatchState = signal<ActiveBatchState | null>(null);

  readonly batchProgress = computed<BatchProgressView | null>(() => {
    const batch = this.activeBatchState();
    if (!batch || batch.items.length === 0) {
      return null;
    }

    const progressLookup = this.progressMap();
    const total = batch.items.length;
    let completed = 0;
    let failed = 0;
    let processing = 0;
    let queued = 0;
    let weightedSum = 0;

    for (const item of batch.items) {
      if (item.status === 'COMPLETED') {
        completed += 1;
        weightedSum += 100;
      } else if (item.status === 'FAILED' || item.status === 'CANCELLED') {
        failed += 1;
        weightedSum += 100;
      } else if (item.status === 'PROCESSING') {
        processing += 1;
        const live = progressLookup.get(item.imageId)?.progress;
        weightedSum += live ?? 10;
      } else {
        queued += 1;
      }
    }

    const finished = completed + failed;
    const isDone = finished >= total;
    const percent = isDone
      ? 100
      : Math.max(0, Math.min(99, Math.round(weightedSum / total)));

    return {
      total,
      completed,
      failed,
      processing,
      queued,
      finished,
      isDone,
      percent,
      counterLabel: `${completed} de ${total} concluídas`,
    };
  });

  private readonly subscriptions = new Subscription();

  constructor() {
    if (this.notifications?.jobProgressed$) {
      this.subscriptions.add(
        this.notifications.jobProgressed$.subscribe((event) => {
          this.handleProgressEvent(event);
        }),
      );
    }

    if (this.notifications) {
      const statusStream$ = merge(
        this.notifications.jobStatusChanged$ ?? EMPTY,
        this.notifications.imageStatusUpdated$ ?? EMPTY,
      );
      this.subscriptions.add(
        statusStream$.subscribe((event) => {
          this.handleStatusEvent(event);
        }),
      );
    }

    if (this.auth?.currentUser$) {
      this.subscriptions.add(
        this.auth.currentUser$.subscribe((user) => {
          if (!user?.token) {
            this.reset();
          }
        }),
      );
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  getProgress(imageId: string): number | null {
    return this.progressMap().get(imageId)?.progress ?? null;
  }

  registerBatch(response: JobAcceptedResponse): void {
    const jobs = response.jobs ?? [];
    if (jobs.length === 0) {
      return;
    }

    // Limpa eventual progresso anterior das imagens recém-enfileiradas.
    this.progressMap.update((current) => {
      let changed = false;
      const next = new Map(current);
      for (const job of jobs) {
        if (next.delete(job.imageId)) {
          changed = true;
        }
      }
      return changed ? next : current;
    });

    if (jobs.length > 1) {
      this.activeBatchState.set({
        items: jobs.map((job) => ({
          jobId: job.jobId,
          imageId: job.imageId,
          status: job.status ?? 'QUEUED',
        })),
      });
    }
  }

  syncImages(images: ReadonlyArray<ImageSummary>): void {
    if (images.length === 0) {
      return;
    }

    const byImageId = new Map(images.map((image) => [image.id, image]));

    // Remove progresso de imagens que já saíram do estado PROCESSING.
    this.progressMap.update((current) => {
      if (current.size === 0) return current;
      let changed = false;
      const next = new Map(current);
      for (const imageId of current.keys()) {
        const img = byImageId.get(imageId);
        if (img && img.status !== 'PROCESSING') {
          next.delete(imageId);
          changed = true;
        }
      }
      return changed ? next : current;
    });

    // Sincroniza itens do lote ativo (útil também no modo fallback polling).
    this.activeBatchState.update((batch) => {
      if (!batch) return null;
      let changed = false;
      const nextItems = batch.items.map((item) => {
        const img = byImageId.get(item.imageId);
        if (!img) return item;
        if (img.latestJobId && img.latestJobId !== item.jobId) return item;

        const mapped = normalizeJobStatus(img.status);
        if (!mapped || mapped === item.status) return item;

        // Não regride item já concluído/falho por resposta REST atrasada.
        if (TERMINAL_JOB_STATUSES.has(item.status)) return item;
        if (item.status === 'PROCESSING' && mapped === 'QUEUED') return item;

        changed = true;
        return { ...item, status: mapped };
      });

      return changed ? { items: nextItems } : batch;
    });
  }

  dismissBatch(): void {
    this.activeBatchState.set(null);
  }

  reset(): void {
    this.progressMap.set(new Map());
    this.activeBatchState.set(null);
  }

  private handleProgressEvent(event: JobProgressedEvent): void {
    const rawProgress = event.payload?.progress;
    const imageId = event.payload?.imageId;
    const jobId = event.payload?.jobId;
    if (
      !imageId ||
      !jobId ||
      typeof rawProgress !== 'number' ||
      !Number.isFinite(rawProgress)
    ) {
      return;
    }

    const clamped = Math.max(0, Math.min(100, Math.round(rawProgress)));
    const occurredAt = event.payload.occurredAt || event.occurredAt;

    this.progressMap.update((current) => {
      const next = new Map(current);
      next.set(imageId, { jobId, progress: clamped, occurredAt });
      return next;
    });

    this.activeBatchState.update((batch) => {
      if (!batch) return null;
      let changed = false;
      const nextItems = batch.items.map((item) => {
        if (item.jobId !== jobId && item.imageId !== imageId) {
          return item;
        }
        if (item.status === 'QUEUED') {
          changed = true;
          return { ...item, status: 'PROCESSING' as JobStatus };
        }
        return item;
      });
      return changed ? { items: nextItems } : batch;
    });
  }

  private handleStatusEvent(event: RealtimeNotificationEvent): void {
    const imageId = event.payload?.imageId;
    const jobId = event.payload?.jobId ?? null;
    const rawStatus = String(event.payload?.currentStatus ?? '');
    if (!imageId || !rawStatus) {
      return;
    }

    const normalized = normalizeJobStatus(rawStatus);

    if (normalized !== 'PROCESSING') {
      this.progressMap.update((current) => {
        if (!current.has(imageId)) return current;
        const next = new Map(current);
        next.delete(imageId);
        return next;
      });
    }

    if (!normalized) {
      return;
    }

    this.activeBatchState.update((batch) => {
      if (!batch) return null;
      let changed = false;
      const nextItems = batch.items.map((item) => {
        const matchesJob = jobId !== null && item.jobId === jobId;
        const matchesImage = jobId === null && item.imageId === imageId;
        if (!matchesJob && !matchesImage) {
          return item;
        }
        if (TERMINAL_JOB_STATUSES.has(item.status) || item.status === normalized) {
          return item;
        }
        changed = true;
        return { ...item, status: normalized };
      });
      return changed ? { items: nextItems } : batch;
    });
  }
}
