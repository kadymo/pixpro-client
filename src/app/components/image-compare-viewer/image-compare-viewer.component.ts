import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideColumns2,
  lucideMaximize2,
  lucideMoveHorizontal,
  lucideRefreshCw,
  lucideSlidersHorizontal,
  lucideTriangleAlert,
  lucideX,
  lucideZoomIn,
  lucideZoomOut,
} from '@ng-icons/lucide';
import type {
  ImageDetail,
  ImageResult,
  ImageSummary,
} from '../../models/image.model';
import { ImageService } from '../../services/image/image.service';

export type CompareMode = 'side-by-side' | 'curtain';
export type CompareImageLoadState = 'loading' | 'loaded' | 'error';

export interface CompareVersionOption {
  id: string;
  label: string;
  shortLabel: string;
  sourceUrl: string;
  alt: string;
  dimensionsLabel: string | null;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.25;
const PAN_KEYBOARD_STEP = 36;

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

@Component({
  selector: 'app-image-compare-viewer',
  standalone: true,
  imports: [NgIcon],
  viewProviders: [
    provideIcons({
      lucideColumns2,
      lucideSlidersHorizontal,
      lucideArrowLeftRight,
      lucideZoomIn,
      lucideZoomOut,
      lucideMaximize2,
      lucideMoveHorizontal,
      lucideRefreshCw,
      lucideTriangleAlert,
      lucideX,
    }),
  ],
  templateUrl: './image-compare-viewer.component.html',
  styleUrl: './image-compare-viewer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageCompareViewerComponent implements OnInit {
  private readonly imageService = inject(ImageService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly curtainStageRef =
    viewChild<ElementRef<HTMLElement>>('curtainStage');
  private readonly leftStageRef =
    viewChild<ElementRef<HTMLElement>>('leftStage');

  readonly image = input.required<ImageSummary>();
  readonly detail = input<ImageDetail | null>(null);
  readonly initialRightResultId = input<string | null>(null);
  readonly closed = output<void>();

  readonly currentDetail = signal<ImageDetail | null>(null);
  readonly refreshingDetail = signal(false);
  readonly detailError = signal<string | null>(null);

  readonly mode = signal<CompareMode>('curtain');
  readonly curtainPercent = signal(50);

  readonly zoom = signal(1);
  readonly panX = signal(0);
  readonly panY = signal(0);
  readonly isDragging = signal(false);

  readonly leftVersionId = signal<string>('original');
  readonly rightVersionId = signal<string>('');

  readonly leftSrc = signal<string | null>(null);
  readonly rightSrc = signal<string | null>(null);
  readonly leftStatus = signal<CompareImageLoadState>('loading');
  readonly rightStatus = signal<CompareImageLoadState>('loading');

  private readonly reloadNonce = signal(0);
  private readonly autoRetriedKeys = new Set<string>();

  private leftSub: Subscription | null = null;
  private rightSub: Subscription | null = null;
  private refreshSub: Subscription | null = null;

  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private pinchStartDistance: number | null = null;
  private pinchStartZoom = 1;
  private draggingCurtainPointerId: number | null = null;

  readonly versions = computed<ReadonlyArray<CompareVersionOption>>(() => {
    const baseImage = this.image();
    const detail = this.currentDetail();
    const originalUrl = detail?.previewUrl || detail?.url || baseImage.url;

    const options: CompareVersionOption[] = [
      {
        id: 'original',
        label: 'Original',
        shortLabel: 'Original',
        sourceUrl: originalUrl,
        alt: `Imagem original: ${baseImage.originalFilename}`,
        dimensionsLabel: null,
      },
    ];

    const results: ImageResult[] = detail?.results ?? [];
    for (const [index, result] of results.entries()) {
      const modelName =
        result.modelId ?? result.modelType ?? `Resultado #${results.length - index}`;
      const stamp = formatShortDate(result.createdAt);
      const label = stamp ? `${modelName} (${stamp})` : modelName;
      options.push({
        id: result.id,
        label,
        shortLabel: modelName,
        sourceUrl: result.previewUrl || result.thumbnailUrl,
        alt: `Resultado processado (${modelName}) de ${baseImage.originalFilename}`,
        dimensionsLabel:
          result.width && result.height
            ? `${result.width} × ${result.height} px`
            : null,
      });
    }

    if (results.length === 0 && baseImage.resultUrl) {
      const fallbackModel = baseImage.modelId ?? baseImage.modelType ?? 'Resultado IA';
      options.push({
        id: 'latest-result',
        label: fallbackModel,
        shortLabel: fallbackModel,
        sourceUrl: baseImage.resultUrl,
        alt: `Resultado processado de ${baseImage.originalFilename}`,
        dimensionsLabel:
          baseImage.resultMetadata?.width && baseImage.resultMetadata?.height
            ? `${baseImage.resultMetadata.width} × ${baseImage.resultMetadata.height} px`
            : null,
      });
    }

    return options;
  });

  readonly leftVersion = computed<CompareVersionOption | null>(() => {
    const list = this.versions();
    return list.find((item) => item.id === this.leftVersionId()) ?? list[0] ?? null;
  });

  readonly rightVersion = computed<CompareVersionOption | null>(() => {
    const list = this.versions();
    return (
      list.find((item) => item.id === this.rightVersionId()) ??
      list[1] ??
      list[0] ??
      null
    );
  });

  readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));
  readonly isZoomed = computed(() => this.zoom() > MIN_ZOOM);
  readonly isDefaultView = computed(
    () => this.zoom() <= MIN_ZOOM && this.panX() === 0 && this.panY() === 0,
  );
  readonly transformStyle = computed(
    () => `translate3d(${this.panX()}px, ${this.panY()}px, 0) scale(${this.zoom()})`,
  );
  readonly curtainClipPath = computed(
    () => `inset(0 ${100 - this.curtainPercent()}% 0 0)`,
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.leftSub?.unsubscribe();
      this.rightSub?.unsubscribe();
      this.refreshSub?.unsubscribe();
    });

