import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { User } from '../../models/auth.model';
import { ImageStatus, ImageSummary } from '../../models/image.model';
import { AuthService } from '../../services/auth/auth.service';
import { ImageService } from '../../services/image/image.service';
import { UploadComponent } from './upload.component';

describe('UploadComponent', () => {
  it('acompanha as etapas do arquivo enviado e cancela a consulta ao limpar o upload', () => {
    const statuses = new Subject<ImageStatus>();
    const session = new BehaviorSubject<User | null>({
      id: 'owner', token: 'jwt', name: 'Usuário', email: 'usuario@example.com',
    });
    const image: ImageSummary = {
      id: 'photo', originalFilename: 'foto.png', mimeType: 'image/png', sizeBytes: 32,
      status: 'UPLOADED', projectId: null, url: '', thumbnailUrl: '',
      createdAt: '2026-11-19T12:00:00Z',
    };
    const service = jasmine.createSpyObj<ImageService>('ImageService', ['upload', 'uploadBatch', 'watchStatus', 'imageSource']);
    service.upload.and.returnValue(of({ type: 'completed', data: image }));
    service.watchStatus.and.returnValue(statuses);
    service.imageSource.and.returnValue(of(null));
    TestBed.configureTestingModule({
      imports: [UploadComponent],
      providers: [
        provideRouter([]),
        { provide: ImageService, useValue: service },
        { provide: AuthService, useValue: { currentUser$: session.asObservable(), isAuthenticated: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(UploadComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.selectedFile = new File(['photo'], 'foto.png', { type: 'image/png' });
    fixture.componentInstance.upload();
    expect(service.watchStatus).toHaveBeenCalledOnceWith('photo');

    statuses.next('QUEUED');
    fixture.detectChanges();
    expect(root.querySelector('[aria-current="step"]')?.textContent).toContain('Na fila');

    statuses.next('PROCESSING');
    fixture.detectChanges();
    expect(root.querySelector('[data-status="PROCESSING"]')?.textContent).toContain('Processando');

    statuses.next('COMPLETED');
    fixture.detectChanges();
    expect(root.querySelector('[data-status="COMPLETED"]')?.textContent).toContain('Concluída');
    expect(root.textContent).toContain('Processamento concluído');

    fixture.componentInstance.reset();
    expect(statuses.observed).toBeFalse();
  });

  it('envia a seleção múltipla em lote e apresenta cada imagem retornada', () => {
    const statuses = new Subject<ImageStatus>();
    const session = new BehaviorSubject<User | null>({
      id: 'owner', token: 'jwt', name: 'Usuário', email: 'usuario@example.com',
    });
    const images: ImageSummary[] = [
      {
        id: 'photo-1', originalFilename: 'foto-1.png', mimeType: 'image/png', sizeBytes: 32,
        status: 'UPLOADED', projectId: null, url: '', thumbnailUrl: '',
        createdAt: '2026-11-19T12:00:00Z',
      },
      {
        id: 'photo-2', originalFilename: 'foto-2.png', mimeType: 'image/png', sizeBytes: 32,
        status: 'UPLOADED', projectId: null, url: '', thumbnailUrl: '',
        createdAt: '2026-11-19T12:00:00Z',
      },
    ];
    const files = [
      new File(['photo1'], 'foto-1.png', { type: 'image/png' }),
      new File(['photo2'], 'foto-2.png', { type: 'image/png' }),
    ];
    const service = jasmine.createSpyObj<ImageService>('ImageService', ['upload', 'uploadBatch', 'watchStatus', 'imageSource']);
    service.uploadBatch.and.returnValue(of({
      type: 'completed',
      data: images.map((image) => ({
        filename: image.originalFilename,
        success: true as const,
        image,
      })),
    }));
    service.watchStatus.and.returnValue(statuses);
    service.imageSource.and.returnValue(of(null));
    TestBed.configureTestingModule({
      imports: [UploadComponent],
      providers: [
        provideRouter([]),
        { provide: ImageService, useValue: service },
        { provide: AuthService, useValue: { currentUser$: session.asObservable(), isAuthenticated: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(UploadComponent);
    spyOn(URL, 'revokeObjectURL');
    fixture.componentInstance.selectedUploads = files.map((file) => ({ file, previewUrl: 'blob:preview' }));

    fixture.componentInstance.upload();
    fixture.detectChanges();

    expect(service.uploadBatch).toHaveBeenCalledOnceWith(files);
    expect(service.upload).not.toHaveBeenCalled();
    expect(service.watchStatus).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelectorAll('article').length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('2 de 2 imagens enviadas');

    fixture.componentInstance.reset();
    fixture.componentInstance.selectedUploads = Array.from({ length: 10 }, (_, index) => ({
      file: new File([`photo-${index}`], `foto-${index}.png`, { type: 'image/png' }),
      previewUrl: 'blob:preview',
    }));
    fixture.componentInstance.handleFileSelection(
      new File(['extra'], 'extra.png', { type: 'image/png' }),
    );
    fixture.detectChanges();

    const addButton = fixture.nativeElement.querySelector('button:disabled') as HTMLButtonElement | null;
    expect(fixture.componentInstance.selectedUploads.length).toBe(10);
    expect(addButton?.disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Limite de 10 imagens atingido');
  });
});
