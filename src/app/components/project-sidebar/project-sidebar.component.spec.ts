import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
        provideRouter([]),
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

  it('mostra carregamento e depois nome e contagem', () => {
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

    const button = fixture.nativeElement.querySelector(
      '[aria-label="Fotos da praia, 7 imagens"]',
    ) as HTMLButtonElement;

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

  it('permite tentar novamente após falha', () => {
    service.list.and.returnValues(
      throwError(() => new Error('Unavailable')),
      of([project]),
    );

    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[role="alert"]'),
    ).not.toBeNull();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];

    buttons
      .find((button) =>
        button.textContent?.includes('Tentar novamente'),
      )!
      .click();

    fixture.detectChanges();

    expect(service.list).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.projects()).toEqual([project]);

    expect(
      fixture.nativeElement.querySelector('[role="alert"]'),
    ).toBeNull();
  });

  it('seleciona um projeto e destaca o filtro ativo', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const selected = jasmine.createSpy('selected');

    fixture.componentInstance.projectSelected.subscribe(selected);
    fixture.componentRef.setInput('selectedProjectId', project.id);
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector(
      '[aria-label="Fotos da praia, 7 imagens"]',
    ) as HTMLButtonElement;

    expect(button.getAttribute('aria-pressed')).toBe('true');

    button.click();

    expect(selected).toHaveBeenCalledWith(project.id);
  });

  it('permite selecionar todas as imagens ou imagens sem projeto', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    const selected = jasmine.createSpy('selected');

    fixture.componentInstance.projectSelected.subscribe(selected);
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];

    buttons
      .find((button) =>
        button.textContent?.includes('Todas as imagens'),
      )!
      .click();

    expect(selected).toHaveBeenCalledWith(undefined);

    buttons
      .find((button) =>
        button.textContent?.includes('Sem projeto'),
      )!
      .click();

    expect(selected).toHaveBeenCalledWith('none');
  });

  it('oferece navegação para gerenciamento sem controles de edição', () => {
    const fixture = TestBed.createComponent(ProjectSidebarComponent);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const link = root.querySelector(
      'a[href="/projects"]',
    );

    expect(link?.textContent).toContain('Gerenciar projetos');
    expect(root.querySelector('app-project-form')).toBeNull();
    expect(root.querySelector('app-project-delete-dialog')).toBeNull();

    const buttonTexts = Array.from(
      root.querySelectorAll('button'),
    ).map((button) => button.textContent?.trim());

    expect(buttonTexts).not.toContain('Novo projeto');
    expect(buttonTexts).not.toContain('Editar');
    expect(buttonTexts).not.toContain('Excluir');
  });

  it('cancela a consulta e limpa os projetos no logout', () => {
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
});