    // Resolve URLs (blob autenticado ou URL assinada Cloudinary) sempre que mudar a versão ou houver renovação.
    effect(
      () => {
        const version = this.leftVersion();
        this.reloadNonce();
        untracked(() => this.resolveSideSource('left', version));
      },
      { allowSignalWrites: true },
    );

    effect(
      () => {
        const version = this.rightVersion();
        this.reloadNonce();
        untracked(() => this.resolveSideSource('right', version));
      },
      { allowSignalWrites: true },
    );
  }

  ngOnInit(): void {
    const provided = this.detail();
    if (provided) {
      this.currentDetail.set(provided);
    }

    this.initializeSelections();

    // Se ainda não temos detail (ou previewUrl nos resultados), busca GET /images/:id.
    const needsFetch =
      !provided ||
      !provided.previewUrl ||
      provided.results.some((r) => !r.previewUrl);
    if (needsFetch) {
      this.fetchDetail(false);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }

    const target = event.target as HTMLElement | null;
    const tag = target?.tagName?.toUpperCase() ?? '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      return;
    }

    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
      return;
    }
    if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.zoomOut();
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      this.resetView();
      return;
    }

    const isCurtainSlider = target?.getAttribute('role') === 'slider';
    if (!isCurtainSlider && this.zoom() > MIN_ZOOM) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this.nudgePan(PAN_KEYBOARD_STEP, 0);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.nudgePan(-PAN_KEYBOARD_STEP, 0);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.nudgePan(0, PAN_KEYBOARD_STEP);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        this.nudgePan(0, -PAN_KEYBOARD_STEP);
      }
    }
  }

  setMode(nextMode: CompareMode): void {
    this.mode.set(nextMode);
  }

  selectLeftVersion(versionId: string): void {
    this.leftVersionId.set(versionId);
  }

  selectRightVersion(versionId: string): void {
    this.rightVersionId.set(versionId);
  }

  swapVersions(): void {
    const left = this.leftVersionId();
    const right = this.rightVersionId();
    this.leftVersionId.set(right);
    this.rightVersionId.set(left);
  }

  zoomIn(): void {
    this.setZoom(this.zoom() + ZOOM_STEP);
  }

  zoomOut(): void {
    this.setZoom(this.zoom() - ZOOM_STEP);
  }

  resetView(): void {
    this.zoom.set(MIN_ZOOM);
    this.panX.set(0);
    this.panY.set(0);
  }

  toggleDoubleClickZoom(): void {
    if (this.zoom() > MIN_ZOOM) {
      this.resetView();
    } else {
      this.setZoom(2);
    }
  }

  onWheel(event: WheelEvent): void {
    event.preventDefault();
    const direction = event.deltaY < 0 ? 1 : -1;
    this.setZoom(this.zoom() + direction * ZOOM_STEP);
  }

  onStagePointerDown(event: PointerEvent): void {
    if (this.draggingCurtainPointerId !== null) return;
    const stage = event.currentTarget as HTMLElement | null;
    stage?.setPointerCapture?.(event.pointerId);
    this.activePointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (this.activePointers.size === 2) {
      this.pinchStartDistance = this.computePinchDistance();
      this.pinchStartZoom = this.zoom();
      this.isDragging.set(false);
    } else if (this.activePointers.size === 1 && this.zoom() > MIN_ZOOM) {
      this.isDragging.set(true);
    }
  }

  onStagePointerMove(event: PointerEvent): void {
    if (!this.activePointers.has(event.pointerId)) return;

    const previous = this.activePointers.get(event.pointerId)!;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    this.activePointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (this.activePointers.size === 2) {
      const currentDist = this.computePinchDistance();
      if (this.pinchStartDistance && this.pinchStartDistance > 0 && currentDist) {
        const nextZoom = this.pinchStartZoom * (currentDist / this.pinchStartDistance);
        this.setZoom(nextZoom);
      }
      this.nudgePan(dx / 2, dy / 2);
      return;
    }

    if (this.activePointers.size === 1 && this.zoom() > MIN_ZOOM) {
      this.nudgePan(dx, dy);
    }
  }

  onStagePointerUp(event: PointerEvent): void {
    const stage = event.currentTarget as HTMLElement | null;
    if (stage?.hasPointerCapture?.(event.pointerId)) {
      stage.releasePointerCapture(event.pointerId);
    }
    this.activePointers.delete(event.pointerId);

    if (this.activePointers.size < 2) {
      this.pinchStartDistance = null;
    }
    if (this.activePointers.size === 0) {
      this.isDragging.set(false);
    }
  }

  onCurtainPointerDown(event: PointerEvent): void {
    event.stopPropagation();
    event.preventDefault();
    const target = event.currentTarget as HTMLElement | null;
    target?.setPointerCapture?.(event.pointerId);
    target?.focus();
    this.draggingCurtainPointerId = event.pointerId;
    this.updateCurtainFromClientX(event.clientX);
  }

  onCurtainPointerMove(event: PointerEvent): void {
    if (this.draggingCurtainPointerId !== event.pointerId) return;
    event.stopPropagation();
    this.updateCurtainFromClientX(event.clientX);
  }

  onCurtainPointerUp(event: PointerEvent): void {
    if (this.draggingCurtainPointerId !== event.pointerId) return;
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement | null;
    if (target?.hasPointerCapture?.(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }
    this.draggingCurtainPointerId = null;
  }

  onCurtainKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 10 : 2;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.curtainPercent.update((v) => Math.max(0, v - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.curtainPercent.update((v) => Math.min(100, v + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.curtainPercent.set(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.curtainPercent.set(100);
    }
  }

  onImageLoaded(side: 'left' | 'right'): void {
    if (side === 'left') {
      this.leftStatus.set('loaded');
    } else {
      this.rightStatus.set('loaded');
    }
  }

  onImageError(side: 'left' | 'right'): void {
    const version = side === 'left' ? this.leftVersion() : this.rightVersion();
    const retryKey = `${side}:${version?.id ?? 'unknown'}`;

    // Renovação automática silenciosa caso a URL assinada tenha expirado (sem fechar o visualizador).
    if (!this.autoRetriedKeys.has(retryKey)) {
      this.autoRetriedKeys.add(retryKey);
      if (side === 'left') {
        this.leftStatus.set('loading');
      } else {
        this.rightStatus.set('loading');
      }
      this.fetchDetail(true);
      return;
    }

    if (side === 'left') {
      this.leftStatus.set('error');
    } else {
      this.rightStatus.set('error');
    }
  }

  retryLoad(): void {
    this.autoRetriedKeys.clear();
    this.detailError.set(null);
    this.leftStatus.set('loading');
    this.rightStatus.set('loading');
    this.fetchDetail(true);
  }

  close(): void {
    this.closed.emit();
  }

  private initializeSelections(): void {
    const list = this.versions();
    this.leftVersionId.set('original');

    const requestedRight = this.initialRightResultId();
    if (requestedRight && list.some((item) => item.id === requestedRight)) {
      this.rightVersionId.set(requestedRight);
    } else if (list.length > 1) {
      this.rightVersionId.set(list[1].id);
    } else if (list.length > 0) {
      this.rightVersionId.set(list[0].id);
    }
  }

  private fetchDetail(forceRefresh: boolean): void {
    this.refreshSub?.unsubscribe();
    this.refreshingDetail.set(true);
    this.detailError.set(null);

    this.refreshSub = this.imageService
      .getImage(this.image().id, forceRefresh ? { refresh: true } : undefined)
      .pipe(
        timeout({ first: 8000 }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (freshDetail) => {
          this.refreshingDetail.set(false);
          this.currentDetail.set(freshDetail);

          // Se rightVersionId ainda estava vazio ou fallback, seleciona o resultado inicial/mais recente.
          const currentRight = this.rightVersionId();
          const available = this.versions();
          if (!available.some((item) => item.id === currentRight)) {
            this.initializeSelections();
          }

          this.reloadNonce.update((n) => n + 1);
        },
        error: () => {
          this.refreshingDetail.set(false);
          this.detailError.set(
            'Não foi possível carregar ou renovar os links das imagens.',
          );
          if (this.leftStatus() === 'loading') {
            this.leftStatus.set('error');
          }
          if (this.rightStatus() === 'loading') {
            this.rightStatus.set('error');
          }
        },
      });
  }

  private resolveSideSource(
    side: 'left' | 'right',
    version: CompareVersionOption | null,
  ): void {
    if (side === 'left') {
      this.leftSub?.unsubscribe();
      this.leftSub = null;
    } else {
      this.rightSub?.unsubscribe();
      this.rightSub = null;
    }

    if (!version || !version.sourceUrl) {
      if (side === 'left') {
        this.leftSrc.set(null);
        this.leftStatus.set('error');
      } else {
        this.rightSrc.set(null);
        this.rightStatus.set('error');
      }
      return;
    }

    const previousSrc = side === 'left' ? this.leftSrc() : this.rightSrc();
    const previousStatus = side === 'left' ? this.leftStatus() : this.rightStatus();

    if (side === 'left') {
      this.leftStatus.set('loading');
    } else {
      this.rightStatus.set('loading');
    }

    const sub = this.imageService
      .imageSource(version.sourceUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((resolvedUrl) => {
        if (!resolvedUrl) {
          if (side === 'left') {
            this.leftSrc.set(null);
          } else {
            this.rightSrc.set(null);
          }
          this.onImageError(side);
          return;
        }
        if (side === 'left') {
          this.leftSrc.set(resolvedUrl);
          if (resolvedUrl === previousSrc && previousStatus === 'loaded') {
            this.leftStatus.set('loaded');
          }
        } else {
          this.rightSrc.set(resolvedUrl);
          if (resolvedUrl === previousSrc && previousStatus === 'loaded') {
            this.rightStatus.set('loaded');
          }
        }
      });

    if (side === 'left') {
      this.leftSub = sub;
    } else {
      this.rightSub = sub;
    }
  }

  private setZoom(nextValue: number): void {
    const clamped = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, Math.round(nextValue * 100) / 100),
    );
    this.zoom.set(clamped);
    if (clamped <= MIN_ZOOM) {
      this.panX.set(0);
      this.panY.set(0);
    } else {
      this.clampPan();
    }
  }

  private nudgePan(dx: number, dy: number): void {
    if (this.zoom() <= MIN_ZOOM) return;
    this.panX.update((x) => x + dx);
    this.panY.update((y) => y + dy);
    this.clampPan();
  }

  private clampPan(): void {
    const scale = this.zoom();
    const stageEl =
      this.mode() === 'curtain'
        ? this.curtainStageRef()?.nativeElement
        : this.leftStageRef()?.nativeElement;
    const width = stageEl?.clientWidth || 640;
    const height = stageEl?.clientHeight || 480;
    const maxOffsetX = ((scale - 1) * width) / 2;
    const maxOffsetY = ((scale - 1) * height) / 2;

    this.panX.update((x) => Math.max(-maxOffsetX, Math.min(maxOffsetX, x)));
    this.panY.update((y) => Math.max(-maxOffsetY, Math.min(maxOffsetY, y)));
  }

  private computePinchDistance(): number | null {
    const points = Array.from(this.activePointers.values());
    if (points.length < 2) return null;
    const dx = points[0].x - points[1].x;
    const dy = points[0].y - points[1].y;
    return Math.hypot(dx, dy);
  }

  private updateCurtainFromClientX(clientX: number): void {
    const stageEl = this.curtainStageRef()?.nativeElement;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const percent = Math.round(((clientX - rect.left) / rect.width) * 100);
    this.curtainPercent.set(Math.max(0, Math.min(100, percent)));
  }
}
