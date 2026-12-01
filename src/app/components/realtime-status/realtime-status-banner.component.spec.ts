import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../services/auth/auth.service';
import { NotificationSocketService } from '../../services/notifications/notification-socket.service';
import { RealtimeStatusBannerComponent } from './realtime-status-banner.component';

describe('RealtimeStatusBannerComponent (US-3.2)', () => {
  it('exibe aviso discreto apenas quando autenticado e em modo fallback', () => {
    const fallbackActive = signal(false);
    let currentUser: { token: string } | null = { token: 'jwt' };

    TestBed.configureTestingModule({
      imports: [RealtimeStatusBannerComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            get currentUser() {
              return currentUser;
            },
          },
        },
        {
          provide: NotificationSocketService,
          useValue: { fallbackActive },
        },
      ],
    });

    const fixture = TestBed.createComponent(RealtimeStatusBannerComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(
      root.querySelector('[data-testid="realtime-unavailable-banner"]'),
    ).toBeNull();

    fallbackActive.set(true);
    fixture.detectChanges();

    const banner = root.querySelector(
      '[data-testid="realtime-unavailable-banner"]',
    );
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain(
      'Atualização em tempo real indisponível',
    );

    fallbackActive.set(false);
    fixture.detectChanges();
    expect(
      root.querySelector('[data-testid="realtime-unavailable-banner"]'),
    ).toBeNull();

    fallbackActive.set(true);
    currentUser = null;
    fixture.detectChanges();
    expect(
      root.querySelector('[data-testid="realtime-unavailable-banner"]'),
    ).toBeNull();
  });
});
