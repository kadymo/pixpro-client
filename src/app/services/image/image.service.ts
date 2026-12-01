import { HttpClient, HttpErrorResponse, HttpEvent, HttpEventType, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  EMPTY, Observable, catchError, distinctUntilChanged, exhaustMap, filter, map, merge, of,
  switchMap, take, takeUntil, takeWhile, throwError, timeout, timer,
} from 'rxjs';
import {
  BatchUploadResult,
  IMAGE_STATUS_LABELS,
  ImageDetail,
  ImageResponse,
  ImageStatus,
  ImageSummary,
  TagCount,
  TERMINAL_IMAGE_STATUSES,
  UploadEvent,
} from '../../models/image.model';
import { baseURL } from '../../utils';
import { AuthService } from '../auth/auth.service';
import { NotificationSocketService } from '../notifications/notification-socket.service';

const FALLBACK_POLL_INTERVAL_MS = 3000;

function isImageStatus(value: unknown): value is ImageStatus {
  return typeof value === 'string' && value in IMAGE_STATUS_LABELS;
}

@Injectable({ providedIn: 'root' })
export class ImageService {
  private readonly apiUrl = baseURL('images');
  private readonly notifications = inject(NotificationSocketService, {
    optional: true,
  });

  constructor(
    private readonly http: HttpClient,
    private readonly authService: AuthService,
  ) {}

