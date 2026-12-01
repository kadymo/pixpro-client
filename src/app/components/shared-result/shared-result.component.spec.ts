import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { ShareLinkService } from '../../services/share/share-link.service';
import { SharedResultComponent } from './shared-result.component';

describe('SharedResultComponent (US-3.9)', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let shareService: jasmine.SpyObj<ShareLinkService>;

  beforeEach(() => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ token: 'valid-token' }));
    shareService = jasmine.createSpyObj<ShareLinkService>('ShareLinkService', [
      'getSharedResult',
    ]);

    TestBed.configureTestingModule({
      imports: [SharedResultComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable() },
        },
        { provide: ShareLinkService, useValue: shareService },
      ],
    });
  });

  it('exibe imagem, nome do arquivo e botão Baixar para link válido', () => {
    shareService.getSharedResult.and.returnValue(
      of({
        fileName: 'foto-espcn-enhance.png',
        mimeType: 'image/png',
        sizeBytes: 4096,
        width: 1280,
        height: 720,
        modelId: 'espcn-enhance',
        modelType: 'ENHANCE',
        url: '/api/shared/valid-token/file',
        downloadUrl: '/api/shared/valid-token/file?download=1',
        expiresAt: '2026-12-04T12:00:00Z',
      }),
    );

    const fixture = TestBed.createComponent(SharedResultComponent);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector('[data-testid="shared-result-filename"]')?.textContent,
    ).toContain('foto-espcn-enhance.png');
    expect(
      root.querySelector('[data-testid="shared-result-image"]')?.getAttribute('src'),
    ).toBe('/api/shared/valid-token/file');
    expect(
      root.querySelector('[data-testid="shared-download-btn"]')?.getAttribute('href'),
    ).toBe('/api/shared/valid-token/file?download=1');
  });

  it('exibe mensagens claras para link expirado (410), revogado (410) e inexistente (404)', () => {
    shareService.getSharedResult.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 410,
            error: { code: 'SHARE_LINK_EXPIRED' },
          }),
      ),
    );
    const fixture = TestBed.createComponent(SharedResultComponent);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="shared-state-expired"]',
      ),
    ).not.toBeNull();

    shareService.getSharedResult.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 410,
            error: { code: 'SHARE_LINK_REVOKED' },
          }),
      ),
    );
    paramMap$.next(convertToParamMap({ token: 'revoked-token' }));
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="shared-state-revoked"]',
      ),
    ).not.toBeNull();

    shareService.getSharedResult.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    paramMap$.next(convertToParamMap({ token: 'missing-token' }));
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="shared-state-not-found"]',
      ),
    ).not.toBeNull();
  });
});
