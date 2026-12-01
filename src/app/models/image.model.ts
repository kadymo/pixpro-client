import type { AiModelType } from '../api/generated/openapi.types';

export type ImageStatus =
  | 'UPLOADED'
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED';

export const IMAGE_STATUS_LABELS: Record<ImageStatus, string> = {
  UPLOADED: 'Enviada',
  QUEUED: 'Na fila',
  PROCESSING: 'Processando',
  COMPLETED: 'Concluída',
  FAILED: 'Falhou',
};

export const TERMINAL_IMAGE_STATUSES: readonly ImageStatus[] = [
  'COMPLETED',
  'FAILED',
];

export interface DetectedObjectItem {
  class: string;
  confidence: number;
  bbox: number[];
}

export interface ImageResultMetadata {
  width?: number;
  height?: number;
  mimeType?: string;
  sizeBytes?: number;
  executionTimeMs?: number;
  detectedObjects?: DetectedObjectItem[];
}

export interface ImageSummary {
  id: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: ImageStatus;
  projectId: string | null;
  tags?: string[];
  url: string;
  thumbnailUrl: string;
  createdAt: string;
  latestJobId?: string | null;
  modelId?: string | null;
  modelType?: AiModelType | null;
  resultUrl?: string | null;
  resultMetadata?: ImageResultMetadata | null;
  errorMessage?: string | null;
}

export interface ImageResult {
  id: string;
  jobId: string;
  modelId: string | null;
  modelType: AiModelType | null;
  thumbnailUrl: string;
  previewUrl?: string;
  mimeType: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  detections: DetectedObjectItem[] | null;
  createdAt: string;
}

export interface ImageDetail extends ImageSummary {
  previewUrl?: string;
  results: ImageResult[];
}

export interface TagCount {
  tag: string;
  imageCount: number;
}

export type BatchUploadResult =
  | { filename: string; success: true; image: ImageSummary }
  | {
      filename: string;
      success: false;
      error: { statusCode: number; message: string };
    };

export type UploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'completed'; data: ImageSummary };

export type ImageResponse = {
  items: ImageSummary[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
};
