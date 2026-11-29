import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Subject,
  catchError,
  of,
  startWith,
  switchMap,
  timeout,
} from 'rxjs';
import { Project } from '../../models/project.model';
import { AuthService } from '../../services/auth/auth.service';
import { ProjectService } from '../../services/project/project.service';
import { ProjectFormComponent } from '../project-form/project-form.component';

@Component({
  selector: 'app-project-sidebar',
  standalone: true,
  imports: [ProjectFormComponent],
  templateUrl: './project-sidebar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectSidebarComponent {
  private readonly auth = inject(AuthService);
  private readonly projectService = inject(ProjectService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reloadRequests = new Subject<void>();

  readonly selectedProjectId = input<string | undefined>();
  readonly projectSelected = output<string | undefined>();

  readonly projects = signal<Project[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly signedIn = signal(false);

  readonly editorOpen = signal(false);
  readonly editingProject = signal<Project | null>(null);
  readonly notice = signal<string | null>(null);

  constructor() {
    this.auth.currentUser$
      .pipe(
        switchMap((user) => {
          // Limpa os dados e o formulário quando a sessão muda.
          this.closeEditor();
          this.notice.set(null);
          this.projects.set([]);
          this.error.set(null);
          this.loading.set(false);
          this.signedIn.set(!!user?.token);

          if (!user?.token) return EMPTY;

          return this.reloadRequests.pipe(
            startWith(undefined),
            switchMap(() => {
              this.loading.set(true);
              this.error.set(null);

              // Atualizar a lista preserva a mensagem de sucesso
              // e não fecha um formulário que esteja aberto.
              return this.projectService.list().pipe(
                timeout({ first: 8000 }),
                catchError(() => {
                  this.error.set(
                    'Não foi possível carregar os projetos.',
                  );

                  return of(null);
                }),
              );
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((projects) => {
        this.loading.set(false);

        if (projects !== null) {
          this.projects.set(projects);
        }
      });
  }

  reload(): void {
    this.reloadRequests.next();
  }

  select(projectId?: string): void {
    this.projectSelected.emit(projectId);
  }

  openCreate(): void {
    if (this.editorOpen()) return;

    this.editingProject.set(null);
    this.notice.set(null);
    this.editorOpen.set(true);
  }

  openEdit(project: Project): void {
    if (this.editorOpen()) return;

    this.editingProject.set(project);
    this.notice.set(null);
    this.editorOpen.set(true);
  }

  closeEditor(): void {
    this.editorOpen.set(false);
    this.editingProject.set(null);
  }

  onProjectSaved(project: Project): void {
    const editing = this.editingProject() !== null;

    // Mostra imediatamente a resposta confirmada pela API.
    this.projects.update((projects) => {
      const exists = projects.some(
        (item) => item.id === project.id,
      );

      return exists
        ? projects.map((item) =>
          item.id === project.id ? project : item,
        )
        : [...projects, project];
    });

    this.closeEditor();

    this.notice.set(
      editing
        ? 'Projeto atualizado.'
        : 'Projeto criado.',
    );

    // Cancela a listagem anterior e busca o estado atual.
    this.reload();
  }
}
