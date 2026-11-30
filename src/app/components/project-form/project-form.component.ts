import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  inject,
  output,
  signal,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { Project } from '../../models/project.model';
import { ProjectService } from '../../services/project/project.service';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

const trimmedNameValidator: ValidatorFn = (control) => {
  const name = String(control.value ?? '').trim();

  if (!name) return { required: true };
  if (name.length > 80) return { maxlength: true };

  return null;
};

@Component({
  selector: 'app-project-form',
  standalone: true,
  imports: [ReactiveFormsModule, AnimateOnChangeDirective],
  templateUrl: './project-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectFormComponent implements OnChanges {
  private readonly projects = inject(ProjectService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() project: Project | null = null;

  readonly saved = output<Project>();
  readonly cancelled = output<void>();

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly shakeNonce = signal(0);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [trimmedNameValidator],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
  });

  ngOnChanges(): void {
    this.form.reset({
      name: this.project?.name ?? '',
      description: this.project?.description ?? '',
    });

    this.error.set(null);
  }

  submit(): void {
    if (this.saving()) return;

    this.form.markAllAsTouched();

    if (this.form.invalid) {
      this.shakeNonce.update((n) => n + 1);
      return;
    }

    const value = this.form.getRawValue();

    const dto = {
      name: value.name.trim(),
      description: value.description || null,
    };

    this.error.set(null);
    this.saving.set(true);

    const request = this.project
      ? this.projects.update(this.project.id, dto)
      : this.projects.create(dto);

    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (project) => {
          this.saved.emit(project);
        },
        error: (error: unknown) => {
          const message =
            error instanceof HttpErrorResponse &&
            error.status === 404
              ? 'Este projeto não está mais disponível. Atualize a lista.'
              : error instanceof HttpErrorResponse &&
              error.status === 401
                ? 'Sua sessão expirou. Entre novamente.'
                : 'Não foi possível salvar o projeto. Tente novamente.';

          this.error.set(message);
        },
      });
  }

  cancel(): void {
    if (!this.saving()) {
      this.cancelled.emit();
    }
  }
}
