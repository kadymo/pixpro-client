import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { JobsService } from './jobs.service';

describe('JobsService', () => {
  let service: JobsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { currentUser: { token: 'jwt-test-token' } },
        },
      ],
    });
    service = TestBed.inject(JobsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envia POST /api/jobs com Bearer token, imageIds, modelId e parameters', () => {
    let responseBody: unknown;
    service
      .createJob({
        imageIds: ['3c9b7e33-72ba-4eb2-a634-cb2efb6dca50'],
        modelId: 'espcn-enhance',
        parameters: { scale: 2 },
      })
      .subscribe((res) => {
        responseBody = res;
      });

    const req = http.expectOne('http://localhost:3000/api/jobs');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer jwt-test-token',
    );
    expect(req.request.body).toEqual({
      imageIds: ['3c9b7e33-72ba-4eb2-a634-cb2efb6dca50'],
      modelId: 'espcn-enhance',
      parameters: { scale: 2 },
    });

    const mockAccepted = {
      jobId: 'b47c21f3-d864-4e20-9eb8-f9b8832a81aa',
      status: 'QUEUED' as const,
      queuedAt: '2026-11-20T20:00:00.000Z',
      jobs: [
        {
          id: 'b47c21f3-d864-4e20-9eb8-f9b8832a81aa',
          jobId: 'b47c21f3-d864-4e20-9eb8-f9b8832a81aa',
          imageId: '3c9b7e33-72ba-4eb2-a634-cb2efb6dca50',
          modelId: 'espcn-enhance',
          modelType: 'ENHANCE' as const,
          parameters: { scale: 2 },
          status: 'QUEUED' as const,
          sequence: 1,
          queuedAt: '2026-11-20T20:00:00.000Z',
        },
      ],
    };
    req.flush(mockAccepted, { status: 202, statusText: 'Accepted' });
    expect(responseBody).toEqual(mockAccepted);
  });
});
