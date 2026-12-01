import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { ShareLinkService } from './share-link.service';

describe('ShareLinkService (US-3.9)', () => {
  let service: ShareLinkService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            currentUser: {
              id: 'owner-1',
              name: 'Usuário',
              email: 'user@example.com',
              token: 'jwt-token-123',
            },
          },
        },
      ],
    });

    service = TestBed.inject(ShareLinkService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('envia Bearer token ao criar, listar e revogar links', () => {
    service.createShareLink('img-1', 'res-1', 168).subscribe();
    const createReq = http.expectOne('/api/images/img-1/results/res-1/share-links');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({ expiresInHours: 168 });
    expect(createReq.request.headers.get('Authorization')).toBe('Bearer jwt-token-123');
    createReq.flush({
      id: 'link-1',
      imageId: 'img-1',
      resultId: 'res-1',
      url: 'http://localhost:4200/s/tok',
      expiresAt: '2026-12-08T12:00:00Z',
      createdAt: '2026-12-01T12:00:00Z',
    });

    service.listShareLinks('img-1').subscribe();
    const listReq = http.expectOne('/api/images/img-1/share-links');
    expect(listReq.request.method).toBe('GET');
    expect(listReq.request.headers.get('Authorization')).toBe('Bearer jwt-token-123');
    listReq.flush([]);

    service.revokeShareLink('link-1').subscribe();
    const delReq = http.expectOne('/api/share-links/link-1');
    expect(delReq.request.method).toBe('DELETE');
    expect(delReq.request.headers.get('Authorization')).toBe('Bearer jwt-token-123');
    delReq.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('consulta /api/shared/:token sem header Authorization', () => {
    service.getSharedResult('public-token-xyz').subscribe();
    const req = http.expectOne('/api/shared/public-token-xyz');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({
      fileName: 'foto-espcn.png',
      mimeType: 'image/png',
      sizeBytes: 1024,
      width: 100,
      height: 100,
      modelId: 'espcn-enhance',
      modelType: 'ENHANCE',
      url: '/api/shared/public-token-xyz/file',
      downloadUrl: '/api/shared/public-token-xyz/file?download=1',
      expiresAt: '2026-12-04T12:00:00Z',
    });
  });
});
