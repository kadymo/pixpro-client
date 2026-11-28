import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideLock,
  lucideLogIn,
  lucideMail,
  lucideUser,
  lucideUserPlus,
} from '@ng-icons/lucide';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [CommonModule, FormsModule, NgIcon],
  viewProviders: [
    provideIcons({
      lucideLogIn,
      lucideUserPlus,
      lucideUser,
      lucideMail,
      lucideLock,
    }),
  ],
  templateUrl: './auth.component.html',
})
export class AuthComponent {
  mode: 'login' | 'register' = 'login';

  name = '';
  email = '';
  password = '';

  isLoading = false;
  errorMessage: string | null = null;
  successMessage: string | null = null;

  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
  ) {
    if (this.authService.isAuthenticated()) {
      this.router.navigate(['/upload']);
    }
  }

  setMode(mode: 'login' | 'register') {
    this.mode = mode;
    this.errorMessage = null;
    this.successMessage = null;
  }

  submit() {
    this.errorMessage = null;
    this.successMessage = null;

    if (!this.email || !this.password) {
      this.errorMessage = 'Preencha o e-mail e a senha.';
      return;
    }

    if (this.mode === 'register' && !this.name) {
      this.errorMessage = 'Preencha seu nome.';
      return;
    }

    this.isLoading = true;

    if (this.mode === 'login') {
      this.authService.login({ email: this.email, password: this.password }).subscribe({
        next: () => {
          this.isLoading = false;
          this.router.navigate(['/upload']);
        },
        error: (err) => {
          this.isLoading = false;
          if (err.status === 401) {
            this.errorMessage = 'E-mail ou senha inválidos.';
          } else {
            this.errorMessage = err.error?.message || 'Falha ao autenticar. Tente novamente.';
          }
        },
      });
    } else {
      this.authService.register({ name: this.name, email: this.email, password: this.password }).subscribe({
        next: () => {
          this.isLoading = false;
          this.successMessage = 'Conta criada com sucesso! Faça seu login.';
          this.mode = 'login';
          this.password = '';
        },
        error: (err) => {
          this.isLoading = false;
          this.errorMessage = err.error?.message || 'Falha ao cadastrar. Verifique os dados informados.';
        },
      });
    }
  }
}
