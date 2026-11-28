export interface Project {
  id: string;
  name: string;
  description: string | null;
  imageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectDto {
  name: string;
  description?: string | null;
}

export interface UpdateProjectDto {
  name?: string;
  description?: string | null;
}

export type ProjectImagePolicy = 'UNASSIGN_IMAGES';
