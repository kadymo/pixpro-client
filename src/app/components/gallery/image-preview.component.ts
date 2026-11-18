import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';

import { ImageSummary } from '../../models/image.model';

@Component({
  selector: 'app-image-preview',
  standalone: true,
  imports: [DatePipe],
  template: `
    <dialog
      #dialog
      aria-labelledby="preview-title"
      (click)="onDialogClick($event)"
      (close)="closed.emit()"
      class="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-5xl
             overflow-y-auto rounded-xl border border-neutral-200
             bg-white p-0 text-neutral-900 shadow-xl
             backdrop:bg-neutral-900/60 backdrop:backdrop-blur-sm"
    >
      <div class="flex items-center justify-between gap-4 border-b border-neutral-100 p-4">
        <h2 id="preview-title" class="min-w-0 truncate text-sm font-semibold">
          {{ image().originalFilename }}
        </h2>

        <button
          type="button"
          autofocus
          aria-label="Fechar visualização"
          (click)="close()"
          class="flex h-8 w-8 shrink-0 items-center justify-center
                 rounded-lg text-neutral-500 transition-colors
                 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <svg
            class="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-width="2"
              d="m6 6 12 12M6 18 18 6"
            />
          </svg>
        </button>
      </div>

      <div class="flex min-h-48 items-center justify-center bg-neutral-50 p-4 sm:p-6">
        @if (imageError()) {
          <p role="alert" class="py-12 text-sm text-neutral-500">
            Não foi possível carregar a imagem.
          </p>
        } @else {
          <img
            [src]="image().url"
            [alt]="image().originalFilename"
            (error)="imageError.set(true)"
            class="max-h-[65vh] max-w-full rounded-lg object-contain"
          />
        }
      </div>

      <div
        class="flex flex-col gap-4 border-t border-neutral-100 p-4
               sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-500">
          <span>
            {{ image().createdAt | date: 'dd/MM/yyyy HH:mm' }}
          </span>
          <span>{{ formattedSize() }}</span>
          <span>{{ image().mimeType }}</span>
        </div>

        <span
          [class]="
            'w-fit shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ' +
            statusClass()
          "
        >
          {{ statusLabel() }}
        </span>
      </div>
    </dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImagePreviewComponent implements AfterViewInit {
  readonly image = input.required<ImageSummary>();
  readonly statusLabel = input.required<string>();
  readonly statusClass = input.required<string>();
  readonly formattedSize = input.required<string>();

  readonly closed = output<void>();
  readonly imageError = signal(false);

  private readonly dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  onDialogClick(event: MouseEvent): void {
    const dialog = this.dialog().nativeElement;

    if (event.target !== dialog) return;

    const bounds = dialog.getBoundingClientRect();

    const clickedOutside =
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom;

    if (clickedOutside) {
      this.close();
    }
  }
}
