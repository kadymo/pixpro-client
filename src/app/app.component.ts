import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronDown,
  lucideCpu,
  lucideFolderKanban,
  lucideImages,
  lucideLogIn,
  lucideLogOut,
  lucideUpload,
  lucideUser,
} from '@ng-icons/lucide';
import { AuthService } from './services/auth/auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, NgIcon],
  viewProviders: [
    provideIcons({
      lucideUpload,
      lucideCpu,
      lucideImages,
      lucideFolderKanban,
      lucideLogIn,
      lucideLogOut,
      lucideUser,
      lucideChevronDown,
    }),
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  constructor(readonly authService: AuthService) {}

  logout() {
    this.authService.logout();
  }
}
