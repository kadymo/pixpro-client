import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { Project } from '../../models/project.model';
import { AuthService } from '../../services/auth/auth.service';
import { ProjectService } from '../../services/project/project.service';
import { ProjectSidebarComponent } from './project-sidebar.component';

describe('ProjectSidebarComponent', () => {
  const project: Project = {
    id: '976f3e0e-1d9e-40c0-8eb8-04e263224ac5',
    name: 'Fotos da praia',
    description: null,
    imageCount: 7,
    createdAt: '2026-11-28T12:00:00.000Z',
    updatedAt: '2026-11-28T12:00:00.000Z',
  };

  let session: BehaviorSubject<{ token: string } | null>;
  let service: jasmine.SpyObj<ProjectService>;

  beforeEach(() => {
    session = new BehaviorSubject<{ token: string } | null>({
      token: 'test-token',
    });

    service = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['list'],
    );

    service.list.and.returnValue(of([project]));

    TestBed.configureTestingModule({
      imports: [ProjectSidebarComponent],
      providers: [
        {
          provide: AuthService,
          useValue: { currentUser$: session.asObservable() },
        },
        {
          provide: ProjectService,
          useValue: service,
        },
      ],
    });
  });

  it('mostra carregamento e depois exibe nome e contagem', () => {
    const pending = new Subject<Project[]>();
    service.list.and.returnValue(pending);

    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Carregando projetos',
    );

    pending.next([project]);
    pending.complete();
    fixture.detectChanges();

    const button: HTMLButtonElement =
      fixture.nativeElement.querySelector(
        '[aria-label="Fotos da praia, 7 imagens"]',
      );

    expect(button).not.toBeNull();
    expect(button.textContent).toContain('7');
  });

  it('mostra estado vazio', () => {
    service.list.and.returnValue(of([]));

    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Você ainda não tem projetos.',
    );
  });

  it('permite tentar novamente após uma falha', () => {
    service.list.and.returnValues(
      throwError(() => new Error('Unavailable')),
      of([project]),
    );

    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]'))
      .not.toBeNull();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];

    buttons
      .find((button) => button.textContent?.includes('Tentar novamente'))!
      .click();

    fixture.detectChanges();

    expect(service.list).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('[role="alert"]'))
      .toBeNull();
    expect(fixture.componentInstance.projects()).toEqual([project]);
  });

  it('emite o projeto selecionado e destaca o filtro ativo', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const selected = jasmine.createSpy('selected');

    fixture.componentInstance.projectSelected.subscribe(selected);
    fixture.componentRef.setInput('selectedProjectId', project.id);
    fixture.detectChanges();

    const button: HTMLButtonElement =
      fixture.nativeElement.querySelector(
        '[aria-label="Fotos da praia, 7 imagens"]',
      );

    expect(button.getAttribute('aria-pressed')).toBe('true');

    button.click();

    expect(selected).toHaveBeenCalledWith(project.id);
  });

  it('cancela a consulta e limpa os projetos ao sair', () => {
    const pending = new Subject<Project[]>();
    service.list.and.returnValue(pending);

    const fixture = TestBed.createComponent(ProjectSidebarComponent);

    expect(pending.observed).toBeTrue();

    session.next(null);

    expect(pending.observed).toBeFalse();
    expect(fixture.componentInstance.projects()).toEqual([]);
    expect(fixture.componentInstance.loading()).toBeFalse();
    expect(fixture.componentInstance.signedIn()).toBeFalse();
  });

  it('abre a criação e permite fechar o formulário', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const component = fixture.componentInstance;

    component.openCreate();
    fixture.detectChanges();

    expect(component.editorOpen()).toBeTrue();
    expect(component.editingProject()).toBeNull();

    expect(
      fixture.nativeElement.querySelector('app-project-form'),
    ).not.toBeNull();

    component.closeEditor();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('app-project-form'),
    ).toBeNull();
  });

  it('atualiza o projeto salvo sem alterar o filtro selecionado', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const component = fixture.componentInstance;
    const selected = jasmine.createSpy('selected');

    component.projectSelected.subscribe(selected);
    component.openEdit(project);

    const updated = {
      ...project,
      name: 'Fotos selecionadas',
    };

    service.list.and.returnValue(of([updated]));

    component.onProjectSaved(updated);

    expect(component.projects()).toEqual([updated]);
    expect(component.editorOpen()).toBeFalse();
    expect(component.notice()).toBe('Projeto atualizado.');
    expect(selected).not.toHaveBeenCalled();
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('remove o projeto excluído e notifica a galeria', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const component = fixture.componentInstance;
    const deleted = jasmine.createSpy('deleted');

    component.projectDeleted.subscribe(deleted);
    component.openDelete(project);

    service.list.and.returnValue(of([]));

    component.onProjectDeleted(project.id);

    expect(component.projects()).toEqual([]);
    expect(component.deleteTarget()).toBeNull();
    expect(deleted).toHaveBeenCalledWith(project.id);
    expect(component.notice()).toContain('Projeto excluído');
  });

  it('cancelar a exclusão mantém o projeto na lista', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const component = fixture.componentInstance;

    component.openDelete(project);
    component.closeDelete();

    expect(component.deleteTarget()).toBeNull();
    expect(component.projects()).toEqual([project]);
  });
});
