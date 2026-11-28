/* AUTO-GENERATED FROM pixpro-server/docs/contracts/openapi.yaml — DO NOT EDIT MANUALLY */

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AiModel,
  AiModelType,
  CreateJobRequest,
  JobAcceptedResponse,
} from './openapi.types';

@Injectable({
  providedIn: 'root',
})
export class ProcessingApiClient {
  /**
   * Default relative base URL so requests use the same-origin /api proxy
   * (Nginx in production, proxy.conf.json in dev; can be overridden via setBaseUrl for Prism on :4010).
   */
  private baseUrl = '';

  constructor(private readonly http: HttpClient) {}

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * operationId: listAiModels
   * GET /api/models
   */
  listAiModels(
    options?: {
      type?: AiModelType;
      headers?: HttpHeaders;
    },
  ): Observable<AiModel[]> {
    let params = new HttpParams();
    if (options?.type) {
      params = params.set('type', options.type);
    }
    return this.http.get<AiModel[]>(`${this.baseUrl}/api/models`, {
      params,
      headers: options?.headers,
    });
  }

  /**
   * operationId: getAiModelById
   * GET /api/models/{modelId}
   */
  getAiModelById(
    modelId: string,
    options?: {
      headers?: HttpHeaders;
    },
  ): Observable<AiModel> {
    return this.http.get<AiModel>(
      `${this.baseUrl}/api/models/${encodeURIComponent(modelId)}`,
      {
        headers: options?.headers,
      },
    );
  }

  /**
   * operationId: createProcessingJob
   * POST /api/jobs
   */
  createProcessingJob(
    request: CreateJobRequest,
    options?: {
      headers?: HttpHeaders;
    },
  ): Observable<JobAcceptedResponse> {
    return this.http.post<JobAcceptedResponse>(
      `${this.baseUrl}/api/jobs`,
      request,
      {
        headers: options?.headers,
      },
    );
  }
}
