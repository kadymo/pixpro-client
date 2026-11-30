import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { Project } from '../../models/project.model';
import { ProjectService } from '../../services/project/project.service';
import { ProjectFormComponent } from './project-form.component';

describe('ProjectFormComponent', () => {
  const project: Project = {
    id: '976f3e0e-1d9e-40c0-8eb8-04e263224ac5',
    name: 'Fotos da praia',
    description: 'Viagem',
    imageCount: 2,
    createdAt: '2026-11-28T12:00:00.000Z',
    updatedAt: '2026-11-28T12:00:00.000Z',
  };

  let service: jasmine.SpyObj<ProjectService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<ProjectService>(
      'ProjectService',
      ['create', 'update'],
    );

    service.create.and.returnValue(of(project));
    service.update.and.returnValue(of(project));

    TestBed.configureTestingModule({
      imports: [ProjectFormComponent],
      providers: [
        { provide: ProjectService, useValue: service },
      ],
    });
  });

  it('rejeita nome vazio, só espaços ou maior que 80 caracteres', () => {
    const fixture = TestBed.createComponent(ProjectFormComponent);
    const component = fixture.componentInstance;

    for (const name of ['', '   ', 'a'.repeat(81)]) {
      component.form.controls.name.setValue(name);
      component.submit();

      expect(component.form.controls.name.invalid).toBeTrue();
    }

    expect(service.create).not.toHaveBeenCalled();
  });

  it('rejeita descrição maior que 500 caracteres', () => {
    const fixture = TestBed.createComponent(ProjectFormComponent);
    const component = fixture.componentInstance;

    component.form.setValue({
      name: 'Fotos',
      description: 'a'.repeat(501),
    });

    component.submit();

    expect(component.form.controls.description.invalid).toBeTrue();
    expect(service.create).not.toHaveBeenCalled();
  });

  it('aceita os limites de nome e descrição', () => {
    const fixture = TestBed.createComponent(ProjectFormComponent);
    const component = fixture.componentInstance;

    component.form.setValue({
      name: 'a'.repeat(80),
      description: 'b'.repeat(500),
    });

    component.submit();

    expect(service.create).toHaveBeenCalledWith({
      name: 'a'.repeat(80),
      description: 'b'.repeat(500),
    });
  });

  it('cria com nome aparado e emite o projeto salvo', () => {
    const fixture = TestBed.createComponent(ProjectFormComponent);
    const component = fixture.componentInstance;
    const saved = jasmine.createSpy('saved');

    component.saved.subscribe(saved);

    component.form.setValue({
      name: '  Fotos da praia  ',
      description: '',
    });

    component.submit();

    expect(service.create).toHaveBeenCalledWith({
      name: 'Fotos da praia',
      description: null,
    });

    expect(service.update).not.toHaveBeenCalled();
    expect(saved).toHaveBeenCalledWith(project);
  });

  it('preenche a edição e permite limpar a descrição', () => {
    const fixture = TestBed.createComponent(ProjectFormComponent);

    fixture.componentRef.setInput('project', project);
    fixture.detectChanges();

    const component = fixture.componentInstance;

    expect(component.form.getRawValue()).toEqual({
      name: project.name,
      description: 'Viagem',
    });

    component.form.setValue({
      name: 'Fotos selecionadas',
      description: '',
    });

    component.submit();

    expect(service.update).toHaveBeenCalledWith(project.id, {
      name: 'Fotos selecionadas',
      description: null,
    });

    expect(service.create).not.toHaveBeenCalled();
  });

  it('impede envio duplicado enquanto aguarda a resposta', () => {
    const pending = new Subject<Project>();
    service.create.and.returnValue(pending);

    const fixture = TestBed.createComponent(ProjectFormComponent);
    const component = fixture.componentInstance;

    component.form.controls.name.setValue('Fotos');

    component.submit();
    component.submit();

    expect(service.create).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBeTrue();

    pending.next(project);
    pending.complete();

    expect(component.saving()).toBeFalse();
  });

  it('preserva os campos e permite tentar novamente após erro', () => {
    service.create.and.returnValues(
      throwError(() => new HttpErrorResponse({ status: 503 })),
      of(project),
    );

    const fixture = TestBed.createComponent(ProjectFormComponent);
    const component = fixture.componentInstance;
    const saved = jasmine.createSpy('saved');

    component.saved.subscribe(saved);
    component.form.controls.name.setValue('Fotos');

    component.submit();
    fixture.detectChanges();

    expect(component.form.controls.name.value).toBe('Fotos');
    expect(component.saving()).toBeFalse();
    expect(saved).not.toHaveBeenCalled();
    expect(
      fixture.nativeElement.querySelector('[role="alert"]'),
    ).not.toBeNull();

    component.submit();

    expect(service.create).toHaveBeenCalledTimes(2);
    expect(saved).toHaveBeenCalledWith(project);
    expect(component.error()).toBeNull();
  });

  it('cancela sem enviar requisição', () => {
    const fixture = TestBed.createComponent(ProjectFormComponent);
    const cancelled = jasmine.createSpy('cancelled');

    fixture.componentInstance.cancelled.subscribe(cancelled);
    fixture.componentInstance.cancel();

    expect(cancelled).toHaveBeenCalled();
    expect(service.create).not.toHaveBeenCalled();
    expect(service.update).not.toHaveBeenCalled();
  });
});
