import { HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CreateJobRequest,
  JobAcceptedResponse,
} from '../../api/generated/openapi.types';
import { ProcessingApiClient } from '../../api/generated/processing-api.client';
import { AuthService } from '../auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class JobsService {
  constructor(
    private readonly apiClient: ProcessingApiClient,
    private readonly authService: AuthService,
  ) {}

  private buildAuthHeaders(): HttpHeaders {
    const token = this.authService.currentUser?.token;
    return token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : new HttpHeaders();
  }

  createJob(request: CreateJobRequest): Observable<JobAcceptedResponse> {
    return this.apiClient.createProcessingJob(request, {
      headers: this.buildAuthHeaders(),
    });
  }
}