  upload(file: File, projectId?: string): Observable<UploadEvent> {
    const formData = new FormData();
    formData.append('file', file);
    if (projectId) {
      formData.append('projectId', projectId);
    }

    return this.http
      .post<ImageSummary>(this.apiUrl, formData, {
        headers: this.authHeaders(),
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        map((event: HttpEvent<ImageSummary>): UploadEvent => {
          switch (event.type) {
            case HttpEventType.UploadProgress: {
              const total = event.total ?? file.size;
              const percent = total > 0 ? Math.round((event.loaded / total) * 100) : 0;
              return { type: 'progress', percent };
            }
            case HttpEventType.Response: {
              if (!event.body) throw new Error('Resposta de upload vazia.');
              return { type: 'completed', data: event.body };
            }
            default:
              return { type: 'progress', percent: 0 };
          }
        }),
      );
  }

  uploadBatch(files: File[], projectId?: string): Observable<BatchUploadEvent> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    if (projectId) {
      formData.append('projectId', projectId);
    }

    return this.http
      .post<{ results: BatchUploadResult[] }>(`${this.apiUrl}/batch`, formData, {
        headers: this.authHeaders(),
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        map((event: HttpEvent<{ results: BatchUploadResult[] }>): BatchUploadEvent => {
          switch (event.type) {
            case HttpEventType.UploadProgress: {
              const total = event.total ?? files.reduce((size, file) => size + file.size, 0);
              const percent = total > 0 ? Math.round((event.loaded / total) * 100) : 0;
              return { type: 'progress', percent };
            }
            case HttpEventType.Response:
              if (!event.body?.results?.length) throw new Error('Resposta de upload em lote vazia.');
              return { type: 'completed', data: event.body.results };
            default:
              return { type: 'progress', percent: 0 };
          }
        }),
      );
  }

  getAllImages(
    page = 1,
    limit = 20,
    status?: ImageStatus,
    projectId?: string,
    tag?: string,
  ): Observable<ImageResponse> {
    let params = new HttpParams()
      .set('page', page)
      .set('limit', limit);

    if (status) {
      params = params.set('status', status);
    }

    if (projectId) {
      params = params.set('projectId', projectId);
    }

    if (tag) {
      params = params.set('tag', tag);
    }

    return this.http.get<ImageResponse>(this.apiUrl, {
      headers: this.authHeaders(),
      params,
    });
  }

  listTags(): Observable<TagCount[]> {
    return this.http.get<TagCount[]>(baseURL('tags'), { headers: this.authHeaders() });
  }

  replaceTags(id: string, tags: string[]): Observable<{ tags: string[] }> {
    return this.http.put<{ tags: string[] }>(
      `${this.apiUrl}/${encodeURIComponent(id)}/tags`,
      { tags },
      { headers: this.authHeaders() },
    );
  }

  waitForTags(id: string, tags: readonly string[]): Observable<ImageSummary> {
    return timer(0, 750).pipe(
      exhaustMap(() => this.getImageSummary(id).pipe(
        timeout({ first: 3500 }),
        catchError((error: unknown) =>
          error instanceof HttpErrorResponse && [401, 403].includes(error.status)
            ? throwError(() => error)
            : EMPTY,
        ),
      )),
      filter((image) => image.tags?.length === tags.length &&
        tags.every((tag, index) => image.tags?.[index] === tag)),
      timeout({ first: 12_000 }),
      take(1),
    );
  }
  getImage(id: string, options?: { refresh?: boolean }): Observable<ImageDetail> {
    const params = options?.refresh ? new HttpParams().set('refresh', '1') : undefined;
    return this.http.get<ImageDetail>(
      `${this.apiUrl}/${encodeURIComponent(id)}`,
      { headers: this.authHeaders(), ...(params ? { params } : {}) },
    );
  }

  getImageSummary(id: string): Observable<ImageSummary> {
    return this.http.get<ImageSummary>(
      `${this.apiUrl}/${encodeURIComponent(id)}/summary`,
      { headers: this.authHeaders() },
    );
  }

  watchStatus(id: string): Observable<ImageStatus> {
    const notifications = this.notifications;
    const statusSource$ = notifications
      ? notifications.fallbackActive$.pipe(
          distinctUntilChanged(),
          switchMap((fallbackActive) =>
            fallbackActive
              ? this.pollImageStatus(id)
              : this.watchStatusViaWebSocket(notifications, id),
          ),
        )
      : this.pollImageStatus(id);

    return statusSource$.pipe(
      distinctUntilChanged(),
      takeWhile((status) => !TERMINAL_IMAGE_STATUSES.includes(status), true),
      takeUntil(timer(5 * 60 * 1000)),
    );
  }

  private watchStatusViaWebSocket(
    notifications: NotificationSocketService,
    id: string,
  ): Observable<ImageStatus> {
    return merge(
      notifications.imageStatusUpdated$,
      notifications.jobStatusChanged$,
    ).pipe(
      filter((event) => event.payload.imageId === id),
      map((event) => event.payload.currentStatus),
      filter(isImageStatus),
    );
  }

  private pollImageStatus(id: string): Observable<ImageStatus> {
    return timer(0, FALLBACK_POLL_INTERVAL_MS).pipe(
      exhaustMap(() =>
        this.http
          .get<ImageSummary>(`${this.apiUrl}/${encodeURIComponent(id)}/summary`, {
            headers: this.authHeaders(),
          })
          .pipe(
            timeout({ first: 8000 }),
            map((image) => image.status),
            catchError((error: unknown) =>
              error instanceof HttpErrorResponse && [401, 403].includes(error.status)
                ? throwError(() => error)
                : EMPTY,
            ),
          ),
      ),
    );
  }

  imageSource(source: string): Observable<string | null> {
    const localPrefix = '/api/images/files?';
    if (!source.startsWith(localPrefix)) return of(source || null);

    const params = new URLSearchParams(source.slice(localPrefix.length));
    const key = params.get('key');
    if (!key) return of(null);

    return this.http
      .get(`${this.apiUrl}/files`, {
        headers: this.authHeaders(),
        responseType: 'blob',
        params: { key },
      })
      .pipe(
        timeout({ first: 8000 }),
        switchMap((file) => new Observable<string>((observer) => {
          const url = URL.createObjectURL(file);
          observer.next(url);
          return () => URL.revokeObjectURL(url);
        })),
        catchError(() => of(null)),
      );
  }

  private authHeaders(): HttpHeaders {
    const token = this.authService.currentUser?.token;
    return token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : new HttpHeaders();
  }
}

export type BatchUploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'completed'; data: BatchUploadResult[] };
