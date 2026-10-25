export interface ImageSummary {
  id: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: 'UPLOADED' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  projectId: string | null;
  url: string;
  thumbnailUrl: string;
  createdAt: string;
}

export type UploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'completed'; data: ImageSummary };
