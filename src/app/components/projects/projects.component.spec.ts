import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { Project } from '../../models/project.model';
import { ImageResponse } from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageService } from '../../services/image/image.service';
import { ProjectService } from '../../services/project/project.service';
import { ProjectsComponent } from './projects.component';

describe('ProjectsComponent', () => {
  const project: Project = {
    id: '976f3e0e-1d9e-40c0-8eb8-04e263224ac5',
    name: 'Fotos da praia',
    description: 'Viagem',
    imageCount: 1,
    createdAt: '2026-11-28T12:00:00.000Z',
    updatedAt: '2026-11-28T12:00:00.000Z',
  };

  const response: ImageResponse = {
    items: [
      {
        id: 'image-1',
        originalFilename: 'praia.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        status: 'COMPLETED',
        projectId: project.id,
        url: '',
        thumbnailUrl: '',
        createdAt: '2026-11-28T12:00:00.000Z',
      },
    ],
    meta: {
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    },
  };

  let session: BehaviorSubject<{ token: string } | null>;
  let projects: jasmine.SpyObj<ProjectService>;
  let images: jasmine.SpyObj<ImageService>;

  beforeEach(() => {
    session = new BehaviorSubject<{ token: string } | null>({
      token: 'test-token',
    });

    projects = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['list', 'create', 'update', 'delete', 'assignImages', 'unassignImage'],
    );

    images = jasmine.createSpyObj<ImageService>(
      'ImageService',
      ['getAllImages', 'imageSource'],
    );

    projects.list.and.returnValue(of([project]));
    images.getAllImages.and.returnValue(of(response));
    images.imageSource.and.returnValue(of(null));

    TestBed.configureTestingModule({
      imports: [ProjectsComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { currentUser$: session.asObservable() },
        },
        { provide: ProjectService, useValue: projects },
        { provide: ImageService, useValue: images },
      ],
    });
  });

  it('exibe os cards dos projetos', () => {
    const fixture = TestBed.createComponent(ProjectsComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Fotos da praia');
    expect(fixture.nativeElement.textContent).toContain('Viagem');
    expect(
      fixture.nativeElement.querySelector(
        '[aria-label="Abrir projeto Fotos da praia"]',
      ),
    ).not.toBeNull();
  });

  it('mostra estado vazio', () => {
    projects.list.and.returnValue(of([]));

    const fixture = TestBed.createComponent(ProjectsComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Você ainda não tem projetos.',
    );
  });

  it('permite recuperar a listagem após falha', () => {
    projects.list.and.returnValues(
      throwError(() => new Error('Unavailable')),
      of([project]),
    );

    const fixture = TestBed.createComponent(ProjectsComponent);
    const component = fixture.componentInstance;

    expect(component.error()).not.toBeNull();

    component.reloadProjects();

    expect(component.error()).toBeNull();
    expect(component.projects()).toEqual([project]);
  });

  it('abre a criação e recebe o projeto salvo', () => {
    const fixture = TestBed.createComponent(ProjectsComponent);
    const component = fixture.componentInstance;

    component.openCreate();

    expect(component.editorOpen()).toBeTrue();
    expect(component.editingProject()).toBeNull();

    component.onSaved(project);

    expect(component.editorOpen()).toBeFalse();
    expect(component.notice()).toBe('Projeto criado.');
  });

  it('consulta as imagens do projeto aberto', fakeAsync(() => {
    const fixture = TestBed.createComponent(ProjectsComponent);
    const component = fixture.componentInstance;

    component.openProject(project);
    tick(0);

    expect(images.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      project.id,
    );
    expect(component.images()).toEqual(response.items);

    fixture.destroy();
  }));

  it('consulta imagens sem projeto', fakeAsync(() => {
    const fixture = TestBed.createComponent(ProjectsComponent);

    fixture.componentInstance.openUnassigned();
    tick(0);

    expect(images.getAllImages).toHaveBeenCalledWith(
      1,
      20,
      undefined,
      'none',
    );

    fixture.destroy();
  }));

  it('seleciona a imagem da prévia para movimentação', fakeAsync(() => {
    const fixture = TestBed.createComponent(ProjectsComponent);
    const component = fixture.componentInstance;

    component.openProject(project);
    tick(0);

    component.openPreview(response.items[0]);
    component.prepareMoveFromPreview();

    expect(component.selectedImages()).toEqual(response.items);
    expect(component.previewImage()).toBeNull();

    fixture.destroy();
  }));

  it('limpa os dados e interrompe consultas no logout', fakeAsync(() => {
    const fixture = TestBed.createComponent(ProjectsComponent);
    const component = fixture.componentInstance;

    component.openProject(project);
    tick(0);

    session.next(null);
    tick(4000);

    expect(component.projects()).toEqual([]);
    expect(component.images()).toEqual([]);
    expect(component.selectedImages()).toEqual([]);
    expect(component.activeView()).toBeNull();
    expect(images.getAllImages).toHaveBeenCalledTimes(1);

    fixture.destroy();
  }));

  it('preserva as imagens não confirmadas após uma operação parcial', fakeAsync(() => {
    const fixture = TestBed.createComponent(ProjectsComponent);
    const component = fixture.componentInstance;

    component.openProject(project);
    tick(0);

    const first = response.items[0];
    const second = { ...first, id: 'image-2' };

    component.selectedImages.set([first, second]);

    component.onImagesChanged({
      imageIds: [first.id],
      message: 'Uma imagem atualizada.',
    });

    expect(component.selectedImages()).toEqual([second]);

    fixture.destroy();
  }));
});
