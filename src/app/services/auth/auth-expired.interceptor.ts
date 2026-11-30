import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export const authExpiredInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);

  return next(req).pipe(
    catchError((error: unknown) => {
      const isAuthEndpoint =
        req.url.includes('/auth/login') || req.url.includes('/auth/register');

      if (
        !isAuthEndpoint &&
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        authService.currentUser !== null
      ) {
        authService.logout();
      }

      return throwError(() => error);
    }),
  );
};
