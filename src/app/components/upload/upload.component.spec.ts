import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { User } from '../../models/auth.model';
import { ImageStatus, ImageSummary } from '../../models/image.model';
import { AuthService } from '../../services/auth.service';
import { ImageService } from '../../services/image.service';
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
    const service = jasmine.createSpyObj<ImageService>('ImageService', ['upload', 'watchStatus', 'imageSource']);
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
});
