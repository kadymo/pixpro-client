import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  concatMap,
  finalize,
  from,
  map,
  of,
  timeout,
  toArray,
} from 'rxjs';
import { ImageSummary } from '../../models/image.model';
import { Project } from '../../models/project.model';
import { ProjectService } from '../../services/project/project.service';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

export interface ProjectImagesChanged {
  imageIds: string[];
  message: string;
}

@Component({
  selector: 'app-project-image-actions',
  standalone: true,
  imports: [AnimateOnChangeDirective],
  templateUrl: './project-image-actions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectImageActionsComponent implements OnInit {
  private readonly projectsService = inject(ProjectService);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) images: ImageSummary[] = [];

  readonly changed = output<ProjectImagesChanged>();

  readonly projects = signal<Project[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly destination = signal('');
  readonly loadError = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.loadProjects();
  }

  loadProjects(): void {
    if (this.loading()) return;

    this.loading.set(true);
    this.loadError.set(null);

    this.projectsService
      .list()
      .pipe(
        timeout({ first: 8000 }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (projects) => {
          this.projects.set(projects);

          if (
            !projects.some(
              (project) => project.id === this.destination(),
            )
          ) {
            this.destination.set('');
          }
        },
        error: () => {
          this.loadError.set(
            'Não foi possível carregar os projetos.',
          );
        },
      });
  }

  setDestination(event: Event): void {
    this.destination.set(
      (event.target as HTMLSelectElement).value,
    );
  }

  move(): void {
    if (this.busy()) return;

    this.error.set(null);

    const imageIds = [...new Set(this.images.map((image) => image.id))];
    const projectId = this.destination();

    if (!imageIds.length || imageIds.length > 100) {
      this.error.set('Selecione de 1 a 100 imagens.');
      return;
    }

    if (!projectId) {
      this.error.set('Escolha um projeto de destino.');
      return;
    }

    this.busy.set(true);

    this.projectsService
      .assignImages(projectId, imageIds)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: () => {
          this.changed.emit({
            imageIds,
            message:
              'Movimentação confirmada. A galeria está sendo sincronizada.',
          });
        },
        error: () => {
          this.error.set(
            'Não foi possível confirmar a movimentação. A seleção foi mantida; atualize a galeria antes de tentar novamente.',
          );
        },
      });
  }

  unassign(): void {
    if (this.busy()) return;

    this.error.set(null);

    const images = [
      ...new Map(
        this.images.map((image) => [image.id, image]),
      ).values(),
    ];

    if (!images.length || images.length > 100) {
      this.error.set('Selecione de 1 a 100 imagens.');
      return;
    }

    const linked = images.filter(
      (image): image is ImageSummary & { projectId: string } =>
        !!image.projectId,
    );

    if (!linked.length) {
      this.error.set(
        'As imagens selecionadas já estão sem projeto.',
      );
      return;
    }

    this.busy.set(true);

    // O endpoint de remoção é individual.
    // Cada resultado é registrado para tratar falhas parciais.
    from(linked)
      .pipe(
        concatMap((image) =>
          this.projectsService
            .unassignImage(image.projectId, image.id)
            .pipe(
              map(() => ({
                imageId: image.id,
                success: true,
              })),
              catchError(() =>
                of({
                  imageId: image.id,
                  success: false,
                }),
              ),
            ),
        ),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      )
      .subscribe((results) => {
        const successful = results
          .filter((result) => result.success)
          .map((result) => result.imageId);

        const failed = results.filter(
          (result) => !result.success,
        ).length;

        if (failed) {
          this.error.set(
            `Não foi possível confirmar a remoção de ${failed} imagem(ns). Elas continuam selecionadas.`,
          );
        }

        if (successful.length) {
          this.changed.emit({
            imageIds: successful,
            message:
              `${successful.length} remoção(ões) de vínculo confirmada(s). ` +
              'A galeria está sendo sincronizada.',
          });
        }
      });
  }
}
