import { Routes } from '@angular/router';
import { UploadComponent } from './components/upload/upload.component';
import { AuthComponent } from './components/auth/auth.component';
import { GalleryComponent } from './components/gallery/gallery.component';
import { ModelsComponent } from './components/models/models.component';

export const routes: Routes = [
  { path: '', redirectTo: 'upload', pathMatch: 'full' },
  { path: 'upload', component: UploadComponent },
  { path: 'models', component: ModelsComponent },
  { path: 'login', component: AuthComponent },
  { path: 'gallery', component: GalleryComponent },
  { path: '**', redirectTo: 'upload' },
];
