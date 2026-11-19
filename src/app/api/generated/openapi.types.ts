/* AUTO-GENERATED FROM pixpro-server/docs/contracts/openapi.yaml — DO NOT EDIT MANUALLY */

export type AiModelType = 'ENHANCE' | 'OBJECT_DETECTION' | 'ARTISTIC_EFFECT';

export const AI_MODEL_TYPES: readonly AiModelType[] = ['ENHANCE', 'OBJECT_DETECTION', 'ARTISTIC_EFFECT'] as const;

export type ModelParameterType = 'integer' | 'number' | 'boolean' | 'string';

export type JobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface ModelParameter {
  name: string;
  label: string;
  type: ModelParameterType;
  default: number | boolean | string;
  minimum?: number | null;
  maximum?: number | null;
  options?: Array<number | string> | null;
  description?: string | null;
}

export interface AiModel {
  id: string;
  name: string;
  description: string;
  type: AiModelType;
  parameters: ModelParameter[];
}

export interface CreateJobRequest {
  imageId?: string;
  imageIds?: string[];
  modelId?: string;
  modelType?: AiModelType;
  parameters?: Record<string, number | boolean | string>;
}

export interface JobAcceptedResponse {
  jobId: string;
  status: JobStatus;
  queuedAt: string;
}

export interface ErrorResponse {
  code: string;
  message: string;
  details: string[];
  correlationId?: string;
  timestamp?: string;
}
