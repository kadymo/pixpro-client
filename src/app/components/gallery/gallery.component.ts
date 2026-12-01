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
  concat,
  distinctUntilChanged,
  exhaustMap,
  finalize,
  map,
  merge,
  of,
  skip,
  startWith,
  switchMap,
  takeUntil,
  takeWhile,
  tap,
  timeout,
  timer,
} from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronLeft,
  lucideChevronRight,
  lucideColumns2,
  lucideExternalLink,
  lucideEye,
  lucideFilter,
  lucideImage,
  lucideLayoutGrid,
  lucideList,
  lucideRefreshCw,
  lucideSearch,
  lucideShare2,
  lucideSparkles,
  lucideX,
} from '@ng-icons/lucide';
import { AiModelType, JobAcceptedResponse } from '../../api/generated/openapi.types';
import {
  IMAGE_STATUS_LABELS,
  ImageDetail,
  ImageResponse,
  ImageResult,
  ImageStatus,
  ImageSummary,
  TagCount,
} from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageSourcePipe } from '../../services/image/image-source.pipe';
import { ImageService } from '../../services/image/image.service';
import { NotificationSocketService } from '../../services/notifications/notification-socket.service';
import { ProcessingProgressService } from '../../services/processing/processing-progress.service';
import type { RealtimeNotificationEvent } from '../../models/notification.model';
import {
  CustomSelectComponent,
  type SelectOption,
} from '../custom-select/custom-select.component';
import { ImageCompareViewerComponent } from '../image-compare-viewer/image-compare-viewer.component';
import { ProcessPanelComponent } from '../process-panel/process-panel.component';
import { ProcessingProgressBarComponent } from '../processing-progress/processing-progress-bar.component';
import { ShareLinkDialogComponent } from '../share-link-dialog/share-link-dialog.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import { ProjectSidebarComponent } from '../project-sidebar/project-sidebar.component';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';
import { SuccessCheckComponent } from '../success-check/success-check.component';

type ViewMode = 'grid' | 'list';
type PreviewTab = 'original' | 'result';

const MAX_PROCESSING_SELECTION = 10;
const FALLBACK_POLL_INTERVAL_MS = 3000;

function isImageStatus(value: unknown): value is ImageStatus {
  return typeof value === 'string' && value in IMAGE_STATUS_LABELS;
}

