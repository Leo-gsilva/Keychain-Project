import { Component, effect, inject, input, signal } from '@angular/core';

import { IconeComponent, NomeIcone } from '../icone/icone.component';
import { Alteracao, HistoricoService, TipoHistorico } from '../../services/historico.service';

const ROTULOS: Record<string, { titulo: string; icone: NomeIcone }> = {
  CREATED: { titulo: 'Cadastrado', icone: 'prancheta' },
  UPDATED: { titulo: 'Editado', icone: 'ferramenta' },
  STATUS_CHANGED: { titulo: 'Status alterado', icone: 'relogio' },
  RESTOCKED: { titulo: 'Estoque reposto', icone: 'caixa' },
  CANCELED: { titulo: 'Cancelado', icone: 'cancelado' }
};

/**
 * "Última vez atualizado": lista de alterações de um item, venda, serviço ou agendamento,
 * no mesmo estilo das "Últimas movimentações" da Home.
 *
 * Uso: <app-historico tipo="ITEM" [registroId]="id" />
 */
@Component({
  selector: 'app-historico',
  imports: [IconeComponent],
  template: `
    <!-- Sem alterações (ou se o histórico falhar/já tiver sido apagado após 30 dias), a área não aparece -->
    @if (alteracoes().length > 0) {
    <section class="historico" aria-labelledby="titulo-historico">
      <header class="historico__topo">
        <h2 class="historico__titulo" id="titulo-historico">Histórico de alterações</h2>
        <span class="historico__ultima">Última atualização {{ quando(alteracoes()[0].at) }}</span>
      </header>

      <ol class="historico__lista">
        @for (a of alteracoes(); track a.id) {
          <li class="historico__item">
            <app-icone class="historico__icone" [nome]="rotulo(a).icone" [tamanho]="18" />
            <div class="historico__texto">
              <p class="historico__linha">
                <strong>{{ rotulo(a).titulo }}</strong>
                <span>{{ quando(a.at) }} · {{ a.accountName ?? 'Sistema' }}</span>
              </p>
              @if (a.detail) { <p class="historico__detalhe">{{ a.detail }}</p> }
            </div>
          </li>
        }
      </ol>
      <p class="historico__nota">Alterações ficam guardadas por 30 dias.</p>
    </section>
    }
  `,
  styles: `
    .historico {
      margin-top: 24px;
      border: 1px solid var(--cor-borda-1);
      border-radius: var(--raio-medio, 12px);
      background-color: var(--cor-fundo-4);
    }
    .historico__topo {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px 16px;
      padding: 20px 24px 0;
    }
    .historico__titulo { font-size: 18px; font-weight: 600; }
    .historico__ultima { font-size: 12px; color: var(--cor-texto-2); }
    .historico__nota { margin: -8px 24px 20px; font-size: 11px; color: var(--cor-texto-2); }
    .historico__lista {
      display: flex;
      flex-direction: column;
      gap: 16px;
      margin: 0;
      padding: 20px 24px 24px;
      list-style: none;
    }
    .historico__item { display: flex; gap: 12px; min-width: 0; }
    .historico__icone {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background-color: var(--cor-alerta-suave);
      color: var(--cor-principal-1);
    }
    .historico__texto { min-width: 0; }
    .historico__linha {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 10px;
      font-size: 14px;
    }
    .historico__linha span { font-size: 12px; color: var(--cor-texto-2); }
    .historico__detalhe {
      margin-top: 2px;
      font-size: 13px;
      color: var(--cor-texto-2);
      overflow-wrap: anywhere;
    }
  `
})
export class HistoricoComponent {
  private readonly servico = inject(HistoricoService);

  readonly tipo = input.required<TipoHistorico>();
  readonly registroId = input.required<number>();

  readonly alteracoes = signal<Alteracao[]>([]);

  constructor() {
    effect(() => {
      const id = this.registroId();
      if (!id) return;
      this.servico.listar(this.tipo(), id).subscribe({
        next: (lista) => this.alteracoes.set(lista ?? []),
        error: () => this.alteracoes.set([]) // falhou: só não mostra a área
      });
    });
  }

  rotulo(a: Alteracao): { titulo: string; icone: NomeIcone } {
    return ROTULOS[a.action] ?? { titulo: 'Alterado', icone: 'ferramenta' };
  }

  // "hoje às 14:20", "ontem às 09:10", "12/11/2026 às 16:00"
  quando(iso: string): string {
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) return '';
    const hora = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const hoje = new Date();
    const ontem = new Date();
    ontem.setDate(hoje.getDate() - 1);
    if (data.toDateString() === hoje.toDateString()) return `hoje às ${hora}`;
    if (data.toDateString() === ontem.toDateString()) return `ontem às ${hora}`;
    return `${data.toLocaleDateString('pt-BR')} às ${hora}`;
  }
}
