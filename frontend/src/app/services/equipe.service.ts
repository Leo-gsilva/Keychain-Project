import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';

import { environment } from '../../environments/environment';
import { Role } from './account.service';

export interface MembroEquipe {
  id: number;
  name: string;
  role: Role;
}

// Texto mostrado quando ninguém foi escolhido como encarregado (responsibleId nulo)
export const FUNCIONARIO_DISPONIVEL = 'Funcionário disponível';

/** Equipe (GET /accounts/staff) para escolher o encarregado. Busca uma vez e guarda em memória. */
@Injectable({ providedIn: 'root' })
export class EquipeService {
  private readonly http = inject(HttpClient);
  readonly membros = signal<MembroEquipe[]>([]);
  private carregada = false;

  carregar(): void {
    if (this.carregada) return;
    this.carregada = true;
    this.http.get<MembroEquipe[]>(`${environment.apiUrl}/accounts/staff`).subscribe({
      next: (lista) => this.membros.set(lista),
      error: () => (this.carregada = false) // tenta de novo na próxima tela
    });
  }
}
