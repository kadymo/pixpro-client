import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { ImageSummary } from '../../models/image.model';
import { ProjectService } from '../../services/project/project.service';
import { ProjectImageActionsComponent } from './project-image-actions.component';

describe('ProjectImageActionsComponent', () => {
  const projectId = '976f3e0e-1d9e-40c0-8eb8-04e263224ac5';

  function image(id: string, linkedProject: string | null): ImageSummary {
    return {
      id,
      originalFilename: `${id}.png`,
      mimeType: 'image/png',
      sizeBytes: 100,
      status: 'COMPLETED',
      projectId: linkedProject,
      url: '',
      thumbnailUrl: '',
      createdAt: '2026-11-28T12:00:00.000Z',
    };
  }

  let service: jasmine.SpyObj<ProjectService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['list', 'assignImages', 'unassignImage'],
    );

    service.list.and.returnValue(of([]));
    service.assignImages.and.returnValue(of(undefined));
    service.unassignImage.and.returnValue(of(undefined));

    TestBed.configureTestingModule({
      imports: [ProjectImageActionsComponent],
      providers: [
        { provide: ProjectService, useValue: service },
      ],
    });
  });

  function setup(images: ImageSummary[]) {
    const fixture = TestBed.createComponent(
      ProjectImageActionsComponent,
    );

    fixture.componentRef.setInput('images', images);
    fixture.detectChanges();

    return fixture;
  }

  it('exige um projeto de destino', () => {
    const fixture = setup([image('image-1', null)]);

    fixture.componentInstance.move();

    expect(service.assignImages).not.toHaveBeenCalled();
    expect(fixture.componentInstance.error()).toBe(
      'Escolha um projeto de destino.',
    );
  });

  it('move a seleção em uma única requisição', () => {
    const fixture = setup([
      image('image-1', null),
      image('image-2', 'previous-project'),
    ]);

    const component = fixture.componentInstance;
    const changed = jasmine.createSpy('changed');

    component.changed.subscribe(changed);
    component.destination.set(projectId);

    component.move();

    expect(service.assignImages).toHaveBeenCalledOnceWith(
      projectId,
      ['image-1', 'image-2'],
    );

    expect(changed).toHaveBeenCalledWith(
      jasmine.objectContaining({
        imageIds: ['image-1', 'image-2'],
      }),
    );
  });

  it('rejeita mais de 100 imagens sem dividir a operação', () => {
    const images = Array.from(
      { length: 101 },
      (_, index) => image(`image-${index}`, null),
    );

    const fixture = setup(images);
    const component = fixture.componentInstance;

    component.destination.set(projectId);
    component.move();

    expect(service.assignImages).not.toHaveBeenCalled();
    expect(component.error()).toBe(
      'Selecione de 1 a 100 imagens.',
    );
  });

  it('impede movimentação duplicada enquanto aguarda a API', () => {
    const pending = new Subject<void>();
    service.assignImages.and.returnValue(pending);

    const fixture = setup([image('image-1', null)]);
    const component = fixture.componentInstance;

    component.destination.set(projectId);
    component.move();
    component.move();

    expect(service.assignImages).toHaveBeenCalledTimes(1);
    expect(component.busy()).toBeTrue();

    pending.next();
    pending.complete();

    expect(component.busy()).toBeFalse();
  });

  it('não informa sucesso quando a movimentação falha', () => {
    service.assignImages.and.returnValue(
      throwError(() => new Error('Unavailable')),
    );

    const fixture = setup([image('image-1', null)]);
    const component = fixture.componentInstance;
    const changed = jasmine.createSpy('changed');

    component.changed.subscribe(changed);
    component.destination.set(projectId);
    component.move();

    expect(changed).not.toHaveBeenCalled();
    expect(component.error()).not.toBeNull();
    expect(component.busy()).toBeFalse();
  });

  it('retira imagens de seus respectivos projetos e ignora as sem vínculo', () => {
    const fixture = setup([
      image('image-1', 'project-a'),
      image('image-2', 'project-b'),
      image('image-3', null),
    ]);

    const component = fixture.componentInstance;
    const changed = jasmine.createSpy('changed');

    component.changed.subscribe(changed);
    component.unassign();

    expect(service.unassignImage.calls.allArgs()).toEqual([
      ['project-a', 'image-1'],
      ['project-b', 'image-2'],
    ]);

    expect(changed).toHaveBeenCalledWith(
      jasmine.objectContaining({
        imageIds: ['image-1', 'image-2'],
      }),
    );
  });

  it('informa falha parcial sem perder os resultados confirmados', () => {
    service.unassignImage.and.returnValues(
      of(undefined),
      throwError(() => new Error('Unavailable')),
    );

    const fixture = setup([
      image('image-1', 'project-a'),
      image('image-2', 'project-b'),
    ]);

    const component = fixture.componentInstance;
    const changed = jasmine.createSpy('changed');

    component.changed.subscribe(changed);
    component.unassign();

    expect(changed).toHaveBeenCalledWith(
      jasmine.objectContaining({
        imageIds: ['image-1'],
      }),
    );

    expect(component.error()).toContain(
      'Não foi possível confirmar a remoção de 1',
    );
  });
});
