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
  IMAGE_STATUS_LABELS,
  ImageStatus,
  ImageSummary,
  TERMINAL_IMAGE_STATUSES,
} from '../../models/image.model';
import { AuthService } from '../../services/auth.service';
import { ImageSourcePipe } from '../../services/image-source.pipe';
import { ImageService } from '../../services/image.service';
import { ProcessPanelComponent } from '../process-panel/process-panel.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

const processingOrder: readonly ImageStatus[] = [
  'UPLOADED',
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
];

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ImageSourcePipe,
    NgIcon,
    StatusBadgeComponent,
    ProcessPanelComponent,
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
  selectedFile: File | null = null;
  previewUrl: string | null = null;
  isDragging = false;
  isUploading = false;
  uploadProgress = 0;
  errorMessage: string | null = null;
  uploadedImage: ImageSummary | null = null;
  showAuthModal = false;
  showProcessPanel = false;
  isTrackingStatus = false;
  resultPreviewMode: 'result' | 'original' = 'result';

  readonly processingSteps = processingOrder.slice(1);
  readonly statusLabels = IMAGE_STATUS_LABELS;
  private readonly destroyRef = inject(DestroyRef);
  private uploadSub?: Subscription;
  private statusSub?: Subscription;

  readonly maxSizeBytes = 10 * 1024 * 1024; // 10 MB
  readonly allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

  constructor(
    private readonly imageService: ImageService,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) {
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
      this.handleFileSelection(files[0]);
    }
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFileSelection(input.files[0]);
    }
  }

  handleFileSelection(file: File) {
    if (this.isUploading) return;
    this.statusSub?.unsubscribe();
    this.isTrackingStatus = false;
    this.errorMessage = null;
    this.uploadedImage = null;
    this.showProcessPanel = false;

    if (!this.allowedTypes.includes(file.type)) {
      this.errorMessage = `Tipo de arquivo inválido (${file.type || 'desconhecido'}). Apenas imagens JPEG, PNG e WebP são permitidas.`;
      this.selectedFile = null;
      this.previewUrl = null;
      return;
    }

    if (file.size > this.maxSizeBytes) {
      this.errorMessage = `O arquivo ultrapassa o limite de 10 MB (tamanho: ${(file.size / (1024 * 1024)).toFixed(2)} MB).`;
      this.selectedFile = null;
      this.previewUrl = null;
      return;
    }

    this.selectedFile = file;

    const reader = new FileReader();
    reader.onload = () => {
      if (this.selectedFile !== file) return;
      this.previewUrl = reader.result as string;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }

  upload() {
    if (!this.selectedFile || this.isUploading) return;

    if (!this.authService.isAuthenticated()) {
      this.showAuthModal = true;
      return;
    }

    this.isUploading = true;
    this.uploadProgress = 0;
    this.errorMessage = null;

    this.uploadSub = this.imageService
      .upload(this.selectedFile)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event) => {
          if (event.type === 'progress') {
            this.uploadProgress = event.percent;
          } else if (event.type === 'completed') {
            this.isUploading = false;
            this.uploadProgress = 100;
            this.uploadedImage = event.data;
            this.selectedFile = null;
            this.previewUrl = null;
            this.trackStatus(event.data);
          }
          this.cdr.markForCheck();
        },
        error: (err) => {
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
              this.errorMessage =
                'Falha no envio da imagem. Verifique a conexão com o servidor.';
            }
            this.cdr.markForCheck();
          },
        });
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
    this.isTrackingStatus = false;
    this.showProcessPanel = false;
    this.selectedFile = null;
    this.previewUrl = null;
    this.errorMessage = null;
    this.uploadedImage = null;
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
