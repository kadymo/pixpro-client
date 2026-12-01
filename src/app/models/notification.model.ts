export type RealtimeNotificationType =
  | 'job.status_changed'
  | 'image.status_updated';

export interface RealtimeNotificationPayload {
  imageId: string;
  userId: string;
  currentStatus: string;
  previousStatus?: string | null;
  jobId?: string | null;
  modelId?: string | null;
  modelType?: string | null;
  resultImagePublicId?: string | null;
  errorMessage?: string | null;
  updatedAt?: string;
}

export interface JobStatusChangedEvent {
  type: 'job.status_changed';
  id: string;
  occurredAt: string;
  correlationId?: string;
  payload: RealtimeNotificationPayload;
}

export interface ImageStatusUpdatedEvent {
  type: 'image.status_updated';
  id: string;
  occurredAt: string;
  correlationId?: string;
  payload: RealtimeNotificationPayload;
}

export interface JobProgressedPayload {
  jobId: string;
  imageId: string;
  userId: string;
  progress: number;
  occurredAt: string;
}

export interface JobProgressedEvent {
  type: 'job.progressed';
  id: string;
  occurredAt: string;
  correlationId?: string;
  payload: JobProgressedPayload;
}

export type RealtimeNotificationEvent =
  | JobStatusChangedEvent
  | ImageStatusUpdatedEvent;

export interface ConnectionReadyFrame {
  type: 'connection.ready';
  userId: string;
}

export interface PongFrame {
  type: 'pong';
}

export interface WsErrorFrame {
  type: 'error';
  code: string;
  reason: string;
}

export type ServerWsFrame =
  | ConnectionReadyFrame
  | RealtimeNotificationEvent
  | JobProgressedEvent
  | PongFrame
  | WsErrorFrame;

export type ClientWsFrame =
  | { type: 'auth'; accessToken: string }
  | { type: 'ping' };

export type WsConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'authenticated'
  | 'reconnecting';

export type ToastVariant = 'info' | 'processing' | 'success' | 'error';

export interface NotificationToast {
  id: string;
  title: string;
  message: string;
  variant: ToastVariant;
  status: string;
  imageId?: string;
  createdAt: number;
  durationMs: number;
}
