import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideClock,
  lucideCopy,
  lucideLink2,
  lucideRefreshCw,
  lucideShare2,
  lucideTrash2,
  lucideTriangleAlert,
  lucideX,
} from '@ng-icons/lucide';
import type { ImageResult, ImageSummary } from '../../models/image.model';
import {
  SHARE_EXPIRATION_OPTIONS,
  type ShareLinkCreated,
  type ShareLinkSummary,
} from '../../models/share-link.model';
import { ShareLinkService } from '../../services/share/share-link.service';

@Component({
  selector: 'app-share-link-dialog',
  standalone: true,
  imports: [DatePipe, NgIcon],
  viewProviders: [
    provideIcons({
      lucideShare2,
      lucideCopy,
      lucideCheck,
      lucideTrash2,
      lucideX,
      lucideClock,
      lucideLink2,
      lucideRefreshCw,
      lucideTriangleAlert,
    }),
  ],
  templateUrl: './share-link-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareLinkDialogComponent implements OnInit {
  private readonly shareLinkService = inject(ShareLinkService);
  private readonly destroyRef = inject(DestroyRef);

  readonly image = input.required<ImageSummary>();
  readonly result = input.required<ImageResult>();
  readonly closed = output<void>();

  readonly expirationOptions = SHARE_EXPIRATION_OPTIONS;
  readonly selectedHours = signal<number>(72);

  readonly creating = signal(false);
  readonly createError = signal<string | null>(null);
  readonly createdLink = signal<ShareLinkCreated | null>(null);
  readonly copied = signal(false);

  readonly links = signal<ShareLinkSummary[]>([]);
  readonly loadingLinks = signal(false);
  readonly linksError = signal<string | null>(null);
  readonly revokingIds = signal<ReadonlySet<string>>(new Set());

  readonly activeLinks = computed(() =>
    this.links().filter((link) => link.status === 'ACTIVE'),
  );
  readonly inactiveLinks = computed(() =>
    this.links().filter((link) => link.status !== 'ACTIVE'),
  );

  private copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.copyFeedbackTimer) {
        clearTimeout(this.copyFeedbackTimer);
      }
    });
  }

  ngOnInit(): void {
    this.loadLinks();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  selectHours(hours: number): void {
    this.selectedHours.set(hours);
    this.createError.set(null);
  }

  loadLinks(): void {
    this.loadingLinks.set(true);
    this.linksError.set(null);

    this.shareLinkService
      .listShareLinks(this.image().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.links.set(items);
          this.loadingLinks.set(false);
        },
        error: () => {
          this.loadingLinks.set(false);
          this.linksError.set(
            'Não foi possível carregar os links de compartilhamento.',
          );
        },
      });
  }

  createLink(): void {
    if (this.creating()) return;

    this.creating.set(true);
    this.createError.set(null);
    this.copied.set(false);

    this.shareLinkService
      .createShareLink(this.image().id, this.result().id, this.selectedHours())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.creating.set(false);
          this.createdLink.set(created);
          this.loadLinks();
        },
        error: (err: { error?: { message?: string } }) => {
          this.creating.set(false);
          this.createError.set(
            err?.error?.message ||
              'Não foi possível gerar o link de compartilhamento. Tente novamente.',
          );
        },
      });
  }

  async copyCreatedUrl(): Promise<void> {
    const url = this.createdLink()?.url;
    if (!url) return;

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        this.fallbackCopy(url);
      }
      this.copied.set(true);
      if (this.copyFeedbackTimer) {
        clearTimeout(this.copyFeedbackTimer);
      }
      this.copyFeedbackTimer = setTimeout(() => {
        this.copied.set(false);
      }, 2500);
    } catch {
      this.createError.set(
        'Não foi possível copiar automaticamente. Selecione e copie o link manualmente.',
      );
    }
  }

  isRevoking(linkId: string): boolean {
    return this.revokingIds().has(linkId);
  }

  revokeLink(link: ShareLinkSummary): void {
    if (this.isRevoking(link.id)) return;

    this.revokingIds.update((set) => new Set(set).add(link.id));
    this.linksError.set(null);

    this.shareLinkService
      .revokeShareLink(link.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          const revokedAt = new Date().toISOString();
          this.links.update((current) =>
            current.map((item) =>
              item.id === link.id
                ? { ...item, status: 'REVOKED' as const, revokedAt }
                : item,
            ),
          );
          if (this.createdLink()?.id === link.id) {
            this.createdLink.set(null);
          }
          this.revokingIds.update((set) => {
            const next = new Set(set);
            next.delete(link.id);
            return next;
          });
        },
        error: () => {
          this.linksError.set(
            'Não foi possível revogar o link. Tente novamente.',
          );
          this.revokingIds.update((set) => {
            const next = new Set(set);
            next.delete(link.id);
            return next;
          });
        },
      });
  }

  close(): void {
    this.closed.emit();
  }

  private fallbackCopy(text: string): void {
    if (typeof document === 'undefined') return;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
}
