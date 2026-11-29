import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { environment } from '../../environments/environment';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
}

const TOKEN_KEY = 'keychain_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  // POST /auth/login: devolve o JWT da conta (JwtUtil no backend).
  // "Manter conectado": o token vale 30 dias e fica no localStorage (sobrevive ao fechar o navegador);
  // senão vale 8 horas e fica no sessionStorage (some ao fechar a aba).
  login(credentials: LoginRequest, remember: boolean): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${environment.apiUrl}/auth/login`, { ...credentials, remember }).pipe(
      tap(({ token }) => {
        this.logout();
        (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
      })
    );
  }

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
  }

  // true só quando a pessoa marcou "Manter conectado" (token no localStorage)
  isRemembered(): boolean {
    return localStorage.getItem(TOKEN_KEY) !== null;
  }

  isLoggedIn(): boolean {
    return this.token !== null;
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }
}
