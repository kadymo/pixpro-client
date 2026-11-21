import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { authExpiredInterceptor } from './auth-expired.interceptor';
import { AuthService, isJwtExpired } from './auth.service';

function makeJwtWithExp(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ sub: 'user-1', exp: expSeconds }));
  return `${header}.${payload}.sig`;
}

describe('AuthService & authExpiredInterceptor', () => {
  const storageKey = 'pixpro_auth_user';

  afterEach(() => {
    localStorage.removeItem(storageKey);
  });

  it('detecta JWT expirado corretamente e mantém tokens válidos/opacos', () => {
    const pastExp = Math.floor(Date.now() / 1000) - 60;
    const futureExp = Math.floor(Date.now() / 1000) + 3600;

    expect(isJwtExpired(makeJwtWithExp(pastExp))).toBeTrue();
    expect(isJwtExpired(makeJwtWithExp(futureExp))).toBeFalse();
    expect(isJwtExpired('opaque-test-token')).toBeFalse();
  });

  it('descarta sessão do localStorage ao inicializar com JWT expirado', () => {
    const pastExp = Math.floor(Date.now() / 1000) - 60;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        id: 'user-1',
        name: 'Maria',
        email: 'maria@pixpro.com',
        token: makeJwtWithExp(pastExp),
      }),
    );

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(AuthService);

    expect(service.currentUser).toBeNull();
    expect(service.isAuthenticated()).toBeFalse();
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  it('limpa sessão ao receber 401 de rotas protegidas, mas ignora 401 do login', () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        id: 'user-1',
        name: 'Maria',
        email: 'maria@pixpro.com',
        token: makeJwtWithExp(futureExp),
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authExpiredInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const service = TestBed.inject(AuthService);
    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);

    expect(service.isAuthenticated()).toBeTrue();

    // 401 on /auth/login should not clear an existing session prematurely
    http.post('/api/auth/login', {}).subscribe({ error: () => {} });
    httpMock.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(service.isAuthenticated()).toBeTrue();

    // 401 on protected endpoint must log the user out immediately
    http.get('/api/models').subscribe({ error: () => {} });
    httpMock.expectOne('/api/models').flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(service.currentUser).toBeNull();
    expect(service.isAuthenticated()).toBeFalse();
    httpMock.verify();
  });
});
