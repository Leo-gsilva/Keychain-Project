import { Injectable, computed, effect, inject, signal } from '@angular/core';

import { AccountService } from './account.service';

const CACHE_PREFIXO = 'keychain_tema_';

/**
 * Modo claro/escuro, só para a área interna (funcionário e administrador).
 * Landing e login são sempre claros: o escuro só é aplicado enquanto o layout interno está aberto.
 * O tema é de cada pessoa: fica salvo na conta (backend) e em cache no navegador para abrir sem "piscar".
 */
@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly contas = inject(AccountService);

  readonly escuro = signal(false);
  // Ligado pelo layout interno (app-shell) enquanto ele está na tela
  private readonly areaInterna = signal(false);
  private usuarioId: number | null = null;

  private readonly aplicado = computed(() => this.escuro() && this.areaInterna());

  constructor() {
    effect(() => {
      const raiz = document.documentElement;
      if (this.aplicado()) raiz.dataset['tema'] = 'escuro';
      else delete raiz.dataset['tema'];
    });
  }

  // Chamado pelo layout interno ao abrir: primeiro o cache (instantâneo), depois o valor da conta
  entrarNaAreaInterna(usuario: { id: number; theme?: 'claro' | 'escuro' | null } | null): void {
    this.areaInterna.set(true);
    if (!usuario) return;
    this.usuarioId = usuario.id;
    const salvo = usuario.theme ?? this.lerCache(usuario.id);
    this.escuro.set(salvo === 'escuro');
    if (usuario.theme) this.gravarCache(usuario.id, usuario.theme);
  }

  sairDaAreaInterna(): void {
    this.areaInterna.set(false);
  }

  alternar(): void {
    this.escuro.update((valor) => !valor);
    const tema = this.escuro() ? 'escuro' : 'claro';
    if (this.usuarioId === null) return;
    this.gravarCache(this.usuarioId, tema);
    // Falhou ao salvar na conta: continua valendo neste navegador pelo cache
    this.contas.salvarTema(tema).subscribe({ error: () => undefined });
  }

  private lerCache(id: number): string | null {
    try {
      return localStorage.getItem(CACHE_PREFIXO + id);
    } catch {
      return null;
    }
  }

  private gravarCache(id: number, tema: string): void {
    try {
      localStorage.setItem(CACHE_PREFIXO + id, tema);
    } catch {
      // Sem localStorage (aba privada etc.): fica só o valor salvo na conta
    }
  }
}
