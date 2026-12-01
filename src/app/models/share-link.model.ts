export type ShareLinkStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

export interface ShareLinkCreated {
  id: string;
  imageId: string;
  resultId: string;
  url: string;
  expiresAt: string;
  createdAt: string;
}

export interface ShareLinkSummary {
  id: string;
  imageId: string;
  resultId: string;
  modelId: string | null;
  modelType: string | null;
  status: ShareLinkStatus;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface SharedResultView {
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  modelId: string | null;
  modelType: string | null;
  url: string;
  downloadUrl: string;
  expiresAt: string;
}

export interface ShareExpirationOption {
  hours: number;
  label: string;
}

export const SHARE_EXPIRATION_OPTIONS: ReadonlyArray<ShareExpirationOption> = [
  { hours: 24, label: '24 horas' },
  { hours: 72, label: '72 horas' },
  { hours: 168, label: '7 dias' },
  { hours: 720, label: '30 dias' },
];
