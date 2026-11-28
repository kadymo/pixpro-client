import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AiModel, JobAcceptedResponse } from '../../api/generated/openapi.types';
import { ImageSummary } from '../../models/image.model';
import { JobsService } from '../../services/processing/jobs.service';
import { ModelsService } from '../../services/models.service';
import { ProcessPanelComponent } from './process-panel.component';

const MOCK_MODELS: AiModel[] = [
  {
    id: 'espcn-enhance',
    name: 'Super-Resolução IA (ESPCN)',
    type: 'ENHANCE',
    description: 'Aumenta a resolução em 2x, 3x ou 4x.',
    parameters: [
      {
        name: 'scale',
        label: 'Fator de Escala',
        type: 'integer',
        default: 2,
        minimum: 2,
        maximum: 4,
        options: [2, 3, 4],
      },
    ],
  },
  {
    id: 'yolo11n-detect',
    name: 'Detecção de Objetos (YOLO11 Nano)',
    type: 'OBJECT_DETECTION',
    description: 'Detecta 80 categorias de objetos.',
    parameters: [
      {
        name: 'confidenceThreshold',
        label: 'Limiar de Confiança',
        type: 'number',
        default: 0.4,
        minimum: 0.1,
        maximum: 0.95,
      },
      {
        name: 'maxDetections',
        label: 'Máximo de Detecções',
        type: 'integer',
        default: 20,
        minimum: 1,
        maximum: 100,
      },
    ],
  },
];

const MOCK_IMAGE: ImageSummary = {
  id: '3c9b7e33-72ba-4eb2-a634-cb2efb6dca50',
  originalFilename: 'foto.png',
  mimeType: 'image/png',
  sizeBytes: 2048,
  status: 'UPLOADED',
  projectId: null,
  url: '',
  thumbnailUrl: '',
  createdAt: '2026-11-20T12:00:00Z',
};

describe('ProcessPanelComponent', () => {
  let fixture: ComponentFixture<ProcessPanelComponent>;
  let modelsService: jasmine.SpyObj<ModelsService>;
  let jobsService: jasmine.SpyObj<JobsService>;

  beforeEach(() => {
    modelsService = jasmine.createSpyObj<ModelsService>('ModelsService', [
      'listModels',
    ]);
    jobsService = jasmine.createSpyObj<JobsService>('JobsService', [
      'createJob',
    ]);
    modelsService.listModels.and.returnValue(of(MOCK_MODELS));

    TestBed.configureTestingModule({
      imports: [ProcessPanelComponent],
      providers: [
        { provide: ModelsService, useValue: modelsService },
        { provide: JobsService, useValue: jobsService },
      ],
    });

    fixture = TestBed.createComponent(ProcessPanelComponent);
    fixture.componentRef.setInput('images', [MOCK_IMAGE]);
    fixture.detectChanges();
  });

  it('gera controles dinâmicos com padrões preenchidos e envia POST /jobs ao submeter', () => {
    const component = fixture.componentInstance;
    expect(component.selectedModel()?.id).toBe('espcn-enhance');
    expect(component.parametersForm.value).toEqual({ scale: 2 });

    component.selectModel('yolo11n-detect');
    fixture.detectChanges();
    expect(component.parametersForm.value).toEqual({
      confidenceThreshold: 0.4,
      maxDetections: 20,
    });

    const accepted: JobAcceptedResponse = {
      jobId: 'b47c21f3-d864-4e20-9eb8-f9b8832a81aa',
      status: 'QUEUED',
      queuedAt: '2026-11-20T12:01:00Z',
      jobs: [
        {
          id: 'b47c21f3-d864-4e20-9eb8-f9b8832a81aa',
          jobId: 'b47c21f3-d864-4e20-9eb8-f9b8832a81aa',
          imageId: MOCK_IMAGE.id,
          modelId: 'yolo11n-detect',
          modelType: 'OBJECT_DETECTION',
          parameters: { confidenceThreshold: 0.4, maxDetections: 20 },
          status: 'QUEUED',
          sequence: 1,
          queuedAt: '2026-11-20T12:01:00Z',
        },
      ],
    };
    jobsService.createJob.and.returnValue(of(accepted));

    const emitted: JobAcceptedResponse[] = [];
    component.jobCreated.subscribe((res) => emitted.push(res));

    component.submit();
    expect(jobsService.createJob).toHaveBeenCalledWith({
      imageIds: [MOCK_IMAGE.id],
      modelId: 'yolo11n-detect',
      parameters: { confidenceThreshold: 0.4, maxDetections: 20 },
    });
    expect(emitted).toEqual([accepted]);
  });

  it('exibe erro por campo quando o servidor retorna 400 INVALID_MODEL_PARAMETERS', () => {
    const component = fixture.componentInstance;
    component.selectModel('yolo11n-detect');
    fixture.detectChanges();

    jobsService.createJob.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              code: 'INVALID_MODEL_PARAMETERS',
              message: 'Parâmetros inválidos.',
              details: [
                {
                  field: 'parameters.confidenceThreshold',
                  message: 'O limiar máximo permitido é 0.95.',
                },
              ],
            },
          }),
      ),
    );

    component.submit();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const fieldErr = root.querySelector(
      '[data-field-error="parameters.confidenceThreshold"]',
    );
    expect(fieldErr?.textContent).toContain('O limiar máximo permitido é 0.95.');
  });

  it('exibe explicação e botão "Tentar de novo" no erro 409 IMAGE_NOT_READY', () => {
    const component = fixture.componentInstance;
    jobsService.createJob.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              code: 'IMAGE_NOT_READY',
              message: 'A imagem ainda está sendo preparada.',
            },
          }),
      ),
    );

    component.submit();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const retryBtn = root.querySelector('[data-testid="retry-409-btn"]');
    expect(retryBtn).not.toBeNull();
    expect(root.textContent).toContain('A imagem ainda está sendo preparada.');
  });
});
