import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronDown,
  lucideCpu,
  lucideFolderKanban,
  lucideImages,
  lucideLogIn,
  lucideLogOut,
  lucideMenu,
  lucideUpload,
  lucideUser,
  lucideX,
} from '@ng-icons/lucide';
import { AuthService } from './services/auth/auth.service';
import { AnimateOnChangeDirective } from './directives/animate-change.directive';
import { NotificationToastContainerComponent } from './components/notification-toast/notification-toast-container.component';
import { RealtimeStatusBannerComponent } from './components/realtime-status/realtime-status-banner.component';

const ROUTE_ORDER: Record<string, number> = {
  '/upload': 0,
  '/models': 1,
  '/gallery': 2,
  '/projects': 3,
  '/login': 4,
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgIcon,
    AnimateOnChangeDirective,
    NotificationToastContainerComponent,
    RealtimeStatusBannerComponent,
  ],
  viewProviders: [
    provideIcons({
      lucideUpload,
      lucideCpu,
      lucideImages,
      lucideFolderKanban,
      lucideLogIn,
      lucideLogOut,
      lucideUser,
      lucideChevronDown,
      lucideMenu,
      lucideX,
    }),
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly userMenuRef =
    viewChild<ElementRef<HTMLElement>>('userMenuRef');

  readonly mobileMenuOpen = signal(false);
  readonly userMenuOpen = signal(false);
  readonly routeKey = signal('');
  readonly routeTransitionClass = signal('t-page-enter');

  private lastRouteIndex = 0;

  constructor(readonly authService: AuthService) {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        const cleanPath = event.urlAfterRedirects.split('?')[0].split('#')[0];
        const nextIndex = ROUTE_ORDER[cleanPath] ?? this.lastRouteIndex;

        if (this.routeKey()) {
          if (nextIndex > this.lastRouteIndex) {
            this.routeTransitionClass.set('t-page-forward');
          } else if (nextIndex < this.lastRouteIndex) {
            this.routeTransitionClass.set('t-page-backward');
          } else {
            this.routeTransitionClass.set('t-page-enter');
          }
        }

        this.lastRouteIndex = nextIndex;
        this.routeKey.set(cleanPath);
        this.mobileMenuOpen.set(false);
        this.userMenuOpen.set(false);
      });
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
    this.userMenuOpen.set(false);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  toggleUserMenu(): void {
    this.userMenuOpen.update((open) => !open);
  }

  logout(): void {
    this.userMenuOpen.set(false);
    this.mobileMenuOpen.set(false);
    this.authService.logout();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.userMenuOpen()) return;
    const container = this.userMenuRef()?.nativeElement;
    const target = event.target as Node | null;
    if (container && target && !container.contains(target)) {
      this.userMenuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.userMenuOpen()) {
      this.userMenuOpen.set(false);
    }
    if (this.mobileMenuOpen()) {
      this.mobileMenuOpen.set(false);
    }
  }
}
