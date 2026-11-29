import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { User } from '../../models/auth.model';
import { ImageResponse, ImageStatus } from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageService } from '../../services/image/image.service';
import { ProjectService } from '../../services/project/project.service';
import { GalleryComponent } from './gallery.component';
import { JobAcceptedResponse } from '../../api/generated/openapi.types';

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

  beforeEach(() => {
    session = new BehaviorSubject<User | null>(user);

    service = jasmine.createSpyObj<ImageService>(
      'ImageService',
      ['getAllImages', 'imageSource'],
    );

    service.imageSource.and.returnValue(of(null));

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
          provide: ProjectService,
          useValue: {
            list: jasmine.createSpy('list').and.returnValue(of([])),
          },
        },
      ],
    });
  });

  it('atualiza o mesmo card e preserva a lista durante falha transitória', fakeAsync(() => {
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

    tick(2000);
    fixture.detectChanges();

    expect(root.querySelector('li')).toBe(card);
    expect(root.textContent).toContain('Tentando novamente');

    tick(2000);
    fixture.detectChanges();

    expect(
      root.querySelector('[data-status="PROCESSING"]')?.textContent,
    ).toContain('Processando');

    tick(2000);
    fixture.detectChanges();

    expect(root.querySelector('li')).toBe(card);

    expect(
      root.querySelector('[data-status="COMPLETED"]')?.textContent,
    ).toContain('Concluída');

    fixture.destroy();
    tick(2000);

    expect(service.getAllImages).toHaveBeenCalledTimes(4);

    expect(service.getAllImages).toHaveBeenCalledWith(
      1,
      20,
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
    );

    fixture.componentInstance.loadImages(2);

    tick(0);
    fixture.detectChanges();

    expect(service.getAllImages).toHaveBeenCalledWith(
      2,
      20,
      'QUEUED',
      undefined,
    );

    const root = fixture.nativeElement as HTMLElement;

    expect(
      root.textContent?.replace(/\s+/g, ' '),
    ).toContain('Página 2 de 2');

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
    );

    fixture.destroy();
  }));

  it('volta para todas as imagens quando o projeto selecionado é excluído', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;
    const projectId = '976f3e0e-1d9e-40c0-8eb8-04e263224ac5';

    tick(0);

    component.setProject(projectId);
    tick(0);

    component.onProjectDeleted(projectId);
    tick(0);

    expect(component.projectId()).toBeUndefined();

    expect(service.getAllImages.calls.mostRecent().args).toEqual([
      1,
      20,
      undefined,
      undefined,
    ]);

    fixture.destroy();
  }));

  it('mantém outro projeto selecionado após uma exclusão', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;
    const selectedId = '976f3e0e-1d9e-40c0-8eb8-04e263224ac5';

    tick(0);

    component.setProject(selectedId);
    tick(0);

    component.onProjectDeleted(
      '58472e33-1a15-45e9-afb2-8c92f38e3381',
    );
    tick(0);

    expect(component.projectId()).toBe(selectedId);
    expect(service.getAllImages.calls.mostRecent().args).toEqual([
      1,
      20,
      undefined,
      selectedId,
    ]);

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

  it('seleciona e desmarca uma imagem', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;

    tick(0);

    const image = component.images()[0];

    component.toggleImageSelection(image);

    expect(component.isImageSelected(image.id)).toBeTrue();
    expect(component.selectedImages().length).toBe(1);

    component.toggleImageSelection(image);

    expect(component.selectedImages()).toEqual([]);

    fixture.destroy();
  }));

  it('limpa a seleção ao trocar o projeto', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;

    tick(0);

    component.toggleImageSelection(component.images()[0]);
    component.setProject('none');

    tick(0);

    expect(component.selectedImages()).toEqual([]);

    fixture.destroy();
  }));

  it('mantém selecionadas as imagens com operações não confirmadas', fakeAsync(() => {
    service.getAllImages.and.returnValue(
      of(pageWith('COMPLETED')),
    );

    const fixture = TestBed.createComponent(GalleryComponent);
    const component = fixture.componentInstance;

    tick(0);

    const first = component.images()[0];
    const second = { ...first, id: 'second-image' };

    component.selectedImages.set([first, second]);

    component.onProjectImagesChanged({
      imageIds: [first.id],
      message: 'Uma remoção confirmada.',
    });

    expect(component.selectedImages()).toEqual([second]);
    expect(component.organizationMessage()).toBe(
      'Uma remoção confirmada.',
    );

    fixture.destroy();
  }));
  describe('seleção múltipla (S-2.3)', () => {
    function setup(count: number) {
      service.getAllImages.and.returnValue(of(pageOf(count)));
      const fixture = TestBed.createComponent(GalleryComponent);
      tick(0);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const boxes = Array.from(
        root.querySelectorAll<HTMLInputElement>('[data-testid="select-image-checkbox"]'),
      );
      return { fixture, root, boxes };
    }

    it('marca imagens, mostra a barra de ações e abre o painel com as selecionadas', fakeAsync(() => {
      const { fixture, root, boxes } = setup(3);
      expect(root.querySelector('[data-testid="selection-bar"]')).toBeNull();

      boxes[0].click();
      boxes[2].click();
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="selection-bar"]')?.textContent).toContain('2 de 10');

      (root.querySelector('[data-testid="process-selected-btn"]') as HTMLButtonElement).click();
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

      expect(fixture.componentInstance.selectedImages().length).toBe(10);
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
      expect(component.selectedImages().length).toBe(0);
      fixture.destroy();
    }));

    it('descarta a seleção ao trocar de página', fakeAsync(() => {
      const { fixture, boxes } = setup(3);
      boxes[0].click();
      expect(fixture.componentInstance.selectedImages().length).toBe(1);

      fixture.componentInstance.loadImages(2);
      tick(0);

      expect(fixture.componentInstance.selectedImages().length).toBe(0);
      fixture.destroy();
    }));
  });
});
