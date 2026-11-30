import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { Project } from '../../models/project.model';
import { ProjectService } from '../../services/project/project.service';
import { ProjectDeleteDialogComponent } from './project-delete-dialog.component';

describe('ProjectDeleteDialogComponent', () => {
  const project: Project = {
    id: '976f3e0e-1d9e-40c0-8eb8-04e263224ac5',
    name: 'Fotos da praia',
    description: null,
    imageCount: 7,
    createdAt: '2026-11-28T12:00:00.000Z',
    updatedAt: '2026-11-28T12:00:00.000Z',
  };

  let service: jasmine.SpyObj<ProjectService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['delete'],
    );

    service.delete.and.returnValue(of(undefined));

    TestBed.configureTestingModule({
      imports: [ProjectDeleteDialogComponent],
      providers: [
        { provide: ProjectService, useValue: service },
      ],
    });
  });

  function setup() {
    const fixture = TestBed.createComponent(
      ProjectDeleteDialogComponent,
    );

    fixture.componentRef.setInput('project', project);
    fixture.detectChanges();

    return fixture;
  }

  it('mostra o projeto, a contagem e a opção indisponível', () => {
    const fixture = setup();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('Fotos da praia');
    expect(root.textContent?.replace(/\s+/g, ' ')).toContain(
      '7 imagens',
    );

    const unavailable = root.querySelector(
      'input[value="DELETE_IMAGES"]',
    ) as HTMLInputElement;

    expect(unavailable.disabled).toBeTrue();
    expect(fixture.componentInstance.policy()).toBeNull();
  });

  it('exige uma política antes de chamar a API', () => {
    const fixture = setup();

    fixture.componentInstance.confirm();

    expect(service.delete).not.toHaveBeenCalled();
    expect(fixture.componentInstance.error()).toBe(
      'Escolha o destino das imagens.',
    );
  });

  it('exclui com UNASSIGN_IMAGES e emite o identificador', () => {
    const fixture = setup();
    const component = fixture.componentInstance;
    const deleted = jasmine.createSpy('deleted');

    component.deleted.subscribe(deleted);
    component.policy.set('UNASSIGN_IMAGES');

    component.confirm();

    expect(service.delete).toHaveBeenCalledWith(
      project.id,
      'UNASSIGN_IMAGES',
    );

    expect(deleted).toHaveBeenCalledWith(project.id);
  });

  it('cancela sem excluir o projeto', () => {
    const fixture = setup();
    const cancelled = jasmine.createSpy('cancelled');

    fixture.componentInstance.cancelled.subscribe(cancelled);
    fixture.componentInstance.cancel();

    expect(cancelled).toHaveBeenCalled();
    expect(service.delete).not.toHaveBeenCalled();
  });

  it('impede envio duplicado e cancelamento durante a exclusão', () => {
    const pending = new Subject<void>();
    service.delete.and.returnValue(pending);

    const fixture = setup();
    const component = fixture.componentInstance;
    const cancelled = jasmine.createSpy('cancelled');

    component.cancelled.subscribe(cancelled);
    component.policy.set('UNASSIGN_IMAGES');

    component.confirm();
    component.confirm();

    const escape = new Event('cancel', { cancelable: true });
    component.onEscape(escape);

    expect(service.delete).toHaveBeenCalledTimes(1);
    expect(component.deleting()).toBeTrue();
    expect(cancelled).not.toHaveBeenCalled();
    expect(escape.defaultPrevented).toBeTrue();

    pending.next();
    pending.complete();

    expect(component.deleting()).toBeFalse();
  });

  it('mantém a confirmação aberta após falha e permite nova tentativa', () => {
    service.delete.and.returnValues(
      throwError(() => new HttpErrorResponse({ status: 503 })),
      of(undefined),
    );

    const fixture = setup();
    const component = fixture.componentInstance;
    const deleted = jasmine.createSpy('deleted');

    component.deleted.subscribe(deleted);
    component.policy.set('UNASSIGN_IMAGES');

    component.confirm();

    expect(component.error()).not.toBeNull();
    expect(component.deleting()).toBeFalse();
    expect(deleted).not.toHaveBeenCalled();

    component.confirm();

    expect(service.delete).toHaveBeenCalledTimes(2);
    expect(deleted).toHaveBeenCalledWith(project.id);
    expect(component.error()).toBeNull();
  });
});
