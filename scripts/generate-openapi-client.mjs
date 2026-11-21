#!/usr/bin/env node
/**
 * Contract-first TypeScript & Angular API client generator from openapi.yaml.
 * Parses ../pixpro-server/docs/contracts/openapi.yaml, validates required processing
 * endpoints/schemas, and emits strongly-typed definitions and Angular client methods.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

function resolveOpenApiPath() {
  if (process.env.OPENAPI_CONTRACT_PATH) {
    return path.resolve(process.env.OPENAPI_CONTRACT_PATH);
  }
  const candidates = [
    path.resolve(clientRoot, '../pixpro-server/docs/contracts/openapi.yaml'),
    path.resolve(clientRoot, 'openapi.yaml'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function extractInlineEnum(yamlText, schemaName) {
  const regex = new RegExp(
    `\\b${schemaName}:\\s*\\n(?:\\s+.*\\n)*?\\s+enum:\\s*\\[([^\\]]+)\\]`,
    'm',
  );
  const match = yamlText.match(regex);
  if (!match) {
    throw new Error(
      `OpenAPI contract validation failed: could not find enum for schema '${schemaName}'`,
    );
  }
  return match[1]
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

function assertContractContains(yamlText, needle, description) {
  if (!yamlText.includes(needle)) {
    throw new Error(
      `OpenAPI contract mismatch: missing ${description} ('${needle}') in openapi.yaml`,
    );
  }
}

function main() {
  const outDir = path.join(clientRoot, 'src/app/api/generated');
  const typesPath = path.join(outDir, 'openapi.types.ts');
  const clientPath = path.join(outDir, 'processing-api.client.ts');

  const openApiPath = resolveOpenApiPath();
  if (!openApiPath) {
    if (fs.existsSync(typesPath) && fs.existsSync(clientPath)) {
      console.log(
        '[generate:api] openapi.yaml not found outside container; keeping existing generated client.',
      );
      return;
    }
    throw new Error(
      'Cannot locate openapi.yaml and no generated client exists.',
    );
  }

  const yamlText = fs.readFileSync(openApiPath, 'utf-8').replace(/\r\n/g, '\n');

  // Verify contract paths and required properties
  assertContractContains(yamlText, '/api/models:', 'GET /api/models endpoint');
  assertContractContains(
    yamlText,
    '/api/models/{modelId}:',
    'GET /api/models/{modelId} endpoint',
  );
  assertContractContains(yamlText, '/api/jobs:', 'POST /api/jobs endpoint');
  assertContractContains(yamlText, 'operationId: listAiModels', 'listAiModels');
  assertContractContains(
    yamlText,
    'operationId: getAiModelById',
    'getAiModelById',
  );
  assertContractContains(
    yamlText,
    'operationId: createProcessingJob',
    'createProcessingJob',
  );
  assertContractContains(yamlText, 'ModelParameter:', 'ModelParameter schema');
  assertContractContains(yamlText, 'AiModel:', 'AiModel schema');
  assertContractContains(
    yamlText,
    'CreatedJobItem:',
    'CreatedJobItem schema',
  );

  const aiModelTypes = extractInlineEnum(yamlText, 'AiModelType');
  const paramTypes = extractInlineEnum(yamlText, 'ModelParameterType');
  const jobStatuses = extractInlineEnum(yamlText, 'JobStatus');

  fs.mkdirSync(outDir, { recursive: true });

  const aiModelTypeUnion = aiModelTypes.map((t) => `'${t}'`).join(' | ');
  const paramTypeUnion = paramTypes.map((t) => `'${t}'`).join(' | ');
  const jobStatusUnion = jobStatuses.map((t) => `'${t}'`).join(' | ');

  const typesContent = `/* AUTO-GENERATED FROM pixpro-server/docs/contracts/openapi.yaml — DO NOT EDIT MANUALLY */

export type AiModelType = ${aiModelTypeUnion};

export const AI_MODEL_TYPES: readonly AiModelType[] = [${aiModelTypes.map((t) => `'${t}'`).join(', ')}] as const;

export type ModelParameterType = ${paramTypeUnion};

export type JobStatus = ${jobStatusUnion};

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
  imageIds: string[];
  imageId?: string;
  modelId: string;
  modelType?: AiModelType;
  parameters?: Record<string, number | boolean | string>;
}

export interface CreatedJobItem {
  id: string;
  jobId: string;
  imageId: string;
  modelId: string;
  modelType: AiModelType;
  parameters: Record<string, number | boolean | string>;
  status: JobStatus;
  sequence: number;
  queuedAt: string;
}

export interface JobAcceptedResponse {
  jobId: string;
  status: JobStatus;
  queuedAt: string;
  jobs: CreatedJobItem[];
}

export interface FieldErrorDetail {
  field: string;
  message: string;
}

export interface ErrorResponse {
  code: string;
  message: string;
  details: Array<string | FieldErrorDetail>;
  correlationId?: string;
  timestamp?: string;
}
`;

  const clientContent = `/* AUTO-GENERATED FROM pixpro-server/docs/contracts/openapi.yaml — DO NOT EDIT MANUALLY */

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AiModel,
  AiModelType,
  CreateJobRequest,
  JobAcceptedResponse,
} from './openapi.types';

@Injectable({
  providedIn: 'root',
})
export class ProcessingApiClient {
  /**
   * Default Gateway base URL (can be overridden for Prism mock server on :4010).
   */
  private baseUrl = 'http://localhost:3000';

  constructor(private readonly http: HttpClient) {}

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\\/+$/, '');
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * operationId: listAiModels
   * GET /api/models
   */
  listAiModels(
    options?: {
      type?: AiModelType;
      headers?: HttpHeaders;
    },
  ): Observable<AiModel[]> {
    let params = new HttpParams();
    if (options?.type) {
      params = params.set('type', options.type);
    }
    return this.http.get<AiModel[]>(\`\${this.baseUrl}/api/models\`, {
      params,
      headers: options?.headers,
    });
  }

  /**
   * operationId: getAiModelById
   * GET /api/models/{modelId}
   */
  getAiModelById(
    modelId: string,
    options?: {
      headers?: HttpHeaders;
    },
  ): Observable<AiModel> {
    return this.http.get<AiModel>(
      \`\${this.baseUrl}/api/models/\${encodeURIComponent(modelId)}\`,
      {
        headers: options?.headers,
      },
    );
  }

  /**
   * operationId: createProcessingJob
   * POST /api/jobs
   */
  createProcessingJob(
    request: CreateJobRequest,
    options?: {
      headers?: HttpHeaders;
    },
  ): Observable<JobAcceptedResponse> {
    return this.http.post<JobAcceptedResponse>(
      \`\${this.baseUrl}/api/jobs\`,
      request,
      {
        headers: options?.headers,
      },
    );
  }
}
`;

  fs.writeFileSync(typesPath, typesContent, 'utf-8');
  fs.writeFileSync(clientPath, clientContent, 'utf-8');
  console.log(
    `[generate:api] Generated OpenAPI types and Angular client from ${openApiPath}`,
  );
}

main();
