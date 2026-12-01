import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import type { ImageDetail, ImageSummary } from '../../models/image.model';
import { ImageService } from '../../services/image/image.service';
import { ImageCompareViewerComponent } from './image-compare-viewer.component';

describe('ImageCompareViewerComponent (US-3.6)', () => {
  const sampleImage: ImageSummary = {
    id: 'img-1',
    originalFilename: 'paisagem.png',
    mimeType: 'image/png',
    sizeBytes: 4096,
    status: 'COMPLETED',
    projectId: null,
    url: 'https://cdn.example.com/original-full.png',
    thumbnailUrl: 'https://cdn.example.com/original-thumb.png',
    resultUrl: 'https://cdn.example.com/result-1-full.png',
    createdAt: '2026-12-01T10:00:00Z',
  };

  const sampleDetail: ImageDetail = {
    ...sampleImage,
    previewUrl: 'https://cdn.example.com/original-1600.png',
    results: [
      {
        id: 'res-2',
        jobId: 'job-2',
        modelId: 'yolo11n-detect',
        modelType: 'OBJECT_DETECTION',
        thumbnailUrl: 'https://cdn.example.com/res-2-thumb.png',
        previewUrl: 'https://cdn.example.com/res-2-1600.png',
        mimeType: 'image/png',
        sizeBytes: 3000,
        width: 1200,
        height: 800,
        detections: null,
        createdAt: '2026-12-01T10:10:00Z',
      },
      {
        id: 'res-1',
        jobId: 'job-1',
        modelId: 'espcn-enhance',
        modelType: 'ENHANCE',
        thumbnailUrl: 'https://cdn.example.com/res-1-thumb.png',
        previewUrl: 'https://cdn.example.com/res-1-1600.png',
        mimeType: 'image/png',
        sizeBytes: 5000,
        width: 1600,
        height: 1066,
        detections: null,
        createdAt: '2026-12-01T10:05:00Z',
      },
    ],
  };

  let imageService: jasmine.SpyObj<ImageService>;

  beforeEach(() => {
    imageService = jasmine.createSpyObj<ImageService>('ImageService', [
      'getImage',
      'imageSource',
    ]);
    imageService.imageSource.and.callFake((url: string) => of(url || null));
    imageService.getImage.and.returnValue(of(sampleDetail));

    TestBed.configureTestingModule({
      imports: [ImageCompareViewerComponent],
      providers: [{ provide: ImageService, useValue: imageService }],
    });
  });

  function createFixture() {
    const fixture = TestBed.createComponent(ImageCompareViewerComponent);
    fixture.componentRef.setInput('image', sampleImage);
    fixture.componentRef.setInput('detail', sampleDetail);
    fixture.detectChanges();
    return fixture;
  }

  it('alterna entre modo Cortina e Lado a Lado e permite comparar dois resultados entre si', () => {
    const fixture = createFixture();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    expect(component.mode()).toBe('curtain');
    expect(root.querySelector('[data-testid="compare-curtain-stage"]')).not.toBeNull();

    (root.querySelector('[data-testid="compare-mode-side-by-side"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.mode()).toBe('side-by-side');
    expect(root.querySelector('[data-testid="compare-side-by-side-stage"]')).not.toBeNull();

    // Seleciona Resultado 1 à esquerda e Resultado 2 à direita
    component.selectLeftVersion('res-1');
    component.selectRightVersion('res-2');
    fixture.detectChanges();

    expect(component.leftVersion()?.id).toBe('res-1');
    expect(component.rightVersion()?.id).toBe('res-2');
    expect(component.leftSrc()).toBe('https://cdn.example.com/res-1-1600.png');
    expect(component.rightSrc()).toBe('https://cdn.example.com/res-2-1600.png');
  });

  it('move a cortina pelas setas do teclado e sincroniza zoom com "Ajustar à tela"', () => {
    const fixture = createFixture();
    const component = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;

    const slider = root.querySelector('[data-testid="compare-curtain-slider"]') as HTMLElement;
    expect(slider.getAttribute('aria-valuenow')).toBe('50');

    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(component.curtainPercent()).toBe(52);

    slider.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }),
    );
    fixture.detectChanges();
    expect(component.curtainPercent()).toBe(42);

    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(component.curtainPercent()).toBe(0);

    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(component.curtainPercent()).toBe(100);

    // Zoom sincronizado e botão Ajustar à tela
    const fitBtn = root.querySelector('[data-testid="compare-fit-btn"]') as HTMLButtonElement;
    expect(fitBtn.disabled).toBeTrue();

    const imgs = Array.from(root.querySelectorAll('img'));
    expect(imgs.length).toBe(2);
    for (const img of imgs) {
      expect(img.classList.contains('h-full')).toBeTrue();
      expect(img.classList.contains('w-full')).toBeTrue();
      expect(img.classList.contains('object-contain')).toBeTrue();
    }

    (root.querySelector('[data-testid="compare-zoom-in"]') as HTMLButtonElement).click();
    (root.querySelector('[data-testid="compare-zoom-in"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.zoomPercent()).toBe(150);
    expect(fitBtn.disabled).toBeFalse();

    fitBtn.click();
    fixture.detectChanges();
    expect(component.zoomPercent()).toBe(100);
    expect(component.panX()).toBe(0);
    expect(component.panY()).toBe(0);
    expect(fitBtn.disabled).toBeTrue();
  });

  it('renova previewUrl automaticamente via getImage(refresh) ao falhar carregamento e exibe erro com "Tentar de novo" se persistir', () => {
    const renewedDetail: ImageDetail = {
      ...sampleDetail,
      previewUrl: 'https://cdn.example.com/original-1600-renewed.png',
    };
    imageService.getImage.and.returnValue(of(renewedDetail));

    const fixture = createFixture();
    const component = fixture.componentInstance;
    const closedSpy = spyOn(component.closed, 'emit');

    // 1ª falha simula URL assinada expirada -> renova sem fechar
    component.onImageError('left');
    fixture.detectChanges();

    expect(imageService.getImage).toHaveBeenCalledWith('img-1', { refresh: true });
    expect(component.leftSrc()).toBe('https://cdn.example.com/original-1600-renewed.png');
    expect(closedSpy).not.toHaveBeenCalled();

    // Se falhar novamente após renovação -> mostra estado de erro com "Tentar de novo"
    component.onImageError('left');
    fixture.detectChanges();
    expect(component.leftStatus()).toBe('error');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="compare-error-state"]')).not.toBeNull();

    // Clicar em "Tentar de novo" chama getImage novamente
    imageService.getImage.and.returnValue(throwError(() => new Error('offline')));
    (root.querySelector('[data-testid="compare-retry-btn"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.detailError()).toContain('Não foi possível');
  });
});
