import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { User, LoginDto, RegisterDto, AuthResponse } from '../models/auth.model';
import {baseURL} from '../utils';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly storageKey = 'pixpro_auth_user';
  private readonly apiUrl = baseURL("auth");

  private readonly currentUserSubject = new BehaviorSubject<User | null>(
    this.loadUserFromStorage(),
  );
  readonly currentUser$ = this.currentUserSubject.asObservable();

  constructor(private readonly http: HttpClient) {}

  private loadUserFromStorage(): User | null {
    try {
      const data = localStorage.getItem(this.storageKey);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  get currentUser(): User | null {
    return this.currentUserSubject.value;
  }

  isAuthenticated(): boolean {
    return !!this.currentUser?.token;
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
}
