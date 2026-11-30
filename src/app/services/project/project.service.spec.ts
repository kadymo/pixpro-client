import {
  HttpErrorResponse,
  provideHttpClient,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Project } from '../../models/project.model';
import { AuthService } from '../auth/auth.service';
import { ProjectService } from './project.service';

describe('ProjectService', () => {
  const projectId = '976f3e0e-1d9e-40c0-8eb8-04e263224ac5';
  const imageId = '045fc395-303e-4516-9500-b720c98e43e0';

  const project: Project = {
    id: projectId,
    name: 'Fotos da praia',
    description: null,
    imageCount: 2,
    createdAt: '2026-11-28T12:00:00.000Z',
    updatedAt: '2026-11-28T12:00:00.000Z',
  };

  let service: ProjectService;
  let http: HttpTestingController;

  let auth: {
    currentUser: { token: string } | null;
  };

  beforeEach(() => {
    auth = {
      currentUser: { token: 'jwt-test-token' },
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: auth,
        },
      ],
    });

    service = TestBed.inject(ProjectService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lista projetos com o token e preserva imageCount', () => {
    let result: Project[] | undefined;

    service.list().subscribe((value) => {
      result = value;
    });

    const req = http.expectOne('/api/projects');

    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer jwt-test-token',
    );
    expect(req.request.headers.has('X-User-Id')).toBeFalse();

    req.flush([project]);

    expect(result).toEqual([project]);
    expect(result?.[0].imageCount).toBe(2);
  });

  it('consulta um projeto pelo identificador', () => {
    let result: Project | undefined;

    service.getById(projectId).subscribe((value) => {
      result = value;
    });

    const req = http.expectOne(`/api/projects/${projectId}`);

    expect(req.request.method).toBe('GET');

    req.flush(project);

    expect(result).toEqual(project);
  });

  it('cria um projeto com nome e descrição', () => {
    const dto = {
      name: 'Fotos da praia',
      description: 'Viagem de novembro',
    };

    let result: Project | undefined;

    service.create(dto).subscribe((value) => {
      result = value;
    });

    const req = http.expectOne('/api/projects');

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);

    req.flush(
      { ...project, description: dto.description },
      { status: 201, statusText: 'Created' },
    );

    expect(result?.id).toBe(projectId);
    expect(result?.description).toBe(dto.description);
  });

  it('renomeia sem enviar campos que não foram alterados', () => {
    service.update(projectId, {
      name: 'Fotos selecionadas',
    }).subscribe();

    const req = http.expectOne(`/api/projects/${projectId}`);

    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({
      name: 'Fotos selecionadas',
    });

    req.flush({
      ...project,
      name: 'Fotos selecionadas',
    });
  });

  it('permite limpar a descrição enviando null', () => {
    service.update(projectId, {
      description: null,
    }).subscribe();

    const req = http.expectOne(`/api/projects/${projectId}`);

    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({
      description: null,
    });

    req.flush(project);
  });

  it('exclui com a política explícita e aceita resposta 204', () => {
    let completed = false;

    service.delete(projectId, 'UNASSIGN_IMAGES').subscribe({
      complete: () => {
        completed = true;
      },
    });

    const req = http.expectOne(
      `/api/projects/${projectId}?imagePolicy=UNASSIGN_IMAGES`,
    );

    expect(req.request.method).toBe('DELETE');
    expect(req.request.params.get('imagePolicy')).toBe(
      'UNASSIGN_IMAGES',
    );

    req.flush(null, {
      status: 204,
      statusText: 'No Content',
    });

    expect(completed).toBeTrue();
  });

  it('envia os identificadores para adicionar ou mover imagens', () => {
    service.assignImages(projectId, [imageId]).subscribe();

    const req = http.expectOne(
      `/api/projects/${projectId}/images`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      imageIds: [imageId],
    });

    req.flush(null, {
      status: 204,
      statusText: 'No Content',
    });
  });

  it('remove o vínculo da imagem com o projeto', () => {
    service.unassignImage(projectId, imageId).subscribe();

    const req = http.expectOne(
      `/api/projects/${projectId}/images/${imageId}`,
    );

    expect(req.request.method).toBe('DELETE');

    req.flush(null, {
      status: 204,
      statusText: 'No Content',
    });
  });

  it('propaga erros da API para o componente', () => {
    let receivedError: HttpErrorResponse | undefined;

    service.getById(projectId).subscribe({
      next: () => fail('A requisição deveria falhar.'),
      error: (error: HttpErrorResponse) => {
        receivedError = error;
      },
    });

    const req = http.expectOne(`/api/projects/${projectId}`);

    req.flush(
      { message: 'Projeto não encontrado.' },
      { status: 404, statusText: 'Not Found' },
    );

    expect(receivedError?.status).toBe(404);
    expect(receivedError?.error.message).toBe(
      'Projeto não encontrado.',
    );
  });

  it('obtém o token atual em cada nova chamada', () => {
    service.list().subscribe();

    const first = http.expectOne('/api/projects');

    expect(first.request.headers.get('Authorization')).toBe(
      'Bearer jwt-test-token',
    );

    first.flush([]);

    auth.currentUser = { token: 'renewed-token' };

    service.list().subscribe();

    const second = http.expectOne('/api/projects');

    expect(second.request.headers.get('Authorization')).toBe(
      'Bearer renewed-token',
    );

    second.flush([]);
  });

  it('não envia Bearer undefined quando não há sessão', () => {
    auth.currentUser = null;

    service.list().subscribe();

    const req = http.expectOne('/api/projects');

    expect(req.request.headers.has('Authorization')).toBeFalse();

    req.flush([]);
  });
});
