import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { AuthService } from './services/auth/auth.service';

describe('AppComponent', () => {
      beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [AppComponent],
        providers: [
          provideRouter(routes),
          provideHttpClient(),
          { provide: AuthService, useValue: { currentUser: null } },
        ],
      }).compileComponents();
    });

    it('should create the app', () => {
      const fixture = TestBed.createComponent(AppComponent);
      const app = fixture.componentInstance;
      expect(app).toBeTruthy();
    });

      it('renderiza a marca e os links de navegação (Modelos IA e Galeria)', () => {
        const fixture = TestBed.createComponent(AppComponent);
        fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('header a')?.textContent).toContain('PixPro');
        expect(root.querySelector('a[href="/models"]')?.textContent).toContain(
          'Modelos IA',
        );
        expect(root.querySelector('a[href="/gallery"]')?.textContent).toContain(
          'Galeria',
        );
        expect(root.querySelector('a[href="/projects"]')?.textContent).toContain(
          'Projetos',
        );
      });
    });
