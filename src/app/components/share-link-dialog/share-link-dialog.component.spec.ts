import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import type { ImageResult, ImageSummary } from '../../models/image.model';
import type {
  ShareLinkCreated,
  ShareLinkSummary,
} from '../../models/share-link.model';
import { ShareLinkService } from '../../services/share/share-link.service';
import { ShareLinkDialogComponent } from './share-link-dialog.component';

describe('ShareLinkDialogComponent (US-3.9)', () => {
  const sampleImage: ImageSummary = {
    id: 'img-1',
    originalFilename: 'foto.png',
    mimeType: 'image/png',
    sizeBytes: 2048,
    status: 'COMPLETED',
    projectId: null,
    url: '',
    thumbnailUrl: '',
    createdAt: '2026-12-01T10:00:00Z',
  };

  const sampleResult: ImageResult = {
    id: 'res-1',
    jobId: 'job-1',
    modelId: 'espcn-enhance',
    modelType: 'ENHANCE',
    thumbnailUrl: '',
    mimeType: 'image/png',
    sizeBytes: 4096,
    width: 800,
    height: 600,
    detections: null,
    createdAt: '2026-12-01T10:05:00Z',
  };

  const activeLink: ShareLinkSummary = {
    id: 'link-1',
    imageId: 'img-1',
    resultId: 'res-1',
    modelId: 'espcn-enhance',
    modelType: 'ENHANCE',
    status: 'ACTIVE',
    expiresAt: '2026-12-04T10:05:00Z',
    revokedAt: null,
    createdAt: '2026-12-01T10:05:00Z',
  };

  const createdResponse: ShareLinkCreated = {
    id: 'link-2',
    imageId: 'img-1',
    resultId: 'res-1',
    url: 'http://localhost:4200/s/secret-token-value',
    expiresAt: '2026-12-08T10:05:00Z',
    createdAt: '2026-12-01T10:05:00Z',
  };

  let shareService: jasmine.SpyObj<ShareLinkService>;

  beforeEach(() => {
    shareService = jasmine.createSpyObj<ShareLinkService>('ShareLinkService', [
      'createShareLink',
      'listShareLinks',
      'revokeShareLink',
      'getSharedResult',
    ]);
    shareService.listShareLinks.and.returnValue(of([activeLink]));
    shareService.createShareLink.and.returnValue(of(createdResponse));
    shareService.revokeShareLink.and.returnValue(of(void 0));

    TestBed.configureTestingModule({
      imports: [ShareLinkDialogComponent],
      providers: [{ provide: ShareLinkService, useValue: shareService }],
    });
  });

  it('oferece validades (24h, 72h, 7d, 30d), cria link, exibe URL para cópia e revoga link ativo', () => {
    const fixture = TestBed.createComponent(ShareLinkDialogComponent);
    fixture.componentRef.setInput('image', sampleImage);
    fixture.componentRef.setInput('result', sampleResult);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="share-expiry-24"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="share-expiry-72"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="share-expiry-168"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="share-expiry-720"]')).not.toBeNull();

    // Seleciona 7 dias (168h) e gera link
    (root.querySelector('[data-testid="share-expiry-168"]') as HTMLButtonElement).click();
    (root.querySelector('[data-testid="share-generate-btn"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(shareService.createShareLink).toHaveBeenCalledOnceWith('img-1', 'res-1', 168);
    const urlInput = root.querySelector('[data-testid="share-created-url"]') as HTMLInputElement;
    expect(urlInput.value).toBe('http://localhost:4200/s/secret-token-value');

    // Revoga link ativo na lista
    const revokeBtn = root.querySelector('[data-testid="share-revoke-link-1"]') as HTMLButtonElement;
    revokeBtn.click();
    fixture.detectChanges();

    expect(shareService.revokeShareLink).toHaveBeenCalledOnceWith('link-1');
    expect(fixture.componentInstance.activeLinks().length).toBe(0);
  });
});
