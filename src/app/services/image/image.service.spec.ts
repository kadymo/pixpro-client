import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { ImageDetail, ImageStatus, ImageSummary } from '../../models/image.model';
import type {
  ImageStatusUpdatedEvent,
  JobStatusChangedEvent,
} from '../../models/notification.model';
import { AuthService } from '../auth/auth.service';
import { NotificationSocketService } from '../notifications/notification-socket.service';
import { ImageService } from './image.service';

describe('ImageService', () => {
  const api = '/api/images';
  const image: ImageSummary = {
    id: 'photo', originalFilename: 'foto.png', mimeType: 'image/png', sizeBytes: 32,
    status: 'UPLOADED', projectId: null, url: '', thumbnailUrl: '',
    createdAt: '2026-11-19T12:00:00Z',
  };
  let service: ImageService;
  let http: HttpTestingController;
  let fallbackActive$: BehaviorSubject<boolean>;
  let imageStatusUpdated$: Subject<ImageStatusUpdatedEvent>;
  let jobStatusChanged$: Subject<JobStatusChangedEvent>;

  beforeEach(() => {
    fallbackActive$ = new BehaviorSubject<boolean>(false);
    imageStatusUpdated$ = new Subject<ImageStatusUpdatedEvent>();
    jobStatusChanged$ = new Subject<JobStatusChangedEvent>();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser: { token: 'test-token' } } },
        {
          provide: NotificationSocketService,
          useValue: {
            fallbackActive$: fallbackActive$.asObservable(),
            imageStatusUpdated$: imageStatusUpdated$.asObservable(),
            jobStatusChanged$: jobStatusChanged$.asObservable(),
          },
        },
      ],
    });
    service = TestBed.inject(ImageService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envia múltiplas imagens para o endpoint batch usando arquivos multipart', () => {
    const files = [
      new File(['primeira'], 'primeira.png', { type: 'image/png' }),
      new File(['segunda'], 'segunda.jpg', { type: 'image/jpeg' }),
    ];
    const events: unknown[] = [];

    service.uploadBatch(files).subscribe((event) => events.push(event));

    const request = http.expectOne(`${api}/batch`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer test-token',
    );
    const formData = request.request.body as FormData;
    expect((formData.getAll('files') as File[]).map((file) => file.name))
      .toEqual(files.map((file) => file.name));
    const results = [
      { filename: 'foto.png', success: true as const, image },
      {
        filename: 'segunda.jpg',
        success: true as const,
        image: { ...image, id: 'photo-2', originalFilename: 'segunda.jpg' },
      },
    ];
    request.flush({ results });

    expect(events).toContain(jasmine.objectContaining({
      type: 'completed',
      data: results,
    }));
  });

  it('watchStatus usa eventos WebSocket sem polling HTTP quando em tempo real', fakeAsync(() => {
    const seen: ImageStatus[] = [];
    const complete = jasmine.createSpy('complete');

    service.watchStatus('photo').subscribe({
      next: (status) => seen.push(status),
      complete,
    });

    tick(6000);
    http.expectNone(`${api}/photo/summary`);

    jobStatusChanged$.next({
      type: 'job.status_changed',
      id: '1',
      occurredAt: '2026-11-30T18:00:00Z',
      payload: {
        jobId: 'job-1',
        imageId: 'photo',
        userId: 'user-1',
        currentStatus: 'PROCESSING',
      },
    });

    imageStatusUpdated$.next({
      type: 'image.status_updated',
      id: '2',
      occurredAt: '2026-11-30T18:00:01Z',
      payload: {
        imageId: 'photo',
        userId: 'user-1',
        currentStatus: 'COMPLETED',
      },
    });

    expect(seen).toEqual(['PROCESSING', 'COMPLETED']);
    expect(complete).toHaveBeenCalledTimes(1);
    http.expectNone(`${api}/photo/summary`);
  }));

  it('watchStatus usa polling de 3 s em modo fallback, evita requisições simultâneas e para no estado final', fakeAsync(() => {
    fallbackActive$.next(true);

    const seen: ImageStatus[] = [];
    const complete = jasmine.createSpy('complete');
    service.watchStatus('photo').subscribe({ next: (status) => seen.push(status), complete });
    const summary = `${api}/photo/summary`;

    tick(0);
    const notReady = http.expectOne(summary);
    expect(notReady.request.headers.get('Authorization')).toBe('Bearer test-token');
    notReady.flush(null, { status: 404, statusText: 'Not Found' });

    tick(3000);
    const pending = http.expectOne(summary);
    tick(3000);
    http.expectNone(summary);
    expect(pending.cancelled).toBeFalse();
    pending.flush({ ...image, status: 'PROCESSING' });

    tick(3000);
    http.expectOne(summary).flush({ ...image, status: 'COMPLETED' });
    tick(6000);
    http.expectNone(summary);
    expect(seen).toEqual(['PROCESSING', 'COMPLETED']);
    expect(complete).toHaveBeenCalledTimes(1);
  }));

  it('usa a lista paginada com o filtro e o token', () => {
    service.getAllImages(2, 20, 'QUEUED', 'proj-1', 'família').subscribe();
    const request = http.expectOne((request) => request.url === api);
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('limit')).toBe('20');
    expect(request.request.params.get('status')).toBe('QUEUED');
    expect(request.request.params.get('projectId')).toBe('proj-1');
    expect(request.request.params.get('tag')).toBe('família');
    request.flush({ items: [], meta: { page: 2, limit: 20, total: 0, totalPages: 0, hasNext: false, hasPrev: true } });
  });

  it('consulta sugestões e envia a substituição das etiquetas com autenticação', () => {
    service.listTags().subscribe();
    const list = http.expectOne('/api/tags');
    expect(list.request.method).toBe('GET');
    expect(list.request.headers.get('Authorization')).toBe('Bearer test-token');
    list.flush([{ tag: 'viagem', imageCount: 1 }]);

    service.replaceTags('photo', []).subscribe();
    const replace = http.expectOne('/api/images/photo/tags');
    expect(replace.request.method).toBe('PUT');
    expect(replace.request.body).toEqual({ tags: [] });
    replace.flush({ tags: [] });
  });

  it('aguarda o modelo de leitura receber toda a lista de etiquetas', fakeAsync(() => {
    const projected = jasmine.createSpy('projected');
    service.waitForTags('photo', ['viagem']).subscribe(projected);
    tick(0);
    http.expectOne('/api/images/photo/summary').flush({ ...image, tags: [] });
    expect(projected).not.toHaveBeenCalled();

    tick(750);
    const updated = { ...image, tags: ['viagem'] };
    http.expectOne('/api/images/photo/summary').flush(updated);
    tick(750);
    http.expectNone('/api/images/photo/summary');
    expect(projected).toHaveBeenCalledOnceWith(updated);
  }));

  it('baixa a miniatura local com Bearer e libera a URL temporária', () => {
    const create = spyOn(URL, 'createObjectURL').and.returnValue('blob:miniatura');
    const revoke = spyOn(URL, 'revokeObjectURL');
    const render = jasmine.createSpy('render');
    const subscription = service.imageSource('/api/images/files?key=user%2Fimage%2Foriginal&thumb=true').subscribe(render);

    const request = http.expectOne((request) => request.url === `${api}/files`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    expect(request.request.params.get('key')).toBe('user/image/original');
    const file = new Blob(['imagem'], { type: 'image/png' });
    request.flush(file);

    expect(create).toHaveBeenCalledOnceWith(file);
    expect(render).toHaveBeenCalledOnceWith('blob:miniatura');
    subscription.unsubscribe();
    expect(revoke).toHaveBeenCalledOnceWith('blob:miniatura');
  });
  it('busca o detalhe da imagem com os resultados', () => {
    const detail: ImageDetail = { ...image, results: [] };
    let received: ImageDetail | undefined;

    service.getImage('photo').subscribe((value) => (received = value));

    const request = http.expectOne(`${api}/photo`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush(detail);

    expect(received).toEqual(detail);
  });
});
