import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCpu,
  lucideLayers,
  lucideLock,
  lucideLogIn,
  lucideRefreshCw,
  lucideScanSearch,
  lucideTriangleAlert,
  lucideWandSparkles,
} from '@ng-icons/lucide';
import {
  AiModel,
  AiModelType,
  ModelParameter,
  ModelsService,
} from '../../services/models.service';
import { AuthService } from '../../services/auth/auth.service';
import { AnimateOnChangeDirective } from '../../directives/animate-change.directive';

export interface ModelTypeGroup {
  type: AiModelType;
  title: string;
  subtitle: string;
  badgeLabel: string;
  models: AiModel[];
}

const TYPE_METADATA: Record<
  AiModelType,
  { title: string; subtitle: string; badgeLabel: string }
> = {
  ENHANCE: {
    title: 'Melhoria e Super-Resolução',
    subtitle: 'Aumento de resolução e nitidez de imagens com redes neurais',
    badgeLabel: 'Melhoria',
  },
  OBJECT_DETECTION: {
    title: 'Detecção de Objetos',
    subtitle: 'Identificação e localização automática de objetos com caixas delimitadoras',
    badgeLabel: 'Detecção',
  },
  ARTISTIC_EFFECT: {
    title: 'Efeitos Artísticos',
    subtitle: 'Transformações estilísticas e filtros neurais',
    badgeLabel: 'Efeito Artístico',
  },
};

const DISPLAY_ORDER: readonly AiModelType[] = [
  'ENHANCE',
  'OBJECT_DETECTION',
];

@Component({
  selector: 'app-models',
  standalone: true,
  imports: [CommonModule, RouterLink, NgIcon, AnimateOnChangeDirective],
  viewProviders: [
    provideIcons({
      lucideLayers,
      lucideWandSparkles,
      lucideScanSearch,
      lucideTriangleAlert,
      lucideLock,
      lucideRefreshCw,
      lucideLogIn,
      lucideCpu,
    }),
  ],
  templateUrl: './models.component.html',
})
export class ModelsComponent implements OnInit {
  models: AiModel[] = [];
  groupedModels: ModelTypeGroup[] = [];
  selectedFilter: AiModelType | 'ALL' = 'ALL';
  isLoading = false;
  errorMessage: string | null = null;
  requiresAuth = false;

  readonly filterOptions: ReadonlyArray<{
    value: AiModelType | 'ALL';
    label: string;
    icon: string;
  }> = [
      { value: 'ALL', label: 'Todos', icon: 'lucideLayers' },
      { value: 'ENHANCE', label: 'Melhoria', icon: 'lucideWandSparkles' },
      { value: 'OBJECT_DETECTION', label: 'Detecção de Objetos', icon: 'lucideScanSearch' },
    ];

  constructor(
    private readonly modelsService: ModelsService,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
  ) { }

  ngOnInit(): void {
    this.loadModels();
  }

  selectFilter(filter: AiModelType | 'ALL'): void {
    if (this.selectedFilter === filter && !this.errorMessage) {
      return;
    }
    this.selectedFilter = filter;
    this.loadModels();
  }

  loadModels(): void {
    this.isLoading = true;
    this.errorMessage = null;
    this.requiresAuth = false;

    const typeParam =
      this.selectedFilter === 'ALL' ? undefined : this.selectedFilter;

    this.modelsService.listModels(typeParam).subscribe({
      next: (items) => {
        this.models = Array.isArray(items) ? items : [];
        this.groupedModels = this.buildGroups(this.models);
        this.isLoading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isLoading = false;
        this.models = [];
        this.groupedModels = [];

        if (err?.status === 401 || !this.authService.isAuthenticated()) {
          this.requiresAuth = true;
          this.errorMessage =
            'Você precisa entrar na sua conta para consultar o catálogo de modelos de IA.';
        } else if (err?.error?.message) {
          this.errorMessage = err.error.message;
        } else {
          this.errorMessage =
            'Não foi possível carregar os modelos de IA no momento. Verifique sua conexão e tente novamente.';
        }
        this.cdr.markForCheck();
      },
    });
  }

  private buildGroups(items: AiModel[]): ModelTypeGroup[] {
    const groups: ModelTypeGroup[] = [];
    for (const type of DISPLAY_ORDER) {
      const matching = items.filter((m) => m.type === type);
      if (matching.length > 0) {
        const meta = TYPE_METADATA[type];
        groups.push({
          type,
          title: meta.title,
          subtitle: meta.subtitle,
          badgeLabel: meta.badgeLabel,
          models: matching,
        });
      }
    }
    return groups;
  }

  getTypeBadgeLabel(type: AiModelType): string {
    return TYPE_METADATA[type]?.badgeLabel || type;
  }

  formatParameterType(param: ModelParameter): string {
    switch (param.type) {
      case 'integer':
        return 'Inteiro';
      case 'number':
        return 'Decimal';
      case 'boolean':
        return 'Booleano';
      case 'string':
        return 'Texto';
      default:
        return param.type;
    }
  }

  formatParameterConstraints(param: ModelParameter): string {
    if (param.options && param.options.length > 0) {
      return `Opções: ${param.options.join(', ')}`;
    }
    if (
      param.minimum !== undefined &&
      param.minimum !== null &&
      param.maximum !== undefined &&
      param.maximum !== null
    ) {
      return `Faixa: ${param.minimum} a ${param.maximum}`;
    }
    if (param.minimum !== undefined && param.minimum !== null) {
      return `Mínimo: ${param.minimum}`;
    }
    if (param.maximum !== undefined && param.maximum !== null) {
      return `Máximo: ${param.maximum}`;
    }
    return 'Livre';
  }

  goToLogin(): void {
    this.router.navigate(['/login']);
  }
}
