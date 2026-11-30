import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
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
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown, lucideFolderKanban } from '@ng-icons/lucide';
import { Project } from '../../models/project.model';
import { AuthService } from '../../services/auth/auth.service';
import { ProjectService } from '../../services/project/project.service';
import { ProjectFormComponent } from '../project-form/project-form.component';
import { ProjectDeleteDialogComponent } from '../project-delete-dialog/project-delete-dialog.component';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';
import { SuccessCheckComponent } from '../success-check/success-check.component';

@Component({
  selector: 'app-project-sidebar',
  standalone: true,
  imports: [
    NgIcon,
    ProjectFormComponent,
    ProjectDeleteDialogComponent,
    AnimateOnChangeDirective,
    SuccessCheckComponent,
  ],
  viewProviders: [
    provideIcons({
      lucideChevronDown,
      lucideFolderKanban,
    }),
  ],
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
  readonly projectDeleted = output<string>();

  readonly projects = signal<Project[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly signedIn = signal(false);

  readonly editorOpen = signal(false);
  readonly editingProject = signal<Project | null>(null);
  readonly deleteTarget = signal<Project | null>(null);
  readonly notice = signal<string | null>(null);
  readonly mobileExpanded = signal(false);

  readonly activeFilterLabel = computed(() => {
    const id = this.selectedProjectId();
    if (!id) return 'Todas as imagens';
    if (id === 'none') return 'Sem projeto';
    return this.projects().find((p) => p.id === id)?.name ?? 'Projeto';
  });

  constructor() {
    this.auth.currentUser$
      .pipe(
        switchMap((user) => {
          this.closeEditor();
          this.closeDelete();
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

  toggleMobileExpanded(): void {
    this.mobileExpanded.update((open) => !open);
  }

  select(projectId?: string): void {
    this.mobileExpanded.set(false);
    this.projectSelected.emit(projectId);
  }

  openCreate(): void {
    if (this.editorOpen() || this.deleteTarget()) return;

    this.mobileExpanded.set(true);
    this.editingProject.set(null);
    this.notice.set(null);
    this.editorOpen.set(true);
  }

  openEdit(project: Project): void {
    if (this.editorOpen() || this.deleteTarget()) return;

    this.mobileExpanded.set(true);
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
      editing ? 'Projeto atualizado.' : 'Projeto criado.',
    );

    this.reload();
  }

  openDelete(project: Project): void {
    if (this.editorOpen() || this.deleteTarget()) return;

    this.notice.set(null);
    this.deleteTarget.set(project);
  }

  closeDelete(): void {
    this.deleteTarget.set(null);
  }

  onProjectDeleted(projectId: string): void {
    this.projects.update((projects) =>
      projects.filter((project) => project.id !== projectId),
    );

    this.closeDelete();

    this.notice.set(
      'Projeto excluído. As imagens foram preservadas; a galeria será sincronizada.',
    );

    this.projectDeleted.emit(projectId);
    this.reload();
  }
}
