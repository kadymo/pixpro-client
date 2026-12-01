import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { User } from '../../models/auth.model';
import {ImageResponse, ImageResult, ImageStatus} from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageService } from '../../services/image/image.service';
import { NotificationSocketService } from '../../services/notifications/notification-socket.service';
import { ProjectService } from '../../services/project/project.service';
import { GalleryComponent } from './gallery.component';
import { JobAcceptedResponse } from '../../api/generated/openapi.types';
import type {
  ImageStatusUpdatedEvent,
  JobProgressedEvent,
  JobStatusChangedEvent,
} from '../../models/notification.model';

const user: User = {
  id: 'owner',
  token: 'jwt',
  name: 'Usuário',
  email: 'usuario@example.com',
};

function pageWith(
  status: ImageStatus,
  page = 1,
): ImageResponse {
  return {
    items: [
      {
        id: 'photo',
        originalFilename: 'foto.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        status,
        projectId: null,
        url: '',
        thumbnailUrl: '',
        createdAt: '2026-11-19T12:00:00Z',
      },
    ],
    meta: {
      page,
      limit: 20,
      total: 21,
      totalPages: 2,
      hasNext: page === 1,
      hasPrev: page === 2,
    },
  };
}

function pageOf(count: number): ImageResponse {
  return {
    items: Array.from({ length: count }, (_, i) => ({
      id: `photo-${i}`,
      originalFilename: `foto-${i}.png`,
      mimeType: 'image/png',
      sizeBytes: 100,
      status: 'UPLOADED' as ImageStatus,
      projectId: null,
      url: '',
      thumbnailUrl: '',
      createdAt: '2026-11-19T12:00:00Z',
    })),
    meta: { page: 1, limit: 20, total: count, totalPages: 1, hasNext: false, hasPrev: false },
  };
}

