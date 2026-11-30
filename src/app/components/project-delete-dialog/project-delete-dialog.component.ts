import { HttpErrorResponse } from '@angular/common/http';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  ViewChild,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import {
  Project,
  ProjectImagePolicy,
} from '../../models/project.model';
import { ProjectService } from '../../services/project/project.service';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

@Component({
  selector: 'app-project-delete-dialog',
  standalone: true,
  imports: [AnimateOnChangeDirective],
  templateUrl: './project-delete-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDeleteDialogComponent implements AfterViewInit {
  private readonly projects = inject(ProjectService);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) project!: Project;

  @ViewChild('dialog', { static: true })
  private dialog!: ElementRef<HTMLDialogElement>;

  readonly deleted = output<string>();
  readonly cancelled = output<void>();

  readonly policy = signal<ProjectImagePolicy | null>(null);
  readonly deleting = signal(false);
  readonly error = signal<string | null>(null);

  ngAfterViewInit(): void {
    this.dialog.nativeElement.showModal();
  }

  confirm(): void {
    if (this.deleting()) return;

    const policy = this.policy();

    if (!policy) {
      this.error.set('Escolha o destino das imagens.');
      return;
    }

    this.error.set(null);
    this.deleting.set(true);

    this.projects
      .delete(this.project.id, policy)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.deleting.set(false)),
      )
      .subscribe({
        next: () => {
          this.deleted.emit(this.project.id);
        },
        error: (error: unknown) => {
          this.error.set(
            error instanceof HttpErrorResponse && error.status === 404
              ? 'Este projeto não está mais disponível. Cancele e atualize a lista.'
              : error instanceof HttpErrorResponse && error.status === 401
                ? 'Sua sessão expirou. Entre novamente.'
                : 'Não foi possível excluir o projeto. Tente novamente.',
          );
        },
      });
  }

  cancel(): void {
    if (!this.deleting()) {
      this.cancelled.emit();
    }
  }

  onEscape(event: Event): void {
    // O componente pai controla a remoção do diálogo.
    event.preventDefault();
    this.cancel();
  }
}
