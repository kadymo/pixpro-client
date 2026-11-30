import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ModelsComponent } from './models.component';
import { AiModel, ModelsService } from '../../services/models.service';
import { AuthService } from '../../services/auth/auth.service';

describe('ModelsComponent (US-2.1 / T-2.1.5)', () => {
  let component: ModelsComponent;
  let fixture: ComponentFixture<ModelsComponent>;
  let modelsServiceSpy: jasmine.SpyObj<ModelsService>;

  const sampleModels: AiModel[] = [
    {
      id: 'espcn-enhance',
      name: 'Super-Resolução IA (ESPCN)',
      type: 'ENHANCE',
      description: 'Aumenta a resolução e nitidez da imagem.',
      parameters: [
        {
          name: 'scale',
          label: 'Fator de Escala',
          type: 'integer',
          default: 2,
          minimum: 2,
          maximum: 4,
          options: [2, 3, 4],
          description: 'Multiplicador de escala.',
        },
      ],
    },
    {
      id: 'yolo11n-detect',
      name: 'Detecção de Objetos (YOLO11 Nano)',
      type: 'OBJECT_DETECTION',
      description: 'Detecta até 80 categorias de objetos.',
      parameters: [
        {
          name: 'confidenceThreshold',
          label: 'Limiar de Confiança',
          type: 'number',
          default: 0.4,
          minimum: 0.1,
          maximum: 0.95,
        },
      ],
    },
  ];

  beforeEach(async () => {
    modelsServiceSpy = jasmine.createSpyObj<ModelsService>('ModelsService', [
      'listModels',
      'getModelById',
    ]);
    modelsServiceSpy.listModels.and.returnValue(of(sampleModels));

    const authServiceStub = {
      isAuthenticated: () => true,
      currentUser: {
        id: 'user-1',
        name: 'Maria',
        email: 'maria@pixpro.com',
        token: 'jwt-token',
      },
    };

    await TestBed.configureTestingModule({
      imports: [ModelsComponent],
      providers: [
        provideRouter([]),
        { provide: ModelsService, useValue: modelsServiceSpy },
        { provide: AuthService, useValue: authServiceStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ModelsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('groups loaded AI models by type and summarizes parameters', () => {
    expect(component.isLoading).toBeFalse();
    expect(component.groupedModels.length).toBe(2);
    expect(component.groupedModels[0].type).toBe('ENHANCE');
    expect(component.groupedModels[0].models[0].id).toBe('espcn-enhance');
    expect(component.groupedModels[1].type).toBe('OBJECT_DETECTION');
    expect(component.groupedModels[1].models[0].id).toBe('yolo11n-detect');
  });

  it('filters models by type when selecting a category tab', () => {
    modelsServiceSpy.listModels.and.returnValue(of([sampleModels[0]]));
    component.selectFilter('ENHANCE');
    expect(modelsServiceSpy.listModels).toHaveBeenCalledWith('ENHANCE');
    expect(component.groupedModels.length).toBe(1);
    expect(component.groupedModels[0].type).toBe('ENHANCE');
  });

  it('displays error message when API request fails', () => {
    modelsServiceSpy.listModels.and.returnValue(
      throwError(() => ({ status: 500 })),
    );
    component.loadModels();
    expect(component.isLoading).toBeFalse();
    expect(component.errorMessage).toContain('Não foi possível carregar');
  });
});
