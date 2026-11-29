import { AsyncPipe, DecimalPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
  exhaustMap,
  map,
  of,
  startWith,
  switchMap,
  takeWhile,
  timeout,
  timer,
} from 'rxjs';
import { JobAcceptedResponse } from '../../api/generated/openapi.types';
import {
  IMAGE_STATUS_LABELS,
  ImageResponse,
  ImageStatus,
  ImageSummary
} from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageSourcePipe } from '../../services/image/image-source.pipe';
import { ImageService } from '../../services/image/image.service';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronLeft,
  lucideChevronRight,
  lucideExternalLink,
  lucideEye,
  lucideFilter,
  lucideImage,
  lucideLayoutGrid,
  lucideList,
  lucideRefreshCw,
  lucideSearch,
  lucideSparkles,
  lucideX,
} from '@ng-icons/lucide';
import { CustomSelectComponent, type SelectOption } from '../custom-select/custom-select.component';
import { ProcessPanelComponent } from '../process-panel/process-panel.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import { ProjectSidebarComponent } from '../project-sidebar/project-sidebar.component';
import {
  ProjectImageActionsComponent,
  ProjectImagesChanged,
} from '../project-image-actions/project-image-actions.component';

type ViewMode = 'grid' | 'list';
type PreviewTab = 'original' | 'result';