describe('GalleryComponent', () => {
  let session: BehaviorSubject<User | null>;
  let service: jasmine.SpyObj<ImageService>;
  let fallbackActive$: BehaviorSubject<boolean>;
  let imageStatusUpdated$: Subject<ImageStatusUpdatedEvent>;
  let jobStatusChanged$: Subject<JobStatusChangedEvent>;
  let jobProgressed$: Subject<JobProgressedEvent>;
  let reconnected$: Subject<void>;

  beforeEach(() => {
    session = new BehaviorSubject<User | null>(user);
    fallbackActive$ = new BehaviorSubject<boolean>(false);
    imageStatusUpdated$ = new Subject<ImageStatusUpdatedEvent>();
    jobStatusChanged$ = new Subject<JobStatusChangedEvent>();
    jobProgressed$ = new Subject<JobProgressedEvent>();
    reconnected$ = new Subject<void>();

    service = jasmine.createSpyObj<ImageService>('ImageService', [
      'getAllImages',
      'getImageSummary',
      'imageSource',
      'listTags',
      'replaceTags',
      'waitForTags',
      'getImage'
    ]);

    service.imageSource.and.returnValue(of(null));
    service.listTags.and.returnValue(of([]));
    service.getImageSummary.and.returnValue(of(pageWith('COMPLETED').items[0]));
    service.getImage.and.returnValue(of({ ...pageOf(1).items[0], results: [] }));
    TestBed.configureTestingModule({
      imports: [GalleryComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser$: session.asObservable(),
          },
        },
        {
          provide: ImageService,
          useValue: service,
        },
        {
          provide: NotificationSocketService,
          useValue: {
            fallbackActive$: fallbackActive$.asObservable(),
            imageStatusUpdated$: imageStatusUpdated$.asObservable(),
            jobStatusChanged$: jobStatusChanged$.asObservable(),
            jobProgressed$: jobProgressed$.asObservable(),
            reconnected$: reconnected$.asObservable(),
          },
        },
        {
          provide: ProjectService,
          useValue: {
            list: jasmine.createSpy('list').and.returnValue(of([])),
          },
        },
      ],
    });
  });
  it('carrega os resultados ao abrir a prévia e recarrega quando o status muda', fakeAsync(() => {
    const result: ImageResult = {
      id: 'result-1',
      jobId: 'job-1',
      modelId: 'yolo11n-detect',
      modelType: 'OBJECT_DETECTION',
      thumbnailUrl: '',
      mimeType: 'image/png',
      sizeBytes: 10,
      width: 10,
      height: 10,
      detections: [{ class: 'pessoa', confidence: 0.9, bbox: [0, 0, 1, 1] }],
      createdAt: '2026-11-19T12:05:00Z',
    };
    service.getAllImages.and.returnValues(
      of(pageWith('PROCESSING')),
      of(pageWith('COMPLETED')),
    );
    service.getImage.and.returnValue(
      of({ ...pageWith('COMPLETED').items[0], results: [result] }),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;

    tick(0);
    fixture.detectChanges();
    component.openImage(component.images()[0]);

    expect(service.getImage).toHaveBeenCalledOnceWith('photo');
    expect(component.results()).toEqual([result]);

    imageStatusUpdated$.next({
      type: 'image.status_updated',
      id: '100',
      occurredAt: '2026-11-19T12:05:00Z',
      payload: {
        imageId: 'photo',
        userId: 'owner',
        currentStatus: 'COMPLETED',
      },
    });
    tick(0);
    expect(service.getImage).toHaveBeenCalledTimes(2);

    fixture.destroy();
  }));

  it('atualiza o selo em tempo real via WebSocket sem fazer polling contínuo (US-3.2)', fakeAsync(() => {
    service.getAllImages.and.returnValue(of(pageWith('QUEUED')));
    service.getImageSummary.and.returnValue(
      of({
        ...pageWith('COMPLETED').items[0],
        resultUrl: '/api/images/files?key=result.png',
      }),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const root = fixture.nativeElement as HTMLElement;

    tick(0);
    fixture.detectChanges();

    const card = root.querySelector('li');
    expect(card?.querySelector('[data-status="QUEUED"]')?.textContent).toContain('Na fila');

    // Sem polling após 10 s quando WebSocket está ativo
    tick(10_000);
    expect(service.getAllImages).toHaveBeenCalledTimes(1);

    jobStatusChanged$.next({
      type: 'job.status_changed',
      id: '101',
      occurredAt: '2026-11-30T18:00:00Z',
      payload: {
        jobId: 'job-1',
        imageId: 'photo',
        userId: 'owner',
        currentStatus: 'PROCESSING',
      },
    });
    fixture.detectChanges();
    expect(root.querySelector('li')).toBe(card);
    expect(root.querySelector('[data-status="PROCESSING"]')?.textContent).toContain('Processando');

    imageStatusUpdated$.next({
      type: 'image.status_updated',
      id: '102',
      occurredAt: '2026-11-30T18:00:02Z',
      payload: {
        imageId: 'photo',
        userId: 'owner',
        currentStatus: 'COMPLETED',
      },
    });
    tick(0);
    fixture.detectChanges();

    expect(root.querySelector('[data-status="COMPLETED"]')?.textContent).toContain('Concluída');
    expect(service.getImageSummary).toHaveBeenCalledOnceWith('photo');
    expect(service.getAllImages).toHaveBeenCalledTimes(1);

    fixture.destroy();
  }));

  it('ativa polling de 3 s em modo fallback, preserva a lista durante falha transitória e para ao reconectar', fakeAsync(() => {
    fallbackActive$.next(true);
    service.getAllImages.and.returnValues(
      of(pageWith('QUEUED')),
      throwError(() => new HttpErrorResponse({ status: 503 })),
      of(pageWith('PROCESSING')),
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const root = fixture.nativeElement as HTMLElement;

    tick(0);
    fixture.detectChanges();

    const card = root.querySelector('li');

    expect(
      card?.querySelector('[data-status="QUEUED"]')?.textContent,
    ).toContain('Na fila');

    tick(3000);
    fixture.detectChanges();

    expect(root.querySelector('li')).toBe(card);
    expect(root.textContent).toContain('Tentando novamente');

    tick(3000);
    fixture.detectChanges();

    expect(
      root.querySelector('[data-status="PROCESSING"]')?.textContent,
    ).toContain('Processando');

    tick(3000);
    fixture.detectChanges();

    expect(root.querySelector('li')).toBe(card);

    expect(
      root.querySelector('[data-status="COMPLETED"]')?.textContent,
    ).toContain('Concluída');

    // Reconexão do WebSocket desliga o polling de fallback
    fallbackActive$.next(false);
    tick(9000);

    fixture.destroy();

    expect(service.getAllImages).toHaveBeenCalledTimes(4);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      undefined,
      undefined,
    );
  }));

  it('troca o filtro e a página sem aceitar a resposta da consulta anterior', fakeAsync(() => {
    const oldPage = new Subject<ImageResponse>();

    service.getAllImages.and.returnValues(
      oldPage,
      of(pageWith('QUEUED')),
      of(pageWith('QUEUED', 2)),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(0);

    fixture.componentInstance.setStatus('QUEUED');

    expect(oldPage.observed).toBeFalse();

    tick(0);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      'QUEUED',
      undefined,
      undefined,
    );

    fixture.componentInstance.loadImages(2);

    tick(0);
    fixture.detectChanges();

    expect(service.getAllImages).toHaveBeenCalledWith(
      2,
      20,
      'QUEUED',
      undefined,
      undefined,
    );

    const root = fixture.nativeElement as HTMLElement;

    expect(
      root.textContent?.replace(/\s+/g, ' '),
    ).toContain('Página 2 de 2');

    fixture.destroy();
  }));

  it('carrega sugestões, salva a lista normalizada e filtra a galeria no servidor', fakeAsync(() => {
    const page = pageWith('COMPLETED');
    const image = page.items[0];
    service.getAllImages.and.returnValue(of(page));
    service.listTags.and.returnValue(of([{ tag: 'viagem', imageCount: 1 }]));
    service.replaceTags.and.returnValue(of({ tags: ['viagem'] }));
    service.waitForTags.and.returnValue(of({ ...image, tags: ['viagem'] }));

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;
    tick(0);
    fixture.detectChanges();
    component.openImage(image);
    component.tagInput.set(' ViAGEM ');
    component.saveTags();
    expect(service.replaceTags).toHaveBeenCalledWith(image.id, ['viagem']);
    expect(service.waitForTags).toHaveBeenCalledWith(image.id, ['viagem']);
    expect(component.tagMessage()).toBe('Etiquetas salvas.');
    expect(component.tagOptions()).toContain({ value: 'viagem', label: 'viagem (1)' });

    component.setTag('viagem');
    tick(0);
    expect(service.getAllImages).toHaveBeenCalledWith(1, 20, undefined, undefined, 'viagem');
    fixture.destroy();
  }));

  it('limpa a conta anterior e para de consultar no logout', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const root = fixture.nativeElement as HTMLElement;

    tick(0);
    fixture.detectChanges();

    expect(
      root.querySelector('[data-status="COMPLETED"]'),
    ).not.toBeNull();

    session.next(null);

    tick(4000);
    fixture.detectChanges();

    expect(root.querySelector('li')).toBeNull();

    expect(root.textContent).toContain(
      'Entre para ver suas imagens',
    );

    expect(service.getAllImages).toHaveBeenCalledTimes(1);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      undefined,
      undefined,
    );

    fixture.destroy();
  }));

  it('interrompe o polling e pede login quando a sessão expira', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      throwError(
        () => new HttpErrorResponse({ status: 401 }),
      ),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(6000);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('Sua sessão expirou');

    expect(service.getAllImages).toHaveBeenCalledTimes(1);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      undefined,
      undefined,
    );

    fixture.destroy();
  }));

  it('fecha o modal de prévia ao abrir o painel de processamento pela imagem', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(0);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const image = component.images()[0];

    component.openImage(image);

    expect(component.selectedImage()?.id).toBe(image.id);

    component.openProcessPanel(image);

    expect(component.selectedImage()).toBeNull();

    expect(
      component.processTargetImages()?.map((item) => item.id),
    ).toEqual([image.id]);

    fixture.destroy();
  }));

  it('cancela a consulta anterior ao selecionar um projeto', fakeAsync(() => {
    const projectId = '976f3e0e-1d9e-40c0-8eb8-04e263224ac5';
    const oldRequest = new Subject<ImageResponse>();

    service.getAllImages.and.returnValues(
      oldRequest,
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(0);

    expect(oldRequest.observed).toBeTrue();

    fixture.componentInstance.setProject(projectId);

    expect(oldRequest.observed).toBeFalse();

    tick(0);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      projectId,
      undefined,
    );

    fixture.destroy();
  }));

  it('preserva o filtro sem projeto durante a paginação', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(0);

    fixture.componentInstance.setProject('none');

    tick(0);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      'none',
      undefined,
    );

    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED', 2)),
    );

    fixture.componentInstance.loadImages(2);

    tick(0);

    expect(service.getAllImages).toHaveBeenCalledWith(
      2,
      20,
      undefined,
      'none',
      undefined,
    );

    fixture.destroy();
  }));


  it('continua sincronizando imagens concluídas e para ao destruir a galeria', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(0);
    tick(2000);

    expect(service.getAllImages).toHaveBeenCalledTimes(2);

    fixture.destroy();
    tick(4000);

    expect(service.getAllImages).toHaveBeenCalledTimes(2);
  }));

  it('exibe seleção para IA sem controles de organização de projetos', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);

    tick(0);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    expect(
      root.querySelector('input[aria-label^="Selecionar para IA:"]'),
    ).not.toBeNull();

    expect(
      root.querySelector('input[aria-label^="Selecionar para projeto:"]'),
    ).toBeNull();

    expect(
      root.querySelector('app-project-image-actions'),
    ).toBeNull();

    expect(
      root.querySelector('app-project-sidebar'),
    ).not.toBeNull();

    expect(
      root.querySelector('a[href="/projects"]'),
    ).not.toBeNull();

    fixture.destroy();
  }));


  describe('seleção múltipla para IA (S-2.3)', () => {
    function setup(count: number) {
      service.getAllImages.and.returnValue(of(pageOf(count)));
      const fixture = TestBed.createComponent(GalleryComponent);
      tick(0);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const boxes = Array.from(
        root.querySelectorAll<HTMLInputElement>('input[aria-label^="Selecionar para IA:"]'),
      );
      return { fixture, root, boxes };
    }

    it('marca imagens, atualiza a contagem e abre o painel com as selecionadas', fakeAsync(() => {
      const { fixture, boxes } = setup(3);

      boxes[0].click();
      boxes[2].click();
      fixture.detectChanges();
      expect(fixture.componentInstance.selectedProcessingImages().length).toBe(2);

      fixture.componentInstance.openBatchProcessPanel();
      expect(fixture.componentInstance.processTargetImages()?.map((i) => i.id)).toEqual([
        'photo-0',
        'photo-2',
      ]);
      fixture.destroy();
    }));

    it('bloqueia a 11ª imagem: máximo de 10 por lote', fakeAsync(() => {
      const { fixture, boxes } = setup(12);

      boxes.slice(0, 10).forEach((box) => box.click());
      fixture.detectChanges();

      expect(fixture.componentInstance.selectedProcessingImages().length).toBe(10);
      expect(boxes[10].disabled).toBeTrue();
      expect(boxes[0].disabled).toBeFalse();
      fixture.destroy();
    }));

    it('após o envio, atualiza cada imagem com o seu job, resume o resultado e limpa a seleção', fakeAsync(() => {
      const { fixture, boxes } = setup(2);
      const component = fixture.componentInstance;
      boxes.forEach((box) => box.click());

      const response: JobAcceptedResponse = {
        jobId: 'job-0',
        status: 'QUEUED',
        queuedAt: '2026-11-20T12:01:00Z',
        jobs: ['photo-0', 'photo-1'].map((imageId, i) => ({
          id: `job-${i}`,
          jobId: `job-${i}`,
          imageId,
          modelId: 'espcn-enhance',
          modelType: 'ENHANCE' as const,
          parameters: { scale: 2 },
          status: 'QUEUED' as const,
          sequence: 1,
          queuedAt: '2026-11-20T12:01:00Z',
        })),
      };

      component.onJobCreated(response);

      expect(component.images().map((img) => img.latestJobId)).toEqual(['job-0', 'job-1']);
      expect(component.images().every((img) => img.status === 'QUEUED')).toBeTrue();
      expect(component.batchSummary()).toBe('2 imagens na fila');
      expect(component.selectedProcessingImages().length).toBe(0);
      fixture.destroy();
    }));

    it('descarta a seleção ao trocar de página', fakeAsync(() => {
      const { fixture, boxes } = setup(3);
      boxes[0].click();
      expect(fixture.componentInstance.selectedProcessingImages().length).toBe(1);

      fixture.componentInstance.loadImages(2);
      tick(0);

      expect(fixture.componentInstance.selectedProcessingImages().length).toBe(0);
      fixture.destroy();
    }));

    it('exibe barra de progresso ao receber job.progressed e mostra apenas "Processando…" sem barra quando não há progresso em memória (US-3.3)', fakeAsync(() => {
      service.getAllImages.and.returnValue(of(pageWith('PROCESSING')));

      const fixture = TestBed.createComponent(GalleryComponent);
      const root = fixture.nativeElement as HTMLElement;

      tick(0);
      fixture.detectChanges();

      // Sem evento job.progressed em memória (ex.: após reload), a barra some e o selo exibe "Processando…" sem percentual nem duplicação
      expect(root.querySelector('[role="progressbar"]')).toBeNull();
      expect(root.querySelector('[data-testid="processing-progress-percent"]')).toBeNull();
      expect(root.querySelector('[data-status="PROCESSING"]')?.textContent?.trim()).toBe('Processando…');

      // Ao receber job.progressed via WebSocket, exibe barra com percentual no cartão e na prévia
      jobProgressed$.next({
        type: 'job.progressed',
        id: 'prog-1',
        occurredAt: '2026-12-01T10:00:00Z',
        payload: {
          jobId: 'job-1',
          imageId: 'photo',
          userId: 'owner',
          progress: 60,
          occurredAt: '2026-12-01T10:00:00Z',
        },
      });
      fixture.detectChanges();

      const progressBar = root.querySelector('[role="progressbar"]');
      expect(progressBar?.getAttribute('aria-valuenow')).toBe('60');
      expect(root.querySelector('[data-testid="processing-progress-percent"]')?.textContent).toContain('60%');

      fixture.destroy();
    }));

    it('exibe contador de lote ("X de 5 concluídas") e atualiza conforme os jobs concluem (US-3.3)', fakeAsync(() => {
      const { fixture, boxes } = setup(5);
      const component = fixture.componentInstance;
      const root = fixture.nativeElement as HTMLElement;
      boxes.forEach((box) => box.click());

      const response: JobAcceptedResponse = {
        jobId: 'job-0',
        status: 'QUEUED',
        queuedAt: '2026-12-01T10:00:00Z',
        jobs: Array.from({ length: 5 }, (_, i) => ({
          id: `job-${i}`,
          jobId: `job-${i}`,
          imageId: `photo-${i}`,
          modelId: 'espcn-enhance',
          modelType: 'ENHANCE' as const,
          parameters: { scale: 2 },
          status: 'QUEUED' as const,
          sequence: 1,
          queuedAt: '2026-12-01T10:00:00Z',
        })),
      };

      component.onJobCreated(response);
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="batch-progress-counter"]')?.textContent).toContain('0 de 5 concluídas');

      for (let i = 0; i < 3; i++) {
        jobStatusChanged$.next({
          type: 'job.status_changed',
          id: `evt-${i}`,
          occurredAt: '2026-12-01T10:00:05Z',
          payload: {
            jobId: `job-${i}`,
            imageId: `photo-${i}`,
            userId: 'owner',
            currentStatus: 'COMPLETED',
          },
        });
      }
      fixture.detectChanges();

      expect(root.querySelector('[data-testid="batch-progress-counter"]')?.textContent).toContain('3 de 5 concluídas');
      fixture.destroy();
    }));
  });
});
