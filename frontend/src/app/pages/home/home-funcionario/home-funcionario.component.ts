import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { IconeComponent } from '../../../components/icone/icone.component';
import { AlertaEstoque, ItemService } from '../../../services/item.service';
import { Servico, ServicoService } from '../../../services/servico.service';
import { SessionService } from '../../../services/session.service';
import {
  dataBr,
  dataIso,
  numeroServico,
  ordenarAlertas,
  servicosEmAberto,
  primeiroNome
} from '../../../utils/home';
import { STATUS_SERVICO, TIPOS_SERVICO } from '../../../utils/servico-rotulos';

const LIMITE_ALERTAS = 3;

/**
 * Home do funcionário: atalhos para Estoque e Serviços, serviços para trabalhar,
 * materiais abaixo do mínimo e o próximo atendimento externo.
 * Não chama /metrics (exclusivo do administrador).
 */
@Component({
  selector: 'app-home-funcionario',
  imports: [RouterLink, IconeComponent],
  templateUrl: './home-funcionario.component.html',
  styleUrl: './home-funcionario.component.scss'
})
export class HomeFuncionarioComponent implements OnInit {
  private readonly servicosService = inject(ServicoService);
  private readonly itens = inject(ItemService);
  private readonly session = inject(SessionService);

  readonly nome = computed(() => primeiroNome(this.session.user()?.name));
  readonly hoje = dataBr(dataIso(new Date()));

  // ---------- Serviços para trabalhar (GET /services) ----------
  readonly servicos = signal<Servico[]>([]);
  readonly carregandoServicos = signal(true);
  readonly erroServicos = signal<string | null>(null);

  // Serviços concluídos em que a pessoa logada foi a encarregada, nos últimos 30 dias (pela data de contratação)
  private readonly concluidos = signal<Servico[]>([]);
  readonly meusRealizados = computed(() => {
    const meuId = this.session.user()?.id;
    const inicio = new Date();
    inicio.setDate(inicio.getDate() - 29);
    const desde = dataIso(inicio);
    return this.concluidos()
      .filter((s) => s.responsibleId === meuId && s.hiringDate >= desde)
      .sort((a, b) => b.id - a.id);
  });

// Seleciona o primeiro serviço em aberto com atendimento no endereço do cliente.

  readonly proximoExterno = computed(() => this.servicos().find((s) => s.location === 'ON_SITE') ?? null);

  // ---------- Materiais abaixo do mínimo (GET /items/alerts) ----------
  readonly alertas = signal<AlertaEstoque[]>([]);
  readonly carregandoAlertas = signal(true);
  readonly erroAlertas = signal<string | null>(null);

  readonly alertasVisiveis = computed(() => this.alertas().slice(0, LIMITE_ALERTAS));
  readonly alertasOcultos = computed(() => Math.max(0, this.alertas().length - LIMITE_ALERTAS));

  ngOnInit(): void {
    this.servicosService.listar().subscribe({
      next: (lista) => {
        this.servicos.set(servicosEmAberto(lista));
        this.concluidos.set(lista.filter((s) => s.status === 'COMPLETED'));
        this.carregandoServicos.set(false);
      },
      error: () => {
        this.erroServicos.set('Não foi possível carregar os serviços agora.');
        this.carregandoServicos.set(false);
      }
    });

    this.itens.alertas().subscribe({
      next: (lista) => {
        this.alertas.set(ordenarAlertas(lista));
        this.carregandoAlertas.set(false);
      },
      error: () => {
        this.erroAlertas.set('Não foi possível carregar os avisos de estoque agora.');
        this.carregandoAlertas.set(false);
      }
    });
  }

  // ---------- Regras de exibição ----------
  numero(id: number): string {
    return numeroServico(id);
  }

  nomeTipo(valor: string): string {
    return TIPOS_SERVICO.find((t) => t.valor === valor)?.nome ?? '—';
  }

  nomeStatus(valor: string): string {
    return STATUS_SERVICO.find((s) => s.valor === valor)?.nome ?? '—';
  }

  moeda(valor: number): string {
    return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  // Quantas unidades faltam para chegar ao mínimo
  repor(alerta: AlertaEstoque): number {
    return Math.max(0, alerta.minStock - alerta.stock);
  }
}
