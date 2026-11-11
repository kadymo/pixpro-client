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
