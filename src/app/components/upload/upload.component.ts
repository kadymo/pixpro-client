import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideCloudUpload,
  lucideImage,
  lucideImages,
  lucideLock,
  lucideLogIn,
  lucideSparkles,
  lucideTriangleAlert,
  lucideUpload,
  lucideX,
} from '@ng-icons/lucide';
import { Subscription } from 'rxjs';
import { JobAcceptedResponse } from '../../api/generated/openapi.types';
import {
  BatchUploadResult,
  IMAGE_STATUS_LABELS,
  ImageStatus,
  ImageSummary,
  TERMINAL_IMAGE_STATUSES,
} from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageSourcePipe } from '../../services/image/image-source.pipe';
import { ImageService } from '../../services/image/image.service';
import { ProcessingProgressService } from '../../services/processing/processing-progress.service';
import { ProcessPanelComponent } from '../process-panel/process-panel.component';
import { ProcessingProgressBarComponent } from '../processing-progress/processing-progress-bar.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';
import { SuccessCheckComponent } from '../success-check/success-check.component';

const processingOrder: readonly ImageStatus[] = [
  'UPLOADED',
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
];

interface SelectedUpload {
  file: File;
  previewUrl: string;
}

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ImageSourcePipe,
    NgIcon,
    StatusBadgeComponent,
    ProcessingProgressBarComponent,
    ProcessPanelComponent,
    AnimateOnChangeDirective,
    SuccessCheckComponent,
  ],
  viewProviders: [
    provideIcons({
      lucideTriangleAlert,
      lucideX,
      lucideCheck,
      lucideSparkles,
      lucideImages,
      lucideUpload,
      lucideCloudUpload,
      lucideImage,
      lucideLock,
      lucideLogIn,
    }),
  ],
  templateUrl: './upload.component.html',
  styleUrls: ['./upload.component.css'],
})
export class UploadComponent {
  readonly maxImages = 10;
  selectedUploads: SelectedUpload[] = [];
  selectedFile: File | null = null;
  isDragging = false;
  isUploading = false;
  uploadProgress = 0;
  errorMessage: string | null = null;
  uploadedImage: ImageSummary | null = null;
  batchResults: BatchUploadResult[] = [];
  showAuthModal = false;
  showProcessPanel = false;
  isTrackingStatus = false;
  resultPreviewMode: 'result' | 'original' = 'result';

  readonly processingSteps = processingOrder.slice(1);
  readonly statusLabels = IMAGE_STATUS_LABELS;
  get batchSuccessCount(): number {
    return this.batchResults.filter((result) => result.success).length;
  }

  batchResultError(result: BatchUploadResult): string {
    return result.success ? '' : result.error.message;
  }

  private readonly destroyRef = inject(DestroyRef);
  private readonly progressService = inject(ProcessingProgressService);
  private uploadSub?: Subscription;
  private statusSub?: Subscription;
  private readonly batchStatusSubs = new Map<string, Subscription>();

  readonly maxSizeBytes = 10 * 1024 * 1024; // 10 MB
  readonly allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