function isAiModelType(value: unknown): value is AiModelType {
  return (
    value === 'ENHANCE' ||
    value === 'OBJECT_DETECTION' ||
    value === 'ARTISTIC_EFFECT'
  );
}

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
    ProcessingProgressBarComponent,
    ProcessPanelComponent,
    ImageCompareViewerComponent,
    ShareLinkDialogComponent,
    ProjectSidebarComponent,
    AnimateOnChangeDirective,
    SuccessCheckComponent,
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
      lucideColumns2,
      lucideExternalLink,
      lucideRefreshCw,
      lucideShare2,
    }),
  ],
  templateUrl: './gallery.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryComponent {
  private readonly imageService = inject(ImageService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationSocketService, {
    optional: true,
  });
  private readonly progressService = inject(ProcessingProgressService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly previewDialog =
    viewChild<ElementRef<HTMLDialogElement>>('previewDialog');

  private readonly pageSize = 20;

  private readonly pageRequests = new Subject<{
    page: number;
    preserveExisting: boolean;
  }>();

  private requestedPage = 1;
  private readonly tagRefreshes = new Subject<void>();
  private readonly resultRequests = new Subject<string>();
  private pendingTags: { imageId: string; tags: string[] } | null = null;

  readonly images = signal<ImageSummary[]>([]);
  readonly loading = signal(false);
  readonly meta = signal<ImageResponse['meta'] | null>(null);
  readonly status = signal<ImageStatus | undefined>(undefined);
  readonly projectId = signal<string | undefined>(undefined);
  readonly tag = signal<string | undefined>(undefined);
  readonly tagCatalog = signal<TagCount[]>([]);
  readonly tagOptions = computed<ReadonlyArray<SelectOption<string>>>(() => {
    const catalog = this.tagCatalog();
    const activeTag = this.tag();
    return [
      { value: '', label: 'Todas as etiquetas' },
      ...catalog.map(({ tag, imageCount }) => ({ value: tag, label: `${tag} (${imageCount})` })),
      ...(activeTag && !catalog.some(({ tag }) => tag === activeTag)
        ? [{ value: activeTag, label: activeTag }]
        : []),
    ];
  });
  readonly draftTags = signal<string[]>([]);
  readonly tagInput = signal('');
  readonly tagError = signal<string | null>(null);
  readonly tagMessage = signal<string | null>(null);
  readonly savingTags = signal(false);
  readonly statuses = Object.keys(IMAGE_STATUS_LABELS) as ImageStatus[];
  readonly statusLabels = IMAGE_STATUS_LABELS;

  readonly statusOptions: ReadonlyArray<SelectOption<string>> = [
    { value: '', label: 'Todos os status' },
    ...this.statuses.map((status) => ({
      value: status,
      label: this.statusLabels[status],
    })),
  ];

  readonly viewMode = signal<ViewMode>('grid');
  readonly pageTransitionClass = signal('t-panel-reveal');
  readonly search = signal('');
  readonly error = signal<string | null>(null);
  readonly loginMessage = signal<string | null>(null);

  // Imagem aberta no modal de prévia.
  readonly selectedImage = signal<ImageSummary | null>(null);
  readonly previewTab = signal<PreviewTab>('result');
  // Resultados da imagem aberta (GET /images/:id).
  readonly selectedImageDetail = signal<ImageDetail | null>(null);
  readonly results = signal<ImageResult[]>([]);
  readonly resultsLoading = signal(false);
  readonly resultsError = signal<string | null>(null);

  // Imagens encaminhadas ao painel de processamento.
  readonly processTargetImages = signal<ImageSummary[] | null>(null);

  // Resultado encaminhado ao diálogo de compartilhamento.
  readonly shareTarget = signal<{
    image: ImageSummary;
    result: ImageResult;
  } | null>(null);

  // Imagem encaminhada ao visualizador de comparação.
  readonly compareTarget = signal<{
    image: ImageSummary;
    detail: ImageDetail | null;
    initialResultId: string | null;
  } | null>(null);

  readonly brokenThumbnails = signal(new Map<string, string>());

  // Seleção para processamento por IA.
  readonly maxProcessingSelection = MAX_PROCESSING_SELECTION;
  readonly selectedProcessingIds =
    signal<ReadonlySet<string>>(new Set());

  readonly batchSummary = signal<string | null>(null);
  readonly activeBatch = this.progressService.batchProgress;

  readonly selectedProcessingImages = computed(() => {
    const ids = this.selectedProcessingIds();

    return this.images().filter((image) => ids.has(image.id));
  });

  readonly processingSelectionLimitReached = computed(
    () =>
      this.selectedProcessingImages().length >=
      this.maxProcessingSelection,
  );

  readonly filteredImages = computed(() => {
    const query = this.search().trim().toLowerCase();

    return this.images().filter((image) =>
      image.originalFilename.toLowerCase().includes(query),
    );
  });

  constructor() {
    this.auth.currentUser$
      .pipe(
        switchMap((user) => {
          this.requestedPage = 1;
          this.projectId.set(undefined);
          this.status.set(undefined);
          this.tag.set(undefined);
          this.search.set('');
          this.pendingTags = null;
          this.tagMessage.set(null);
          this.clearPage();

          this.loginMessage.set(
            user?.token ? null : 'Entre para ver suas imagens.',
          );

          return user?.token
            ? this.pageRequests.pipe(
              startWith({
                page: 1,
                preserveExisting: false,
              }),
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

        const { meta } = result.response;
        const items = result.response.items.map((image) => {
          const pending = this.pendingTags;
          return pending?.imageId === image.id ? { ...image, tags: pending.tags } : image;
        });
        const lastPage = Math.max(meta.totalPages, 1);

        if (meta.page > lastPage) {
          this.loadImages(lastPage);
          return;
        }

        this.error.set(null);
        this.images.set(items);
        this.meta.set(meta);
        this.progressService.syncImages(items);


        // Mantém atualizada a imagem aberta na prévia.
        const previous = this.selectedImage();

        this.selectedImage.update((selected) => {
          if (!selected) return null;

          const updated = items.find(
            (image) => image.id === selected.id,
          );

          if (updated?.resultUrl && !selected.resultUrl) {
            this.previewTab.set('result');
          }

          return updated ?? selected;
        });

        // Recarrega os resultados quando o job da imagem aberta avança.
        const current = this.selectedImage();

        if (
          previous &&
          current?.id === previous.id &&
          (current.status !== previous.status ||
            current.latestJobId !== previous.latestJobId)
        ) {
          this.resultRequests.next(current.id);
        }
      });

    this.auth.currentUser$
      .pipe(
        switchMap((user) => {
          this.tagCatalog.set([]);
          return user?.token
            ? this.tagRefreshes.pipe(
                startWith(undefined),
                switchMap(() => this.imageService.listTags().pipe(
                  timeout({ first: 8000 }),
                  catchError(() => EMPTY),
                )),
              )
            : EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tags) => this.tagCatalog.set(tags));
    this.resultRequests
      .pipe(
        switchMap((id) => {
          this.resultsLoading.set(true);
          return this.imageService.getImage(id).pipe(
            timeout({ first: 8000 }),
            map((detail) => ({ id, detail, failed: false })),
            catchError(() => of({ id, detail: null, failed: true })),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ id, detail, failed }) => {
        this.resultsLoading.set(false);
        if (this.selectedImage()?.id !== id) return;

        if (detail) {
          this.selectedImageDetail.set(detail);
          this.results.set(detail.results ?? []);
          this.resultsError.set(null);
        } else if (failed) {
          this.resultsError.set('Não foi possível carregar os resultados.');
        }
      });

    // US-3.2: atualizações em tempo real via WebSocket (sem polling quando conectado).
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
        .subscribe((event) => this.applyRealtimeEvent(event));

      // Ao reconectar após fallback, sincroniza silenciosamente a página atual.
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
          this.pageRequests.next({
            page: this.requestedPage,
            preserveExisting: true,
          });
        });
    }
  }

  private applyRealtimeEvent(event: RealtimeNotificationEvent): void {
    const nextStatus = event.payload.currentStatus;
    if (!isImageStatus(nextStatus)) {
      return;
    }

    const imageId = event.payload.imageId;
    const isPresentInList = this.images().some((img) => img.id === imageId);
    const previousSelected = this.selectedImage();
    const isSelectedInPreview = previousSelected?.id === imageId;

    const patchImage = (image: ImageSummary): ImageSummary => {
      if (image.id !== imageId) return image;
      return {
        ...image,
        status: nextStatus,
        ...(event.payload.jobId ? { latestJobId: event.payload.jobId } : {}),
        ...(event.payload.modelId ? { modelId: event.payload.modelId } : {}),
        ...(isAiModelType(event.payload.modelType)
          ? { modelType: event.payload.modelType }
          : {}),
        errorMessage:
          nextStatus === 'FAILED'
            ? (event.payload.errorMessage ?? image.errorMessage ?? null)
            : nextStatus === 'COMPLETED' || nextStatus === 'QUEUED' || nextStatus === 'PROCESSING'
              ? null
              : image.errorMessage,
      };
    };

    if (isPresentInList) {
      this.images.update((items) => items.map(patchImage));
    }

    if (isSelectedInPreview) {
      this.selectedImage.update((selected) =>
        selected ? patchImage(selected) : null,
      );

      const currentSelected = this.selectedImage();
      if (
        previousSelected &&
        currentSelected?.id === previousSelected.id &&
        (currentSelected.status !== previousSelected.status ||
          currentSelected.latestJobId !== previousSelected.latestJobId)
      ) {
        this.resultRequests.next(currentSelected.id);
      }
    }

    // Quando o processamento conclui, busca uma única vez o resumo da imagem
    // para carregar resultUrl assinada e resultMetadata sem polling contínuo.
    if (
      nextStatus === 'COMPLETED' &&
      (isPresentInList || isSelectedInPreview) &&
      typeof this.imageService.getImageSummary === 'function'
    ) {
      this.imageService
        .getImageSummary(imageId)
        .pipe(
          timeout({ first: 8000 }),
          catchError(() => EMPTY),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((summary) => {
          this.images.update((items) =>
            items.map((item) =>
              item.id === imageId ? { ...item, ...summary } : item,
            ),
          );
          this.selectedImage.update((selected) => {
            if (!selected || selected.id !== imageId) return selected;
            if (summary.resultUrl && !selected.resultUrl) {
              this.previewTab.set('result');
            }
            return { ...selected, ...summary };
          });
        });
    }

    // Se houver filtro de status ativo e a imagem entrou ou saiu do filtro,
    // recarrega silenciosamente a página atual para manter a paginação correta.
    const activeStatusFilter = this.status();
    if (
      activeStatusFilter &&
      ((isPresentInList && nextStatus !== activeStatusFilter) ||
        (!isPresentInList && nextStatus === activeStatusFilter))
    ) {
      this.pageRequests.next({
        page: this.requestedPage,
        preserveExisting: true,
      });
    }
  }

  private watchPage(page: number, preserveExisting = false) {
    if (!preserveExisting) {
      this.clearPage();
      this.loading.set(true);
    }

    const status = this.status();
    const projectId = this.projectId();
    const tag = this.tag();

    const fetchPageOnce = () =>
      this.imageService
        .getAllImages(page, this.pageSize, status, projectId, tag)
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
        );

    const triggers$ = this.notifications
      ? concat(
          of(0),
          this.notifications.fallbackActive$.pipe(
            distinctUntilChanged(),
            switchMap((fallbackActive) =>
              fallbackActive
                ? timer(FALLBACK_POLL_INTERVAL_MS, FALLBACK_POLL_INTERVAL_MS)
                : EMPTY,
            ),
          ),
        )
      : timer(0, FALLBACK_POLL_INTERVAL_MS);

    return triggers$.pipe(
      exhaustMap(() => fetchPageOnce()),
      takeWhile((result) => result.kind !== 'expired', true),
    );
  }

  private clearPage(): void {
    this.clearProcessingSelection();
    this.batchSummary.set(null);
    this.processTargetImages.set(null);
    this.loading.set(false);
    this.error.set(null);
    this.images.set([]);
    this.meta.set(null);
    this.closeImage();
    this.brokenThumbnails.set(new Map());
  }

  loadImages(page = this.requestedPage): void {
    if (page > this.requestedPage) {
      this.pageTransitionClass.set('t-page-forward');
    } else if (page < this.requestedPage) {
      this.pageTransitionClass.set('t-page-backward');
    } else {
      this.pageTransitionClass.set('t-panel-reveal');
    }

    this.requestedPage = page;

    this.pageRequests.next({
      page,
      preserveExisting: false,
    });
  }

  setProject(projectId?: string): void {
    if (this.projectId() === projectId) return;

    this.projectId.set(projectId);
    this.search.set('');
    this.processTargetImages.set(null);
    this.loadImages(1);
  }

  setStatus(value: string): void {
    this.status.set(
      this.statuses.find((status) => status === value),
    );

    this.loadImages(1);
  }

  setTag(value: string): void {
    this.tag.set(value || undefined);
    this.loadImages(1);
  }

  addTag(): boolean {
    const tag = this.tagInput().trim().toLowerCase();
    const draft = this.draftTags();
    if (!tag || [...tag].length > 30) {
      this.tagError.set('A etiqueta deve ter de 1 a 30 caracteres.');
      return false;
    }
    if (draft.includes(tag)) {
      this.tagError.set('Essa etiqueta já foi adicionada.');
      return false;
    }
    if (draft.length >= 20) {
      this.tagError.set('Cada imagem pode ter até 20 etiquetas.');
      return false;
    }
    this.draftTags.set([...draft, tag]);
    this.tagInput.set('');
    this.tagError.set(null);
    return true;
  }

  removeTag(tag: string): void {
    this.draftTags.update((tags) => tags.filter((current) => current !== tag));
    this.tagError.set(null);
  }

  saveTags(): void {
    const image = this.selectedImage();
    if (!image || this.savingTags()) return;
    if (this.tagInput().trim() && !this.addTag()) return;

    this.tagError.set(null);
    this.tagMessage.set(null);
    this.savingTags.set(true);

    this.imageService.replaceTags(image.id, this.draftTags())
      .pipe(
        timeout({ first: 8000 }),
        tap(({ tags }) => {
          this.pendingTags = { imageId: image.id, tags };
          this.images.update((items) =>
            items.map((item) => item.id === image.id ? { ...item, tags } : item),
          );
          this.selectedImage.update((item) =>
            item?.id === image.id ? { ...item, tags } : item,
          );
          if (this.selectedImage()?.id === image.id) this.draftTags.set(tags);
          this.tagRefreshes.next();
        }),
        switchMap(({ tags }) => this.imageService.waitForTags(image.id, tags).pipe(
          map(() => true),
          catchError(() => of(false)),
        )),
        takeUntil(this.auth.currentUser$.pipe(skip(1))),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.pendingTags = null;
          this.savingTags.set(false);
        }),
      )
      .subscribe({
        next: (projected) => {
          this.tagMessage.set(projected
            ? 'Etiquetas salvas.'
            : 'Etiquetas salvas. A galeria ainda está sincronizando.');
          this.pageRequests.next({ page: this.requestedPage, preserveExisting: true });
        },
        error: () => this.tagError.set('Não foi possível salvar as etiquetas. Tente novamente.'),
      });
  }

  setSearch(event: Event): void {
    this.search.set(
      (event.target as HTMLInputElement).value,
    );
  }

  openImage(image: ImageSummary): void {
    this.selectedImage.set(image);
    this.draftTags.set([...(image.tags ?? [])]);
    this.tagInput.set('');
    this.tagError.set(null);
    this.tagRefreshes.next();
    this.previewTab.set(
      image.resultUrl ? 'result' : 'original',
    );
    this.selectedImageDetail.set(null);
    this.results.set([]);
    this.resultsError.set(null);
    this.resultRequests.next(image.id);
    this.previewDialog()?.nativeElement.showModal();
  }

  closeImage(): void {
    const dialog = this.previewDialog()?.nativeElement;

    if (dialog?.open) {
      dialog.close();
    }

    this.selectedImage.set(null);
    this.selectedImageDetail.set(null);
    this.results.set([]);
  }

  openProcessPanel(image: ImageSummary, event?: Event): void {
    event?.stopPropagation();

    this.closeImage();
    this.processTargetImages.set([image]);
  }

  closeProcessPanel(): void {
    this.processTargetImages.set(null);
  }

  openShareDialog(image: ImageSummary, result: ImageResult, event?: Event): void {
    event?.stopPropagation();

    this.closeImage();
    this.shareTarget.set({ image, result });
  }

  closeShareDialog(): void {
    this.shareTarget.set(null);
  }

  openCompareViewer(
    image: ImageSummary,
    initialResultId: string | null = null,
    event?: Event,
  ): void {
    event?.stopPropagation();

    const detail = this.selectedImageDetail();
    this.closeImage();
    this.compareTarget.set({
      image,
      detail: detail?.id === image.id ? detail : null,
      initialResultId,
    });
  }

  closeCompareViewer(): void {
    this.compareTarget.set(null);
  }

  isSelectedForProcessing(image: ImageSummary): boolean {
    return this.selectedProcessingIds().has(image.id);
  }

  toggleProcessingSelection(
    image: ImageSummary,
    event: Event,
  ): void {
    const checked =
      (event.target as HTMLInputElement).checked;

    this.selectedProcessingIds.update((current) => {
      const next = new Set(current);

      if (!checked) {
        next.delete(image.id);
      } else if (
        this.selectedProcessingImages().length <
        this.maxProcessingSelection
      ) {
        next.add(image.id);
      }

      return next;
    });
  }

  clearProcessingSelection(): void {
    this.selectedProcessingIds.set(new Set());
  }

  openBatchProcessPanel(): void {
    const targets = this.selectedProcessingImages();

    if (targets.length === 0) return;

    this.batchSummary.set(null);
    this.closeImage();
    this.processTargetImages.set(targets);
  }

  onJobCreated(response: JobAcceptedResponse): void {
    const jobsByImage = new Map(
      response.jobs.map((job) => [job.imageId, job]),
    );

    this.images.update((list) =>
      list.map((image): ImageSummary => {
        const job = jobsByImage.get(image.id);

        return job
          ? {
            ...image,
            status: 'QUEUED',
            latestJobId: job.jobId,
            modelId: job.modelId,
            modelType: job.modelType,
            errorMessage: null,
          }
          : image;
      }),
    );

    this.selectedImage.update((selected): ImageSummary | null => {
      const job = selected
        ? jobsByImage.get(selected.id)
        : undefined;

      return selected && job
        ? {
          ...selected,
          status: 'QUEUED',
          latestJobId: job.jobId,
          modelId: job.modelId,
          modelType: job.modelType,
          errorMessage: null,
        }
        : selected;
    });

    const total = response.jobs.length;

    this.progressService.registerBatch(response);
    this.batchSummary.set(
      `${total} ${total === 1 ? 'imagem' : 'imagens'} na fila`,
    );

    this.clearProcessingSelection();
    this.processTargetImages.set(null);

    this.pageRequests.next({
      page: this.requestedPage,
      preserveExisting: true,
    });
  }

  progressFor(imageId: string): number | null {
    return this.progressService.getProgress(imageId);
  }

  dismissBatch(): void {
    this.progressService.dismissBatch();
    this.batchSummary.set(null);
  }


  markThumbnailAsBroken(id: string, source: string): void {
    this.brokenThumbnails.update((sources) =>
      new Map(sources).set(id, source),
    );
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;

    if (bytes < 1024 ** 2) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  }
}
