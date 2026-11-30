import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import {
  AiModel,
  AiModelType,
  FieldErrorDetail,
  JobAcceptedResponse,
  ModelParameter,
} from '../../api/generated/openapi.types';
import { ImageSummary } from '../../models/image.model';
import { JobsService } from '../../services/processing/jobs.service';
import { ModelsService } from '../../services/models.service';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCpu,
  lucidePlay,
  lucideRefreshCw,
  lucideX,
} from '@ng-icons/lucide';
import { CustomSelectComponent, type SelectOption } from '../custom-select/custom-select.component';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

function integerValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val = control.value;
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      return { integer: true };
    }
    return null;
  };
}

function optionsValidator(allowed: ReadonlyArray<number | string>): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val = control.value;
    if (val === null || val === undefined || val === '') return null;
    if (!allowed.includes(val as number | string)) {
      return { options: { allowed } };
    }
    return null;
  };
}

const MODEL_TYPE_LABELS: Record<AiModelType, string> = {
  ENHANCE: 'Melhoria e Super-Resolução',
  OBJECT_DETECTION: 'Detecção de Objetos',
  ARTISTIC_EFFECT: 'Efeitos Artísticos',
};

@Component({
  selector: 'app-process-panel',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, NgIcon, CustomSelectComponent, AnimateOnChangeDirective],
  viewProviders: [
    provideIcons({
      lucideCpu,
      lucideX,
      lucideRefreshCw,
      lucidePlay,
    }),
  ],
  templateUrl: './process-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessPanelComponent implements OnInit {
  private readonly modelsService = inject(ModelsService);
  private readonly jobsService = inject(JobsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly images = input.required<ImageSummary[]>();
  readonly closed = output<void>();
  readonly jobCreated = output<JobAcceptedResponse>();

  readonly models = signal<AiModel[]>([]);
  readonly loadingModels = signal(true);
  readonly modelsError = signal<string | null>(null);
  readonly selectedModel = signal<AiModel | null>(null);

  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly isNotReadyConflict = signal(false);
  readonly serverFieldErrors = signal<Record<string, string>>({});
  readonly blockedFilenames = signal<string[]>([]);
  readonly validationShakeNonce = signal(0);

  readonly typeLabels = MODEL_TYPE_LABELS;
  parametersForm = new FormGroup<Record<string, FormControl<unknown>>>({});

  readonly targetTitle = computed(() => {
    const list = this.images();
    if (list.length === 1) {
      return list[0].originalFilename;
    }
    return `${list.length} imagens selecionadas`;
  });

  readonly modelOptions = computed<ReadonlyArray<SelectOption<string>>>(() =>
    this.models().map((model) => ({
      value: model.id,
      label: `${model.name} (${this.typeLabels[model.type]})`,
    })),
  );

  readonly paramSelectOptions = computed(() => {
    const map = new Map<string, ReadonlyArray<SelectOption<unknown>>>();
    const active = this.selectedModel();
    if (!active) return map;
    for (const param of active.parameters) {
      if (Array.isArray(param.options) && param.options.length > 0) {
        map.set(
          param.name,
          param.options.map((opt) => ({ value: opt, label: String(opt) })),
        );
      }
    }
    return map;
  });

  ngOnInit(): void {
    this.loadModels();
  }

  loadModels(): void {
    this.loadingModels.set(true);
    this.modelsError.set(null);

    this.modelsService
      .listModels()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (models: AiModel[]) => {
          this.models.set(models);
          this.loadingModels.set(false);
          if (models.length > 0) {
            this.selectModel(models[0].id);
          }
        },
        error: () => {
          this.loadingModels.set(false);
          this.modelsError.set(
            'Não foi possível carregar os modelos de IA disponíveis.',
          );
        },
      });
  }

  selectModel(modelId: string): void {
    const found = this.models().find((m) => m.id === modelId) ?? null;
    this.selectedModel.set(found);
    this.submitError.set(null);
    this.isNotReadyConflict.set(false);
    this.serverFieldErrors.set({});
    this.buildForm(found);
    this.blockedFilenames.set([]);
  }

  private buildForm(model: AiModel | null): void {
    const group: Record<string, FormControl<unknown>> = {};
    if (model) {
      for (const param of model.parameters) {
        const validators: ValidatorFn[] = [Validators.required];
        if (param.type === 'integer' || param.type === 'number') {
          if (param.minimum !== undefined && param.minimum !== null) {
            validators.push(Validators.min(param.minimum));
          }
          if (param.maximum !== undefined && param.maximum !== null) {
            validators.push(Validators.max(param.maximum));
          }
          if (param.type === 'integer') {
            validators.push(integerValidator());
          }
        }
        if (Array.isArray(param.options) && param.options.length > 0) {
          validators.push(optionsValidator(param.options));
        }

        group[param.name] = new FormControl<unknown>(param.default, {
          nonNullable: true,
          validators,
        });
      }
    }
    this.parametersForm = new FormGroup(group);
  }

  hasOptions(param: ModelParameter): boolean {
    return Array.isArray(param.options) && param.options.length > 0;
  }

  getFieldError(param: ModelParameter): string | null {
    const serverMsg = this.serverFieldErrors()[param.name];
    if (serverMsg) {
      return serverMsg;
    }

    const control = this.parametersForm.get(param.name);
    if (!control || !control.invalid || (!control.dirty && !control.touched)) {
      return null;
    }

    if (control.errors?.['server']) {
      return String(control.errors['server']);
    }
    if (control.errors?.['required']) {
      return `O parâmetro '${param.label}' é obrigatório.`;
    }
    if (control.errors?.['min']) {
      return `O valor mínimo permitido é ${param.minimum}.`;
    }
    if (control.errors?.['max']) {
      return `O valor máximo permitido é ${param.maximum}.`;
    }
    if (control.errors?.['integer']) {
      return `O parâmetro '${param.label}' deve ser um número inteiro.`;
    }
    if (control.errors?.['options']) {
      return `Escolha uma das opções: ${(param.options ?? []).join(', ')}.`;
    }
    return `Valor inválido para '${param.label}'.`;
  }

  submit(): void {
    this.blockedFilenames.set([]);
    const model = this.selectedModel();
    if (!model || this.submitting()) return;

    this.submitError.set(null);
    this.isNotReadyConflict.set(false);
    this.serverFieldErrors.set({});

    if (this.parametersForm.invalid) {
      this.parametersForm.markAllAsTouched();
      this.validationShakeNonce.update((n) => n + 1);
      return;
    }

    const parameters: Record<string, number | boolean | string> = {};
    for (const param of model.parameters) {
      const rawVal = this.parametersForm.get(param.name)?.value;
      if (param.type === 'integer' || param.type === 'number') {
        parameters[param.name] = Number(rawVal);
      } else if (param.type === 'boolean') {
        parameters[param.name] = Boolean(rawVal);
      } else {
        parameters[param.name] = String(rawVal ?? param.default);
      }
    }

    const imageIds = this.images().map((img) => img.id);
    this.submitting.set(true);

    this.jobsService
      .createJob({
        imageIds,
        modelId: model.id,
        parameters,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.submitting.set(false);
          this.jobCreated.emit(response);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.handleSubmitError(err);
        },
      });
  }

  private handleSubmitError(err: unknown): void {
    if (err instanceof HttpErrorResponse) {
      this.blockedFilenames.set(this.filenamesFromDetails(err.error?.details));
      if (err.status === 409) {
        this.isNotReadyConflict.set(true);
        this.submitError.set(
          err.error?.message ||
            'A imagem ainda está sendo preparada para processamento.',
        );
        return;
      }

      if (err.status === 400 && Array.isArray(err.error?.details)) {
        const fieldMap: Record<string, string> = {};
        for (const item of err.error.details as Array<
          string | FieldErrorDetail
        >) {
          if (
            item &&
            typeof item === 'object' &&
            typeof item.field === 'string'
          ) {
            const paramName = item.field.replace(/^parameters\./, '');
            fieldMap[paramName] = item.message;
            const ctrl = this.parametersForm.get(paramName);
            if (ctrl) {
              ctrl.setErrors({ server: item.message });
              ctrl.markAsTouched();
            }
          }
        }
        if (Object.keys(fieldMap).length > 0) {
          this.serverFieldErrors.set(fieldMap);
        }
      }

      this.submitError.set(
        err.error?.message ||
          'Não foi possível iniciar o processamento. Verifique os parâmetros informados.',
      );
      return;
    }

    this.submitError.set(
      'Erro de comunicação ao iniciar o processamento da imagem.',
    );
  }
  /** imageIds[i] nos detalhes do erro -> nome do arquivo na posição i do lote enviado. */
  private filenamesFromDetails(details: unknown): string[] {
    if (!Array.isArray(details)) return [];
    const images = this.images();
    const names: string[] = [];
    for (const item of details) {
      if (item && typeof item === 'object') {
        const field = (item as FieldErrorDetail).field;
        const match = typeof field === 'string' ? /^imageIds\[(\d+)\]$/.exec(field) : null;
        const image = match ? images[Number(match[1])] : undefined;
        if (image) names.push(image.originalFilename);
      }
    }
    return names;
  }

  cancel(): void {
    this.closed.emit();
  }
}
