export type ImageStatus = 'UPLOADED' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export const IMAGE_STATUS_LABELS: Record<ImageStatus, string> = {
  UPLOADED: 'Enviada',
  QUEUED: 'Na fila',
  PROCESSING: 'Processando',
  COMPLETED: 'Concluída',
  FAILED: 'Falhou',
};

export const TERMINAL_IMAGE_STATUSES: readonly ImageStatus[] = ['COMPLETED', 'FAILED'];

export interface ImageSummary {
  id: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: ImageStatus;
  projectId: string | null;
  url: string;
  thumbnailUrl: string;
  createdAt: string;
}

export type UploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'completed'; data: ImageSummary };

export type ImageResponse = {
  items: ImageSummary[];
  meta: {
    "page": number,
    "limit": number,
    "total": number,
    "totalPages": number,
    "hasNext": boolean,
    "hasPrev": boolean
  }
}