  constructor(
    private readonly imageService: ImageService,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) {
    this.destroyRef.onDestroy(() => this.revokeSelectedPreviews());
    this.authService.currentUser$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.reset();
        this.cdr.markForCheck();
      });
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFilesSelection(Array.from(files));
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFilesSelection(Array.from(input.files));
    }
    input.value = '';
  }

  handleFileSelection(file: File) {
    this.handleFilesSelection([file]);
  }

  private handleFilesSelection(files: File[]) {
    if (this.isUploading) return;
    this.statusSub?.unsubscribe();
    this.isTrackingStatus = false;
    this.errorMessage = null;
    this.uploadedImage = null;
    this.batchResults = [];
    this.showProcessPanel = false;

    const remainingSlots = this.maxImages - this.selectedUploads.length;
    const filesToAdd = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      this.errorMessage = `É possível enviar no máximo ${this.maxImages} imagens por vez.`;
    }

    for (const file of filesToAdd) {
      if (!this.allowedTypes.includes(file.type)) {
        this.errorMessage ??= `Tipo de arquivo inválido (${file.type || 'desconhecido'}). Apenas imagens JPEG, PNG e WebP são permitidas.`;
        continue;
      }

      if (file.size > this.maxSizeBytes) {
        this.errorMessage ??= `O arquivo ${file.name} ultrapassa o limite de 10 MB.`;
        continue;
      }

      this.selectedUploads.push({ file, previewUrl: URL.createObjectURL(file) });
    }

    this.syncSelectedFile();
  }

  removeSelectedFile(index: number) {
    const [removed] = this.selectedUploads.splice(index, 1);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    this.syncSelectedFile();
  }

  private syncSelectedFile(): void {
    const first = this.selectedUploads[0];
    this.selectedFile = first?.file ?? null;
  }

  private revokeSelectedPreviews(): void {
    this.selectedUploads.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
    this.selectedUploads = [];
  }

  upload() {
    const files = this.selectedUploads.map(({ file }) => file);
    if (files.length === 0 && this.selectedFile) files.push(this.selectedFile);
    if (files.length === 0 || this.isUploading) return;

    if (!this.authService.isAuthenticated()) {
      this.showAuthModal = true;
      return;
    }

    this.isUploading = true;
    this.uploadProgress = 0;
    this.errorMessage = null;

    if (files.length > 1) {
      this.uploadSub = this.imageService
        .uploadBatch(files)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (event) => {
            if (event.type === 'progress') {
              this.uploadProgress = event.percent;
            } else {
              this.isUploading = false;
              this.uploadProgress = 100;
              this.batchResults = event.data;
              this.revokeSelectedPreviews();
              this.selectedFile = null;
              event.data.forEach((result) => {
                if (result.success) this.trackBatchStatus(result.image);
              });
            }
            this.cdr.markForCheck();
          },
          error: (err) => this.handleUploadError(err),
        });
      return;
    }

    this.uploadSub = this.imageService
      .upload(files[0])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event) => {
          if (event.type === 'progress') {
            this.uploadProgress = event.percent;
          } else if (event.type === 'completed') {
            this.isUploading = false;
            this.uploadProgress = 100;
            this.uploadedImage = event.data;
            this.revokeSelectedPreviews();
            this.selectedFile = null;
            this.trackStatus(event.data);
          }
          this.cdr.markForCheck();
        },
        error: (err) => this.handleUploadError(err),
      });
  }

  private handleUploadError(err: { status?: number; error?: { message?: string } }): void {
    this.isUploading = false;
    this.uploadProgress = 0;

    if (err.status === 401) {
      this.showAuthModal = true;
    } else if (err.status === 413) {
      this.errorMessage = 'Arquivo excede o limite máximo de 10 MB.';
    } else if (err.status === 415) {
      this.errorMessage =
        'Tipo de mídia não suportado. Envie apenas arquivos JPEG, PNG ou WebP válidos.';
    } else if (err.error?.message) {
      this.errorMessage = err.error.message;
    } else {
      this.errorMessage = 'Falha no envio da imagem. Verifique a conexão com o servidor.';
    }
    this.cdr.markForCheck();
  }

  private trackBatchStatus(image: ImageSummary): void {
    if (TERMINAL_IMAGE_STATUSES.includes(image.status)) return;

    let subscription: Subscription;
    subscription = this.imageService
      .watchStatus(image.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.batchResults = this.batchResults.map((result) =>
            result.success && result.image.id === image.id
              ? { ...result, image: { ...result.image, status } }
              : result,
          );
          this.cdr.markForCheck();
        },
        error: () => this.batchStatusSubs.delete(image.id),
        complete: () => this.batchStatusSubs.delete(image.id),
      });
    this.batchStatusSubs.set(image.id, subscription);
  }

  openProcessPanel(): void {
    if (!this.uploadedImage) return;
    this.showProcessPanel = true;
    this.cdr.markForCheck();
  }

  closeProcessPanel(): void {
    this.showProcessPanel = false;
    this.cdr.markForCheck();
  }

  onJobCreated(response: JobAcceptedResponse): void {
    this.showProcessPanel = false;
    if (!this.uploadedImage) return;
    const firstJob = response.jobs[0];
    this.uploadedImage = {
      ...this.uploadedImage,
      status: 'QUEUED',
      latestJobId: firstJob?.jobId ?? response.jobId,
      modelId: firstJob?.modelId ?? this.uploadedImage.modelId,
      modelType: firstJob?.modelType ?? this.uploadedImage.modelType,
      errorMessage: null,
    };
    this.resultPreviewMode = 'result';
    this.trackStatus(this.uploadedImage);
    this.cdr.markForCheck();
  }

  private trackStatus(image: ImageSummary): void {
    this.statusSub?.unsubscribe();
    if (TERMINAL_IMAGE_STATUSES.includes(image.status)) return;

    this.isTrackingStatus = true;
    const finish = () => {
      this.isTrackingStatus = false;
      this.cdr.markForCheck();
    };
    this.statusSub = this.imageService
      .watchStatus(image.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          if (this.uploadedImage?.id === image.id) {
            this.uploadedImage = { ...this.uploadedImage, status };
            if (
              TERMINAL_IMAGE_STATUSES.includes(status) &&
              typeof this.imageService.getImageSummary === 'function'
            ) {
              this.refreshSummaryDetails(image.id);
            }
            this.cdr.markForCheck();
          }
        },
        error: finish,
        complete: finish,
      });
  }

  private refreshSummaryDetails(imageId: string): void {
    this.imageService
      .getImageSummary(imageId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => {
          if (this.uploadedImage?.id === imageId) {
            this.uploadedImage = {
              ...this.uploadedImage,
              ...summary,
            };
            this.resultPreviewMode = summary.resultUrl ? 'result' : 'original';
            this.cdr.markForCheck();
          }
        },
        error: () => undefined,
      });
  }

  stepState(step: ImageStatus): 'pending' | 'current' | 'done' | 'failed' {
    const status = this.uploadedImage?.status ?? 'UPLOADED';
    const position = processingOrder.indexOf(
      status === 'FAILED' ? 'PROCESSING' : status,
    );
    const stepPosition = processingOrder.indexOf(step);
    if (stepPosition < position || status === 'COMPLETED') return 'done';
    if (stepPosition > position) return 'pending';
    return status === 'FAILED' ? 'failed' : 'current';
  }

  progressFor(imageId: string): number | null {
    return this.progressService.getProgress(imageId);
  }

  goToLogin() {
    this.showAuthModal = false;
    this.router.navigate(['/login']);
  }

  closeAuthModal() {
    this.showAuthModal = false;
  }

  reset() {
    this.uploadSub?.unsubscribe();
    this.statusSub?.unsubscribe();
    this.batchStatusSubs.forEach((subscription) => subscription.unsubscribe());
    this.batchStatusSubs.clear();
    this.revokeSelectedPreviews();
    this.isTrackingStatus = false;
    this.showProcessPanel = false;
    this.selectedFile = null;
    this.errorMessage = null;
    this.uploadedImage = null;
    this.batchResults = [];
    this.uploadProgress = 0;
    this.isUploading = false;
    this.resultPreviewMode = 'result';
  }

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}
