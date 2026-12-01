import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { User, LoginDto, RegisterDto, AuthResponse } from '../../models/auth.model';
import { baseURL } from '../../utils';

export function isJwtExpired(token: string, nowMs = Date.now()): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      '=',
    );
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return false;
    }
    return nowMs >= payload.exp * 1000;
  } catch {
    return false;
  }
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly router = inject(Router, { optional: true });
  private readonly storageKey = 'pixpro_auth_user';
  private readonly apiUrl = baseURL("auth");

  private readonly currentUserSubject = new BehaviorSubject<User | null>(
    this.loadUserFromStorage(),
  );
  readonly currentUser$ = this.currentUserSubject.asObservable();
  readonly sessionNotice = signal<string | null>(null);

  constructor(private readonly http: HttpClient) { }

  private loadUserFromStorage(): User | null {
    try {
      const data = localStorage.getItem(this.storageKey);
      if (!data) return null;
      const parsed = JSON.parse(data) as User | null;
      if (!parsed?.token || isJwtExpired(parsed.token)) {
        localStorage.removeItem(this.storageKey);
        return null;
      }
      return parsed;
    } catch {
      localStorage.removeItem(this.storageKey);
      return null;
    }
  }

  get currentUser(): User | null {
    const user = this.currentUserSubject.value;
    if (user?.token && isJwtExpired(user.token)) {
      localStorage.removeItem(this.storageKey);
      queueMicrotask(() => {
        if (this.currentUserSubject.value === user) {
          this.currentUserSubject.next(null);
        }
      });
      return null;
    }
    return user;
  }

  isAuthenticated(): boolean {
    const user = this.currentUser;
    return !!user?.token;
  }

  login(credentials: LoginDto): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, credentials).pipe(
      tap((res) => {
        const user: User = {
          id: res.id,
          name: res.name || credentials.email.split('@')[0],
          email: res.email || credentials.email,
          token: res.token,
        };
        localStorage.setItem(this.storageKey, JSON.stringify(user));
        this.currentUserSubject.next(user);
      }),
    );
  }

  register(data: RegisterDto): Observable<any> {
    return this.http.post(`${this.apiUrl}/register`, data);
  }

  logout(): void {
    localStorage.removeItem(this.storageKey);
    this.currentUserSubject.next(null);
  }

  logoutWithMessage(message: string): void {
    this.sessionNotice.set(message);
    this.logout();
    void this.router?.navigate(['/login']);
  }

  consumeSessionNotice(): string | null {
    const notice = this.sessionNotice();
    if (notice !== null) {
      this.sessionNotice.set(null);
    }
    return notice;
  }
}
