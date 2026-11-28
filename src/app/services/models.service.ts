import { Injectable } from '@angular/core';
import { HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AiModel,
  AiModelType,
  ModelParameter,
} from '../api/generated/openapi.types';
import { ProcessingApiClient } from '../api/generated/processing-api.client';
import { AuthService } from './auth/auth.service';

export type { AiModel, AiModelType, ModelParameter };

@Injectable({
  providedIn: 'root',
})
export class ModelsService {
  constructor(
    private readonly apiClient: ProcessingApiClient,
    private readonly authService: AuthService,
  ) {}

  private buildAuthHeaders(): HttpHeaders {
    let headers = new HttpHeaders();
    const user = this.authService.currentUser;
    if (user?.token) {
      headers = headers.set('Authorization', `Bearer ${user.token}`);
      if (user.id) {
        headers = headers.set('X-User-Id', user.id);
      }
    }
    return headers;
  }

  listModels(type?: AiModelType): Observable<AiModel[]> {
    return this.apiClient.listAiModels({
      type,
      headers: this.buildAuthHeaders(),
    });
  }

  getModelById(modelId: string): Observable<AiModel> {
    return this.apiClient.getAiModelById(modelId, {
      headers: this.buildAuthHeaders(),
    });
  }
}
