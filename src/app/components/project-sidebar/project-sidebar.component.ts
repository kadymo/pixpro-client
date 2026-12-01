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
import { RouterLink } from '@angular/router';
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
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

@Component({
  selector: 'app-project-sidebar',
  standalone: true,
  imports: [RouterLink, NgIcon, AnimateOnChangeDirective],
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

  readonly projects = signal<Project[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly signedIn = signal(false);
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
}
