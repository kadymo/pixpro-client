import { Routes } from '@angular/router';
import { UploadComponent } from './components/upload/upload.component';
import { AuthComponent } from './components/auth/auth.component';
import { GalleryComponent } from './components/gallery/gallery.component';
import { ModelsComponent } from './components/models/models.component';
import { ProjectsComponent } from './components/projects/projects.component';
import { SharedResultComponent } from './components/shared-result/shared-result.component';

export const routes: Routes = [
  { path: '', redirectTo: 'upload', pathMatch: 'full' },
  { path: 'upload', component: UploadComponent },
  { path: 'models', component: ModelsComponent },
  { path: 'gallery', component: GalleryComponent },
  { path: 'projects', component: ProjectsComponent },
  { path: 'login', component: AuthComponent },
  { path: 's/:token', component: SharedResultComponent },
  { path: '**', redirectTo: 'upload' },
];
