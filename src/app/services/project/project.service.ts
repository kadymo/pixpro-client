import {
  HttpClient,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CreateProjectDto,
  Project,
  ProjectImagePolicy,
  UpdateProjectDto,
} from '../../models/project.model';
import { baseURL } from '../../utils';
import { AuthService } from '../auth/auth.service';

@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly apiUrl = baseURL('projects');

  constructor(
    private readonly http: HttpClient,
    private readonly authService: AuthService,
  ) {}

  list(): Observable<Project[]> {
    return this.http.get<Project[]>(this.apiUrl, {
      headers: this.authHeaders(),
    });
  }

  getById(projectId: string): Observable<Project> {
    return this.http.get<Project>(this.projectUrl(projectId), {
      headers: this.authHeaders(),
    });
  }

  create(dto: CreateProjectDto): Observable<Project> {
    return this.http.post<Project>(this.apiUrl, dto, {
      headers: this.authHeaders(),
    });
  }

  update(
    projectId: string,
    dto: UpdateProjectDto,
  ): Observable<Project> {
    return this.http.patch<Project>(
      this.projectUrl(projectId),
      dto,
      { headers: this.authHeaders() },
    );
  }

  delete(
    projectId: string,
    imagePolicy: ProjectImagePolicy,
  ): Observable<void> {
    const params = new HttpParams().set(
      'imagePolicy',
      imagePolicy,
    );

    return this.http.delete<void>(this.projectUrl(projectId), {
      headers: this.authHeaders(),
      params,
    });
  }

  assignImages(
    projectId: string,
    imageIds: string[],
  ): Observable<void> {
    return this.http.post<void>(
      `${this.projectUrl(projectId)}/images`,
      { imageIds },
      { headers: this.authHeaders() },
    );
  }

  unassignImage(
    projectId: string,
    imageId: string,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.projectUrl(projectId)}/images/${encodeURIComponent(imageId)}`,
      { headers: this.authHeaders() },
    );
  }

  private projectUrl(projectId: string): string {
    return `${this.apiUrl}/${encodeURIComponent(projectId)}`;
  }

  private authHeaders(): HttpHeaders {
    const token = this.authService.currentUser?.token;

    return token
      ? new HttpHeaders({
        Authorization: `Bearer ${token}`,
      })
      : new HttpHeaders();
  }
}
