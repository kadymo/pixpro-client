import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ShareLinkCreated,
  ShareLinkSummary,
  SharedResultView,
} from '../../models/share-link.model';
import { baseURL } from '../../utils';
import { AuthService } from '../auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class ShareLinkService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private readonly imagesApiUrl = baseURL('images');
  private readonly shareLinksApiUrl = baseURL('share-links');
  private readonly sharedPublicApiUrl = baseURL('shared');

  private buildAuthHeaders(): HttpHeaders {
    const token = this.authService.currentUser?.token;
    return token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : new HttpHeaders();
  }

  createShareLink(
    imageId: string,
    resultId: string,
    expiresInHours = 72,
  ): Observable<ShareLinkCreated> {
    return this.http.post<ShareLinkCreated>(
      `${this.imagesApiUrl}/${encodeURIComponent(imageId)}/results/${encodeURIComponent(resultId)}/share-links`,
      { expiresInHours },
      { headers: this.buildAuthHeaders() },
    );
  }

  listShareLinks(imageId: string): Observable<ShareLinkSummary[]> {
    return this.http.get<ShareLinkSummary[]>(
      `${this.imagesApiUrl}/${encodeURIComponent(imageId)}/share-links`,
      { headers: this.buildAuthHeaders() },
    );
  }

  revokeShareLink(linkId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.shareLinksApiUrl}/${encodeURIComponent(linkId)}`,
      { headers: this.buildAuthHeaders() },
    );
  }

  /** Consulta pública — nunca envia header Authorization. */
  getSharedResult(token: string): Observable<SharedResultView> {
    return this.http.get<SharedResultView>(
      `${this.sharedPublicApiUrl}/${encodeURIComponent(token)}`,
    );
  }
}
