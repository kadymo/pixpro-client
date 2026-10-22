import { Injectable } from '@angular/core';
import { HttpClient, HttpEvent, HttpEventType } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ImageSummary, UploadEvent } from '../models/image.model';

@Injectable({
  providedIn: 'root',
})
export class ImageService {
  private readonly apiUrl = `http://localhost:3000/api/images`;

  constructor(private readonly http: HttpClient) { }

  upload(file: File, projectId?: string): Observable<UploadEvent> {
    const formData = new FormData();
    formData.append('file', file);
    if (projectId) {
      formData.append('projectId', projectId);
    }

    return this.http
      .post<ImageSummary>(this.apiUrl, formData, {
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
}
