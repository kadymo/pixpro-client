import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ImageService } from '../../services/image.service';
import { AuthService } from '../../services/auth.service';
import { ImageSummary } from '../../models/image.model';

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [CommonModule],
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

  readonly maxSizeBytes = 10 * 1024 * 1024; // 10 MB
  readonly allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

  constructor(
    private readonly imageService: ImageService,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) {}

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
    this.errorMessage = null;
    this.uploadedImage = null;

    // Validação de tipo
    if (!this.allowedTypes.includes(file.type)) {
      this.errorMessage = `Tipo de arquivo inválido (${file.type || 'desconhecido'}). Apenas imagens JPEG, PNG e WebP são permitidas.`;
      this.selectedFile = null;
      this.previewUrl = null;
      return;
    }

    // Validação de tamanho
    if (file.size > this.maxSizeBytes) {
      this.errorMessage = `O arquivo ultrapassa o limite de 10 MB (tamanho: ${(file.size / (1024 * 1024)).toFixed(2)} MB).`;
      this.selectedFile = null;
      this.previewUrl = null;
      return;
    }

    this.selectedFile = file;

    // Gerar pré-visualização instantânea
    const reader = new FileReader();
    reader.onload = () => {
      this.previewUrl = reader.result as string;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }

  upload() {
    if (!this.selectedFile || this.isUploading) return;

    // Verificação no front-end de usuário não autenticado
    if (!this.authService.isAuthenticated()) {
      this.showAuthModal = true;
      return;
    }

    this.isUploading = true;
    this.uploadProgress = 0;
    this.errorMessage = null;

    this.imageService.upload(this.selectedFile).subscribe({
      next: (event) => {
        if (event.type === 'progress') {
          this.uploadProgress = event.percent;
        } else if (event.type === 'completed') {
          this.isUploading = false;
          this.uploadProgress = 100;
          this.uploadedImage = event.data;
          this.selectedFile = null;
          this.previewUrl = null;
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isUploading = false;
        this.uploadProgress = 0;

        if (err.status === 413) {
          this.errorMessage = 'Arquivo excede o limite máximo de 10 MB.';
        } else if (err.status === 415) {
          this.errorMessage = 'Tipo de mídia não suportado. Envie apenas arquivos JPEG, PNG ou WebP válidos.';
        } else if (err.error?.message) {
          this.errorMessage = err.error.message;
        } else {
          this.errorMessage = 'Falha no envio da imagem. Verifique a conexão com o servidor.';
        }
        this.cdr.markForCheck();
      },
    });
  }

  goToLogin() {
    this.showAuthModal = false;
    this.router.navigate(['/login']);
  }

  closeAuthModal() {
    this.showAuthModal = false;
  }

  reset() {
    this.selectedFile = null;
    this.previewUrl = null;
    this.errorMessage = null;
    this.uploadedImage = null;
    this.uploadProgress = 0;
    this.isUploading = false;
  }

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}