@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [
    AsyncPipe,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ImageSourcePipe,
    NgIcon,
    CustomSelectComponent,
    StatusBadgeComponent,
    ProcessPanelComponent,
    ProjectSidebarComponent,
    ProjectImageActionsComponent
  ],
  viewProviders: [
    provideIcons({
      lucideSearch,
      lucideFilter,
      lucideLayoutGrid,
      lucideList,
      lucideEye,
      lucideSparkles,
      lucideChevronLeft,
      lucideChevronRight,
      lucideX,
      lucideImage,
      lucideExternalLink,
      lucideRefreshCw,
    }),
  ],
  templateUrl: './gallery.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryComponent {
  private readonly imageService = inject(ImageService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly previewDialog =
    viewChild<ElementRef<HTMLDialogElement>>('previewDialog');
  private readonly pageSize = 20;
  private readonly pageRequests = new Subject<{
    page: number;
    preserveExisting: boolean;
  }>();
  private requestedPage = 1;
  private readonly projectSidebar =
    viewChild(ProjectSidebarComponent);

  readonly images = signal<ImageSummary[]>([]);
  readonly loading = signal(false);
  readonly meta = signal<ImageResponse['meta'] | null>(null);
  readonly status = signal<ImageStatus | undefined>(undefined);
  readonly statuses = Object.keys(IMAGE_STATUS_LABELS) as ImageStatus[];
  readonly statusLabels = IMAGE_STATUS_LABELS;
  readonly statusOptions: ReadonlyArray<SelectOption<string>> = [
    { value: '', label: 'Todos os status' },
    ...this.statuses.map((opt) => ({ value: opt, label: this.statusLabels[opt] })),
  ];
  readonly viewMode = signal<ViewMode>('grid');
  readonly search = signal('');
  readonly error = signal<string | null>(null);
  readonly loginMessage = signal<string | null>(null);
  readonly selectedImage = signal<ImageSummary | null>(null);
  readonly previewTab = signal<PreviewTab>('result');
  readonly processTargetImages = signal<ImageSummary[] | null>(null);
  readonly brokenThumbnails = signal(new Map<string, string>());
  readonly selectedImages = signal<ImageSummary[]>([]);
  readonly organizationMessage = signal<string | null>(null);
  readonly selectionError = signal<string | null>(null);

  readonly filteredImages = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.images().filter((image) =>
      image.originalFilename.toLowerCase().includes(query),
    );
  });

  readonly projectId = signal<string | undefined>(undefined);

  setProject(projectId?: string): void {
    if (this.projectId() === projectId) return;

    this.projectId.set(projectId);
    this.search.set('');
    this.processTargetImages.set(null);
    this.loadImages(1);
  }

  constructor() {
    this.auth.currentUser$
      .pipe(
        switchMap((user) => {
          this.requestedPage = 1;
          this.projectId.set(undefined);
          this.status.set(undefined);
          this.search.set('');
          this.clearPage();
          this.loginMessage.set(
            user?.token ? null : 'Entre para ver suas imagens.',
          );
          return user?.token
            ? this.pageRequests.pipe(
                startWith({ page: 1, preserveExisting: false }),
                switchMap(({ page, preserveExisting }) =>
                  this.watchPage(page, preserveExisting),
                ),
              )
            : EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.loading.set(false);
        if (result.kind === 'expired') {
          this.clearPage();
          this.loginMessage.set(
            'Sua sessão expirou. Entre novamente para ver suas imagens.',
          );
          return;
        }
        if (result.kind === 'error') {
          this.error.set(
            'Não foi possível atualizar suas imagens. Tentando novamente…',
          );
          return;
        }

        const { items, meta } = result.response;
        const lastPage = Math.max(meta.totalPages, 1);
        if (meta.page > lastPage) {
          this.loadImages(lastPage);
          return;
        }
        this.error.set(null);
        this.images.set(items);
        // Atualiza os dados das imagens selecionadas com a leitura mais recente.
        // Imagens que saíram da página deixam de estar selecionadas.
        this.selectedImages.update((selected) => {
          const selectedIds = new Set(selected.map((image) => image.id));
          return items.filter((image) => selectedIds.has(image.id));
        });
        this.meta.set(meta);
        this.selectedImage.update((selected) => {
          if (!selected) return null;
          const updated = items.find((image) => image.id === selected.id);
          if (updated && updated.resultUrl && !selected.resultUrl) {
            this.previewTab.set('result');
          }
          return updated ?? selected;
        });
      });
  }

  private watchPage(page: number, preserveExisting = false) {
    if (!preserveExisting) {
      this.clearPage();
      this.loading.set(true);
    }
    const status = this.status();
    const projectId = this.projectId();

    return timer(0, 2000).pipe(
      exhaustMap(() =>
        this.imageService.getAllImages(
          page,
          this.pageSize,
          status,
          projectId
        )
          .pipe(
          timeout({ first: 8000 }),
          map((response) => ({ kind: 'loaded', response }) as const),
          catchError((error: unknown) => {
            const expired =
              error instanceof HttpErrorResponse &&
              [401, 403].includes(error.status);
            return of(
              expired
                ? ({ kind: 'expired' } as const)
                : ({ kind: 'error' } as const),
            );
          }),
        ),
      ),
      takeWhile(
        (result) => result.kind !== 'expired',
        true,
      ),
    );
  }

  private clearPage(): void {
    this.clearSelection();
    this.organizationMessage.set(null);
    this.processTargetImages.set(null);
    this.loading.set(false);
    this.error.set(null);
    this.images.set([]);
    this.meta.set(null);
    this.closeImage();
    this.brokenThumbnails.set(new Map());
  }

  loadImages(page = this.requestedPage): void {
    this.requestedPage = page;
    this.pageRequests.next({ page, preserveExisting: false });
  }

  setStatus(value: string): void {
    this.status.set(this.statuses.find((status) => status === value));
    this.loadImages(1);
  }

  setSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  openImage(image: ImageSummary): void {
    this.selectedImage.set(image);
    this.previewTab.set(image.resultUrl ? 'result' : 'original');
    this.previewDialog()?.nativeElement.showModal();
  }

  closeImage(): void {
    const dialog = this.previewDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.selectedImage.set(null);
  }

  openProcessPanel(image: ImageSummary, event?: Event): void {
    event?.stopPropagation();
    this.closeImage();
    this.processTargetImages.set([image]);
  }

  closeProcessPanel(): void {
    this.processTargetImages.set(null);
  }

  onJobCreated(response: JobAcceptedResponse): void {
    const queuedIds = new Set(response.jobs.map((j) => j.imageId));
    const firstJob = response.jobs[0];

    this.images.update((list) =>
      list.map((img) =>
        queuedIds.has(img.id)
          ? {
              ...img,
              status: 'QUEUED',
              latestJobId: firstJob?.jobId ?? response.jobId,
              modelId: firstJob?.modelId ?? img.modelId,
              modelType: firstJob?.modelType ?? img.modelType,
              errorMessage: null,
            }
          : img,
      ),
    );

    this.selectedImage.update((sel) =>
      sel && queuedIds.has(sel.id)
        ? {
            ...sel,
            status: 'QUEUED',
            latestJobId: firstJob?.jobId ?? response.jobId,
            modelId: firstJob?.modelId ?? sel.modelId,
            modelType: firstJob?.modelType ?? sel.modelType,
            errorMessage: null,
          }
        : sel,
    );

    this.processTargetImages.set(null);
    this.pageRequests.next({
      page: this.requestedPage,
      preserveExisting: true,
    });
  }

  markThumbnailAsBroken(id: string, source: string): void {
    this.brokenThumbnails.update((sources) => new Map(sources).set(id, source));
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  }

  onProjectDeleted(deletedProjectId: string): void {
    if (this.projectId() === deletedProjectId) {
      this.projectId.set(undefined);
      this.search.set('');
    }

    this.processTargetImages.set(null);
    this.loadImages(1);
  }

  isImageSelected(imageId: string): boolean {
    return this.selectedImages().some(
      (image) => image.id === imageId,
    );
  }

  toggleImageSelection(image: ImageSummary): void {
    this.selectionError.set(null);

    if (this.isImageSelected(image.id)) {
      this.selectedImages.update((images) =>
        images.filter((item) => item.id !== image.id),
      );
      return;
    }

    if (this.selectedImages().length >= 100) {
      this.selectionError.set(
        'Selecione no máximo 100 imagens por operação.',
      );
      return;
    }

    this.selectedImages.update((images) => [...images, image]);
  }

  selectVisibleImages(): void {
    const images = this.filteredImages();

    if (images.length > 100) {
      this.selectionError.set(
        'Selecione no máximo 100 imagens por operação.',
      );
      return;
    }

    this.selectionError.set(null);
    this.selectedImages.set([...images]);
  }

  clearSelection(): void {
    this.selectedImages.set([]);
    this.selectionError.set(null);
  }

  onProjectImagesChanged(change: ProjectImagesChanged): void {
    const successful = new Set(change.imageIds);

    // Se houver falha parcial, mantém selecionadas as imagens
    // cujas operações não foram confirmadas.
    this.selectedImages.update((images) =>
      images.filter((image) => !successful.has(image.id)),
    );

    this.organizationMessage.set(change.message);

    // A contagem vem dos vínculos do Projects, já confirmados.
    this.projectSidebar()?.reload();

    // Preserva a lista enquanto o modelo de leitura sincroniza.
    this.pageRequests.next({
      page: this.requestedPage,
      preserveExisting: true,
    });
  }
}
