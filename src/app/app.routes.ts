import { Routes } from '@angular/router';
import { UploadComponent } from './components/upload/upload.component';
import { AuthComponent } from './components/auth/auth.component';

export const routes: Routes = [
  { path: '', redirectTo: 'upload', pathMatch: 'full' },
  { path: 'upload', component: UploadComponent },
  { path: 'login', component: AuthComponent },
  { path: '**', redirectTo: 'upload' },
];
