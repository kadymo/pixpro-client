import { AsyncPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed,
  inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  EMPTY, Subject, catchError, exhaustMap, map, of, startWith, switchMap,
  takeWhile, timeout, timer,
} from 'rxjs';
import {
  IMAGE_STATUS_LABELS,
  ImageResponse,
  ImageStatus,
  ImageSummary,
  TERMINAL_IMAGE_STATUSES,
} from '../../models/image.model';
import { AuthService } from '../../services/auth.service';
import { ImageService } from '../../services/image.service';
import { ImageSourcePipe } from '../../services/image-source.pipe';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

type ViewMode = 'grid' | 'list';

@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [AsyncPipe, DatePipe, RouterLink, ImageSourcePipe, StatusBadgeComponent],
  templateUrl: './gallery.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryComponent {
  private readonly imageService = inject(ImageService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly previewDialog = viewChild<ElementRef<HTMLDialogElement>>('previewDialog');
  private readonly pageSize = 20;
  private readonly pageRequests = new Subject<number>();
  private requestedPage = 1;

  readonly images = signal<ImageSummary[]>([]);
  readonly loading = signal(false);
  readonly meta = signal<ImageResponse['meta'] | null>(null);
  readonly status = signal<ImageStatus | undefined>(undefined);
  readonly statuses = Object.keys(IMAGE_STATUS_LABELS) as ImageStatus[];
  readonly statusLabels = IMAGE_STATUS_LABELS;
  readonly viewMode = signal<ViewMode>('grid');
  readonly search = signal('');
  readonly error = signal<string | null>(null);
  readonly loginMessage = signal<string | null>(null);
  readonly selectedImage = signal<ImageSummary | null>(null);
  readonly brokenThumbnails = signal(new Map<string, string>());

  readonly filteredImages = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.images().filter((image) => image.originalFilename.toLowerCase().includes(query));
  });

  constructor() {
    this.auth.currentUser$.pipe(
      switchMap((user) => {
        this.requestedPage = 1;
        this.status.set(undefined);
        this.search.set('');
        this.clearPage();
        this.loginMessage.set(user?.token ? null : 'Entre para ver suas imagens.');
        return user?.token
          ? this.pageRequests.pipe(startWith(1), switchMap((page) => this.watchPage(page)))
          : EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((result) => {
      this.loading.set(false);
      if (result.kind === 'expired') {
        this.clearPage();
        this.loginMessage.set('Sua sessão expirou. Entre novamente para ver suas imagens.');
        return;
      }
      if (result.kind === 'error') {
        this.error.set('Não foi possível atualizar suas imagens. Tentando novamente…');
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
      this.meta.set(meta);
      this.selectedImage.update((selected) =>
        selected && (items.find((image) => image.id === selected.id) ?? selected),
      );
    });
  }

  private watchPage(page: number) {
    this.clearPage();
    this.loading.set(true);
    const status = this.status();

    return timer(0, 2000).pipe(
      exhaustMap(() => this.imageService.getAllImages(page, this.pageSize, status).pipe(
        timeout({ first: 8000 }),
        map((response) => ({ kind: 'loaded', response }) as const),
        catchError((error: unknown) => {
          const expired = error instanceof HttpErrorResponse && [401, 403].includes(error.status);
          return of(expired ? { kind: 'expired' } as const : { kind: 'error' } as const);
        }),
      )),
      takeWhile(
        (result) =>
          result.kind !== 'expired' &&
          !(
            result.kind === 'loaded' &&
            result.response.items.length > 0 &&
            result.response.items.every((item) =>
              TERMINAL_IMAGE_STATUSES.includes(item.status),
            )
          ),
        true,
      ),
    );
  }

  private clearPage(): void {
    this.loading.set(false);
    this.error.set(null);
    this.images.set([]);
    this.meta.set(null);
    this.closeImage();
    this.brokenThumbnails.set(new Map());
  }

  loadImages(page = this.requestedPage): void {
    this.requestedPage = page;
    this.pageRequests.next(page);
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
    this.previewDialog()?.nativeElement.showModal();
  }

  closeImage(): void {
    const dialog = this.previewDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.selectedImage.set(null);
  }

  markThumbnailAsBroken(id: string, source: string): void {
    this.brokenThumbnails.update((sources) => new Map(sources).set(id, source));
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  }
}
