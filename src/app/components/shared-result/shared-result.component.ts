import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideClock,
  lucideDownload,
  lucideImageOff,
  lucideRefreshCw,
  lucideShieldAlert,
  lucideSparkles,
  lucideTriangleAlert,
} from '@ng-icons/lucide';
import type { SharedResultView } from '../../models/share-link.model';
import { ShareLinkService } from '../../services/share/share-link.service';

export type SharedViewState =
  | 'loading'
  | 'ready'
  | 'expired'
  | 'revoked'
  | 'not_found'
  | 'rate_limited'
  | 'error';

@Component({
  selector: 'app-shared-result',
  standalone: true,
  imports: [DatePipe, RouterLink, NgIcon],
  viewProviders: [
    provideIcons({
      lucideDownload,
      lucideClock,
      lucideShieldAlert,
      lucideImageOff,
      lucideTriangleAlert,
      lucideRefreshCw,
      lucideSparkles,
    }),
  ],
  templateUrl: './shared-result.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedResultComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly shareLinkService = inject(ShareLinkService);
  private readonly destroyRef = inject(DestroyRef);

  readonly state = signal<SharedViewState>('loading');
  readonly shared = signal<SharedResultView | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly imageLoadFailed = signal(false);

  private currentToken = '';

  constructor() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const token = params.get('token')?.trim() ?? '';
        this.currentToken = token;
        this.loadShared(token);
      });
  }

  retry(): void {
    if (!this.currentToken) return;
    this.loadShared(this.currentToken);
  }

  onImageError(): void {
    this.imageLoadFailed.set(true);
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private loadShared(token: string): void {
    this.shared.set(null);
    this.errorMessage.set(null);
    this.imageLoadFailed.set(false);

    if (!token) {
      this.state.set('not_found');
      return;
    }

    this.state.set('loading');

    this.shareLinkService
      .getSharedResult(token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.shared.set(view);
          this.state.set('ready');
        },
        error: (err: unknown) => {
          this.handleLoadError(err);
        },
      });
  }

  private handleLoadError(err: unknown): void {
    if (err instanceof HttpErrorResponse) {
      const code =
        typeof err.error?.code === 'string' ? err.error.code.toUpperCase() : '';

      if (err.status === 410) {
        if (code === 'SHARE_LINK_REVOKED') {
          this.state.set('revoked');
          return;
        }
        this.state.set('expired');
        return;
      }

      if (err.status === 404) {
        this.state.set('not_found');
        return;
      }

      if (err.status === 429) {
        this.state.set('rate_limited');
        return;
      }
    }

    this.state.set('error');
    this.errorMessage.set(
      'Não foi possível carregar o resultado compartilhado. Tente novamente em instantes.',
    );
  }
}
