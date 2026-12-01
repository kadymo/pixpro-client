import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  concat,
  distinctUntilChanged,
  exhaustMap,
  map,
  merge,
  of,
  startWith,
  switchMap,
  timeout,
  timer,
} from 'rxjs';
import { Project } from '../../models/project.model';
import {
  IMAGE_STATUS_LABELS,
  ImageResponse,
  ImageStatus,
  ImageSummary,
} from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageService } from '../../services/image/image.service';
import { ImageSourcePipe } from '../../services/image/image-source.pipe';
import { ProjectService } from '../../services/project/project.service';
import { NotificationSocketService } from '../../services/notifications/notification-socket.service';
import { ProjectFormComponent } from '../project-form/project-form.component';
import { ProjectDeleteDialogComponent } from '../project-delete-dialog/project-delete-dialog.component';
import {
  ProjectImageActionsComponent,
  ProjectImagesChanged,
} from '../project-image-actions/project-image-actions.component';

interface ProjectView {
  projectId: string;
  name: string;
}

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    ImageSourcePipe,
    ProjectFormComponent,
    ProjectDeleteDialogComponent,
    ProjectImageActionsComponent,
  ],
  templateUrl: './projects.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsComponent {
  private readonly auth = inject(AuthService);
  private readonly projectService = inject(ProjectService);
  private readonly imageService = inject(ImageService);
  private readonly notifications = inject(NotificationSocketService, {
    optional: true,
  });
  private readonly destroyRef = inject(DestroyRef);

  private readonly reloadRequests = new Subject<void>();
  private readonly imageRequests = new Subject<void>();

  private readonly actions =
    viewChild(ProjectImageActionsComponent);

  private readonly previewDialog =
    viewChild<ElementRef<HTMLDialogElement>>('previewDialog');

  readonly signedIn = signal(false);
  readonly projects = signal<Project[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly editorOpen = signal(false);
  readonly editingProject = signal<Project | null>(null);
  readonly deleteTarget = signal<Project | null>(null);

  readonly activeView = signal<ProjectView | null>(null);
  readonly images = signal<ImageSummary[]>([]);
  readonly page = signal(1);
  readonly meta = signal<ImageResponse['meta'] | null>(null);
  readonly imagesLoading = signal(false);
  readonly imagesError = signal<string | null>(null);
  readonly selectedImages = signal<ImageSummary[]>([]);
  readonly previewImage = signal<ImageSummary | null>(null);

  readonly organizing = computed(
    () => this.actions()?.busy() ?? false,
  );

  constructor() {
    // A sessão controla a lista de projetos e limpa dados da conta anterior.
    this.auth.currentUser$
      .pipe(
        switchMap((user) => {
          this.reset();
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

    // Consultas de imagens são canceladas ao trocar a sessão ou a tela.
    this.auth.currentUser$
      .pipe(
        switchMap((user) =>
          user?.token
            ? this.imageRequests.pipe(
              switchMap(() => {
                const view = this.activeView();

                if (!view) return EMPTY;

                const page = this.page();
                const triggers$ = this.notifications
                  ? concat(
                      of(0),
                      this.notifications.fallbackActive$.pipe(
                        distinctUntilChanged(),
                        switchMap((fallbackActive) =>
                          fallbackActive ? timer(3000, 3000) : EMPTY,
                        ),
                      ),
                    )
                  : timer(0, 3000);

                return triggers$.pipe(
                  exhaustMap(() => {
                    // Não altera a seleção durante uma operação em lote.
                    if (this.organizing()) return EMPTY;

                    return this.imageService
                      .getAllImages(
                        page,
                        20,
                        undefined,
                        view.projectId,
                      )
                      .pipe(
                        timeout({ first: 8000 }),
                        map((response) => ({
                          response,
                          failed: false as const,
                        })),
                        catchError(() =>
                          of({
                            response: null,
                            failed: true as const,
                          }),
                        ),
                      );
                  }),
                );
              }),
            )
            : EMPTY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        // Uma requisição iniciada antes da operação pode terminar depois.
        if (this.organizing()) return;

        this.imagesLoading.set(false);

        if (result.failed) {
          this.imagesError.set(
            'Não foi possível atualizar as imagens. Tentando novamente...',
          );
          return;
        }

        const { items, meta } = result.response;
        const lastPage = Math.max(meta.totalPages, 1);

        if (meta.page > lastPage) {
          this.changePage(lastPage);
          return;
        }

        this.imagesError.set(null);
        this.images.set(items);
        this.meta.set(meta);

        this.selectedImages.update((selected) => {
          const ids = new Set(selected.map((image) => image.id));
          return items.filter((image) => ids.has(image.id));
        });

        this.previewImage.update((selected) =>
          selected
            ? items.find((image) => image.id === selected.id) ??
            selected
            : null,
        );
      });

    if (this.notifications) {
      this.auth.currentUser$
        .pipe(
          switchMap((user) =>
            user?.token && this.notifications
              ? merge(
                  this.notifications.imageStatusUpdated$,
                  this.notifications.jobStatusChanged$,
                )
              : EMPTY,
          ),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((event) => {
          const nextStatus = event.payload.currentStatus;
          if (typeof nextStatus !== 'string' || !(nextStatus in IMAGE_STATUS_LABELS)) {
            return;
          }
          const imageId = event.payload.imageId;
          const status = nextStatus as ImageStatus;
          this.images.update((items) =>
            items.map((item) =>
              item.id === imageId ? { ...item, status } : item,
            ),
          );
          this.previewImage.update((selected) =>
            selected?.id === imageId ? { ...selected, status } : selected,
          );
        });

      this.auth.currentUser$
        .pipe(
          switchMap((user) =>
            user?.token && this.notifications
              ? this.notifications.reconnected$
              : EMPTY,
          ),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => {
          if (this.activeView() && !this.organizing()) {
            this.imageRequests.next();
          }
        });
    }
  }

  reloadProjects(): void {
    this.reloadRequests.next();
  }

  openCreate(): void {
    if (this.editorOpen() || this.deleteTarget()) return;

    this.editingProject.set(null);
    this.notice.set(null);
    this.editorOpen.set(true);
  }

  openEdit(project: Project): void {
    if (this.editorOpen() || this.deleteTarget()) return;

    this.editingProject.set(project);
    this.notice.set(null);
    this.editorOpen.set(true);
  }

  closeEditor(): void {
    this.editorOpen.set(false);
    this.editingProject.set(null);
  }

  onSaved(project: Project): void {
    const editing = this.editingProject() !== null;

    this.projects.update((projects) =>
      projects.some((item) => item.id === project.id)
        ? projects.map((item) =>
          item.id === project.id ? project : item,
        )
        : [...projects, project],
    );

    this.closeEditor();
    this.notice.set(
      editing ? 'Projeto atualizado.' : 'Projeto criado.',
    );
    this.reloadProjects();
  }

  openDelete(project: Project): void {
    if (this.editorOpen() || this.deleteTarget()) return;

    this.notice.set(null);
    this.deleteTarget.set(project);
  }

  onDeleted(projectId: string): void {
    this.projects.update((projects) =>
      projects.filter((project) => project.id !== projectId),
    );

    this.deleteTarget.set(null);
    this.notice.set(
      'Projeto excluído. As imagens foram preservadas.',
    );
    this.reloadProjects();
  }

  openProject(project: Project): void {
    this.openView({
      projectId: project.id,
      name: project.name,
    });
  }

  openUnassigned(): void {
    this.openView({
      projectId: 'none',
      name: 'Sem projeto',
    });
  }

  private openView(view: ProjectView): void {
    if (
      this.organizing() ||
      this.editorOpen() ||
      this.deleteTarget()
    ) {
      return;
    }

    this.activeView.set(view);
    this.page.set(1);
    this.notice.set(null);
    this.clearImagePage();
    this.imageRequests.next();
  }

  back(): void {
    if (this.organizing()) return;

    this.activeView.set(null);
    this.imageRequests.next();
    this.clearImagePage();
    this.imagesLoading.set(false);
    this.reloadProjects();
  }

  changePage(page: number): void {
    if (this.organizing() || page < 1) return;

    this.page.set(page);
    this.clearImagePage();
    this.imageRequests.next();
  }

  retryImages(): void {
    if (this.organizing()) return;

    this.imagesLoading.set(true);
    this.imagesError.set(null);
    this.imageRequests.next();
  }

  isSelected(imageId: string): boolean {
    return this.selectedImages().some(
      (image) => image.id === imageId,
    );
  }

  toggleSelection(image: ImageSummary): void {
    if (this.organizing()) return;

    if (this.isSelected(image.id)) {
      this.selectedImages.update((images) =>
        images.filter((item) => item.id !== image.id),
      );
      return;
    }

    if (this.selectedImages().length >= 100) return;

    this.selectedImages.update((images) => [...images, image]);
  }

  selectPage(): void {
    if (this.organizing()) return;
    this.selectedImages.set([...this.images()]);
  }

  clearSelection(): void {
    if (this.organizing()) return;
    this.selectedImages.set([]);
  }

  onImagesChanged(change: ProjectImagesChanged): void {
    const confirmed = new Set(change.imageIds);

    this.selectedImages.update((images) =>
      images.filter((image) => !confirmed.has(image.id)),
    );

    this.notice.set(change.message);
    this.reloadProjects();

    // Não limpa a página: mantém falhas parciais selecionadas.
    this.imageRequests.next();
  }

  openPreview(image: ImageSummary): void {
    this.previewImage.set(image);
    this.previewDialog()?.nativeElement.showModal();
  }

  closePreview(): void {
    const dialog = this.previewDialog()?.nativeElement;

    if (dialog?.open) dialog.close();

    this.previewImage.set(null);
  }

  prepareMoveFromPreview(): void {
    if (this.organizing()) return;

    const image = this.previewImage();
    if (!image) return;

    this.selectedImages.set([image]);
    this.closePreview();
  }

  private clearImagePage(): void {
    this.selectedImages.set([]);
    this.images.set([]);
    this.meta.set(null);
    this.imagesError.set(null);
    this.imagesLoading.set(true);
    this.closePreview();
  }

  private reset(): void {
    this.projects.set([]);
    this.loading.set(false);
    this.error.set(null);
    this.notice.set(null);
    this.closeEditor();
    this.deleteTarget.set(null);
    this.activeView.set(null);
    this.page.set(1);
    this.clearImagePage();
    this.imagesLoading.set(false);
  }
}
