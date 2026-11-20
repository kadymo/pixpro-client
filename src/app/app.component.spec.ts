import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { AuthService } from './services/auth.service';

describe('AppComponent', () => {
  it('renderiza a marca e o link da galeria', () => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter(routes),
        { provide: AuthService, useValue: { currentUser: null } },
      ],
    });
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('header a')?.textContent).toContain('PixPro');
    expect(root.querySelector('a[href="/gallery"]')?.textContent).toContain('Galeria');
  });
});
