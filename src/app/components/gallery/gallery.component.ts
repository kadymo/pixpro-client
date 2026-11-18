import {
  ChangeDetectionStrategy,
  Component,
  computed, DestroyRef, inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';

import {ImageResponse, ImageSummary} from '../../models/image.model';
import { GalleryStateComponent } from './gallery-state.component';
import { ImagePreviewComponent } from './image-preview.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import {ImageService} from '../../services/image.service';

type ViewMode = 'grid' | 'list';
type ImageStatus = ImageSummary['status'];

const STATUS_LABELS: Record<ImageStatus, string> = {
  UPLOADED: 'Enviada',
  QUEUED: 'Na fila',
  PROCESSING: 'Processando',
  COMPLETED: 'Concluída',
  FAILED: 'Falhou',
};

const STATUS_CLASSES: Record<ImageStatus, string> = {
  UPLOADED: 'bg-blue-50 text-blue-700 border-blue-200',
  QUEUED: 'bg-amber-50 text-amber-700 border-amber-200',
  PROCESSING: 'bg-violet-50 text-violet-700 border-violet-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
};

const MOCK_IMAGES: ImageSummary[] = [
  {
    id: '1',
    originalFilename: 'paisagem-montanhas.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 2457600,
    status: 'COMPLETED',
    projectId: null,
    url: 'https://picsum.photos/id/29/1600/1000',
    thumbnailUrl: 'https://picsum.photos/id/29/600/400',
    createdAt: '2026-11-11T14:30:00Z',
  },
  {
    id: '2',
    originalFilename: 'cachorro.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1843200,
    status: 'PROCESSING',
    projectId: null,
    url: 'https://picsum.photos/id/237/1000/1400',
    thumbnailUrl: 'https://picsum.photos/id/237/600/400',
    createdAt: '2026-11-11T13:20:00Z',
  },
  {
    id: '3',
    originalFilename: 'floresta.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 3276800,
    status: 'QUEUED',
    projectId: null,
    url: 'https://picsum.photos/id/15/1600/1000',
    thumbnailUrl: 'https://picsum.photos/id/15/600/400',
    createdAt: '2026-11-10T17:45:00Z',
  },
  {
    id: '4',
    originalFilename: 'arquitetura.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 921600,
    status: 'UPLOADED',
    projectId: null,
    url: 'https://picsum.photos/id/43/1600/1000',
    thumbnailUrl: 'https://picsum.photos/id/43/600/400',
    createdAt: '2026-11-10T10:15:00Z',
  },
  {
    id: '5',
    originalFilename: 'mar.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 4194304,
    status: 'FAILED',
    projectId: null,
    url: 'https://picsum.photos/id/16/1600/1000',
    thumbnailUrl: 'https://picsum.photos/id/16/600/400',
    createdAt: '2026-11-09T15:00:00Z',
  },
  {
    id: '6',
    originalFilename: 'viagem.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1572864,
    status: 'COMPLETED',
    projectId: null,
    url: 'https://picsum.photos/id/28/1600/1000',
    thumbnailUrl: 'https://picsum.photos/id/28/600/400',
    createdAt: '2026-11-08T11:30:00Z',
  },
];

@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [
    DatePipe,
    GalleryStateComponent,
    ImagePreviewComponent,
  ],
  templateUrl: './gallery.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryComponent {
  private readonly imageService = inject(ImageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pageSize = 20;
  private requestedPage = 1;

  readonly images = signal<ImageSummary[]>([]);
  readonly loading = signal(false);
  readonly meta = signal<ImageResponse['meta'] | null>(null);
  readonly status = signal<ImageStatus | undefined>(undefined);
  readonly statuses = Object.keys(STATUS_LABELS) as ImageStatus[];
  readonly viewMode = signal<ViewMode>('grid');
  readonly search = signal('');
  readonly error = signal<string | null>(null);
  readonly selectedImage = signal<ImageSummary | null>(null);

  // Guarda apenas as imagens cuja miniatura não carregou.
  readonly brokenThumbnails = signal<Set<string>>(new Set());

  readonly filteredImages = computed(() => {
    const query = this.search().trim().toLowerCase();

    return this.images().filter((image) =>
      image.originalFilename.toLowerCase().includes(query),
    );
  });

  readonly statusLabels = STATUS_LABELS;
  readonly statusClasses = STATUS_CLASSES;

  constructor() {
    this.loadImages();
  }

  loadImages(page = this.requestedPage): void {
    if (this.loading()) return;

    this.requestedPage = page;
    this.loading.set(true);
    this.error.set(null);
    this.images.set([]);
    this.meta.set(null);
    this.selectedImage.set(null);
    this.brokenThumbnails.set(new Set<string>());

    this.imageService
      .getAllImages(page, this.pageSize, this.status())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ items, meta }) => {
          this.images.set(items);
          this.meta.set(meta);
        },
        error: () => {
          this.error.set(
            'Não foi possível carregar suas imagens. Tente novamente.',
          );
        },
      });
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
  }

  closeImage(): void {
    this.selectedImage.set(null);
  }

  markThumbnailAsBroken(id: string): void {
    this.brokenThumbnails.update((ids) => new Set([...ids, id]));
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;

    return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  }

}
