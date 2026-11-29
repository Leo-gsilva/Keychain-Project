import { Injectable, computed, effect, signal } from '@angular/core';

const TEMA_KEY = 'keychain_tema';

// Modo claro/escuro. O tema vale para o sistema todo via data-tema="escuro" no <html>
// (as cores escuras ficam em styles/_variables.scss). A preferência fica no localStorage.
@Injectable({ providedIn: 'root' })
export class TemaService {
  readonly escuro = signal(this.preferenciaInicial());

  // A landing page é sempre clara: ela liga isto enquanto está aberta
  readonly forcarClaro = signal(false);

  private readonly aplicado = computed(() => this.escuro() && !this.forcarClaro());

  constructor() {
    // Aplica já na criação (o effect só roda no próximo ciclo e daria um "piscar" claro)
    this.aplicar(this.aplicado());
    effect(() => this.aplicar(this.aplicado()));
  }

  private aplicar(escuro: boolean): void {
    const raiz = document.documentElement;
    if (escuro) raiz.dataset['tema'] = 'escuro';
    else delete raiz.dataset['tema'];
  }

  alternar(): void {
    this.escuro.update(valor => !valor);
    try {
      localStorage.setItem(TEMA_KEY, this.escuro() ? 'escuro' : 'claro');
    } catch {
      // Sem localStorage (aba privada etc.): o tema vale só até recarregar
    }
  }

  // Sem preferência salva, segue o sistema operacional
  private preferenciaInicial(): boolean {
    try {
      const salvo = localStorage.getItem(TEMA_KEY);
      if (salvo) return salvo === 'escuro';
    } catch {
      // ignora e cai no padrão do sistema
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  }
}
