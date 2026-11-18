import { Injectable } from '@angular/core';
import {HttpClient, HttpEvent, HttpEventType, HttpParams} from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {ImageResponse, ImageSummary, UploadEvent} from '../models/image.model';

import { HttpHeaders } from '@angular/common/http';
import { AuthService } from './auth.service';
import {baseURL} from '../utils';

@Injectable({
  providedIn: 'root',
})
export class ImageService {
  private readonly apiUrl = baseURL("images");

  constructor(
    private readonly http: HttpClient,
    private readonly authService: AuthService,
  ) { }

  upload(file: File, projectId?: string): Observable<UploadEvent> {
    const formData = new FormData();
    formData.append('file', file);
    if (projectId) {
      formData.append('projectId', projectId);
    }

    let headers = new HttpHeaders();
    const user = this.authService.currentUser;
    if (user?.token) {
      headers = headers.set('Authorization', `Bearer ${user.token}`);
      headers = headers.set('X-User-Id', user.id);
    }

    return this.http
      .post<ImageSummary>(this.apiUrl, formData, {
        headers,
        reportProgress: true,
        observe: 'events',
      })
      .pipe(
        map((event: HttpEvent<ImageSummary>): UploadEvent => {
          switch (event.type) {
            case HttpEventType.UploadProgress: {
              const total = event.total ?? file.size;
              const percent = total > 0 ? Math.round((event.loaded / total) * 100) : 0;
              return { type: 'progress', percent };
            }
            case HttpEventType.Response: {
              return { type: 'completed', data: event.body as ImageSummary };
            }
            default: {
              return { type: 'progress', percent: 0 };
            }
          }
        }),
      );
  }

  getAllImages(
    page = 1,
    limit = 20,
    status?: ImageSummary['status'],
  ): Observable<ImageResponse> {
    const token = this.authService.currentUser?.token;

    const headers = token
      ? new HttpHeaders().set('Authorization', `Bearer ${token}`)
      : new HttpHeaders();

    let params = new HttpParams().set('page', page).set('limit', limit);

    if (status) {
      params = params.set('status', status);
    }

    return this.http.get<ImageResponse>(this.apiUrl, { headers, params });
  }
}
