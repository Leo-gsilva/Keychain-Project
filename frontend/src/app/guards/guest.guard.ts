import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { ROLE_HOME } from '../auth/roles';
import { AuthService } from '../services/auth.service';
import { SessionService } from '../services/session.service';

// Uso na rota de login.
// Com "Manter conectado": quem já tem sessão vai direto para a sua área.
// Sem "Manter conectado": abrir o login encerra a sessão da aba e pede as credenciais de novo.
export const guestGuard: CanActivateFn = () => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const session = inject(SessionService);

  if (!auth.isLoggedIn()) {
    return true;
  }

  if (!auth.isRemembered()) {
    auth.logout();
    session.user.set(null);
    return true;
  }

  return session.load().pipe(
    map(account => router.createUrlTree([ROLE_HOME[account.role]])),
    // Token vencido ou inválido: limpa e mostra o login normalmente
    catchError(() => {
      auth.logout();
      return of(true);
    })
  );
};
