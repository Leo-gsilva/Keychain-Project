import {HttpErrorResponse} from '@angular/common/http';
import {Component, OnDestroy, OnInit, computed, inject, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {Subscription} from 'rxjs';
import {IconeComponent, NomeIcone} from '../../../components/icone/icone.component';
import {AlertaEstoque, ItemService} from '../../../services/item.service';
import {Atividade, MetricasResumo, MetricasService, Ranking} from '../../../services/metricas.service';
import {Servico, ServicoService} from '../../../services/servico.service';
import {SessionService} from '../../../services/session.service';
import {numeroParaTexto} from '../../../utils/dinheiro';
import {
  dataBr,
  dataIso,
  diaMes,
  horaOuData,
  moedaCurta,
  numeroServico,
  ordenarAlertas,
  servicosEmAberto,
  pluralizar,
  primeiroNome
} from '../../../utils/home';
import {STATUS_SERVICO, TIPOS_SERVICO} from '../../../utils/servico-rotulos';

const LIMITE_ALERTAS = 4;
const LIMITE_MOVIMENTOS = 3;
const DIAS_RANKING = 90;
const LIMITE_RANKING = 5;

type OrdemRanking = 'quantidade' | 'faturamento';

// Período dos indicadores: últimos N dias (contando hoje) ou um intervalo escolhido (de / até)
type Periodo = 1 | 7 | 30 | 90 | 'personalizado';

interface LinhaRanking {
  id: string;
  nome: string;
  sub: string;
  valor: string; // número principal, conforme a ordem escolhida
  extra: string; // o outro número, menor
  largura: number; // % da barra em relação ao primeiro colocado
}

interface Indicador {
  id: string;
  rotulo: string;
  valor: string;
  texto: string;
  icone: NomeIcone;
  destaque?: boolean;
}

interface Movimento {
  id: string;
  hora: string;
  titulo: string;
  detalhe: string;
  icone: NomeIcone;
}

/**
 * Home do administrador: indicadores do dia, serviços em aberto, ritmo da oficina,
 * estoque abaixo do mínimo e últimas movimentações.
 * * Cada bloco carrega independentemente: se um falhar, os demais continuam a ser exibidos.
 */
@Component({
  selector: 'app-home-administrador',
  imports: [RouterLink, IconeComponent],
  templateUrl: './home-administrador.component.html',
  styleUrl: './home-administrador.component.scss'
})
export class HomeAdministradorComponent implements OnInit, OnDestroy {
  private readonly metricas = inject(MetricasService);
  private readonly servicosService = inject(ServicoService);
  private readonly itens = inject(ItemService);
  private readonly session = inject(SessionService);

  readonly nome = computed(() => primeiroNome(this.session.user()?.name));

  // ---------- Período dos indicadores ----------
  readonly hojeIso = dataIso(new Date());
  readonly diaHoje = diaMes(this.hojeIso);
  readonly opcoesPeriodo: { valor: Periodo; rotulo: string }[] = [
    {valor: 1, rotulo: 'Hoje'},
    {valor: 7, rotulo: '7 dias'},
    {valor: 30, rotulo: '30 dias'},
    {valor: 90, rotulo: '90 dias'},
    {valor: 'personalizado', rotulo: 'Personalizado'}
  ];
  // Abre nos últimos 30 dias: só "hoje" costuma vir vazio no começo do dia
  readonly periodo = signal<Periodo>(30);
  // Intervalo do "Personalizado" (começa nos últimos 30 dias para os campos não abrirem vazios)
  readonly dataInicio = signal(this.diasAtras(29));
  readonly dataFim = signal(this.hojeIso);

  // Datas enviadas para GET /metrics
  private readonly intervalo = computed(() => {
    const p = this.periodo();
    if (p === 'personalizado') return {inicio: this.dataInicio(), fim: this.dataFim()};
    return {inicio: this.diasAtras(p - 1), fim: this.hojeIso};
  });

  // "de hoje", "dos últimos 7 dias", "de 01/11/2026 a 15/11/2026"... usado nos textos dos cards
  readonly rotuloPeriodo = computed(() => {
    const p = this.periodo();
    if (p === 'personalizado') {
      const {inicio, fim} = this.intervalo();
      return inicio === fim ? `de ${dataBr(inicio)}` : `de ${dataBr(inicio)} a ${dataBr(fim)}`;
    }
    return p === 1 ? 'de hoje' : `dos últimos ${p} dias`;
  });

  // ---------- Indicadores e ritmo (GET /metrics) ----------
  readonly resumo = signal<MetricasResumo | null>(null);
  readonly erroResumo = signal<string | null>(null);

  readonly indicadores = computed<Indicador[]>(() => {
    const r = this.resumo();

    if (!r) {
      const texto = this.erroResumo() ? 'Indisponível' : 'Carregando…';
      return [
        {id: 'realizados', rotulo: 'Serviços realizados', valor: '—', texto, icone: 'concluido'},
        {id: 'vendas', rotulo: 'Vendas realizadas', valor: '—', texto, icone: 'carrinho'},
        {id: 'pendentes', rotulo: 'Serviços pendentes', valor: '—', texto, icone: 'relogio'},
        {id: 'faturamento', rotulo: 'Faturamento total', valor: '—', texto, icone: 'carteira'},
        {id: 'lucro', rotulo: 'Lucro estimado', valor: '—', texto, icone: 'carteira', destaque: true},
        {id: 'despesas', rotulo: 'Despesas com peças e materiais', valor: '—', texto, icone: 'caixa'}
      ];
    }

    const s = r.services;
    const t = r.totals;
    const vendas = r.sales.completed;
    const fechados = s.completed + vendas;
    const ticketMedio = fechados > 0 ? t.revenue / fechados : 0;
    const origem =
      vendas > 0
        ? `${s.completed} ${pluralizar(s.completed, 'serviço', 'serviços')} e ${vendas} ${pluralizar(vendas, 'venda', 'vendas')}`
        : `${s.completed} ${pluralizar(s.completed, 'serviço', 'serviços')}`;

    return [
      {
        id: 'realizados',
        rotulo: 'Serviços realizados',
        valor: String(s.completed),
        texto:
          s.completed > 0
            ? `${moedaCurta(s.revenue)} faturados · ticket médio ${moedaCurta(s.revenue / s.completed)}`
            : `Nenhum serviço concluído ${this.rotuloPeriodo()}`,
        icone: 'concluido'
      },
      {
        id: 'vendas',
        rotulo: 'Vendas realizadas',
        valor: String(r.sales.completed),
        texto:
          r.sales.completed > 0
            ? `${moedaCurta(r.sales.revenue)} vendidos · ticket médio ${moedaCurta(r.sales.revenue / r.sales.completed)}`
            : `Nenhuma venda concluída ${this.rotuloPeriodo()}`,
        icone: 'carrinho'
      },
      {
        id: 'pendentes',
        rotulo: 'Serviços pendentes',
        valor: this.carregandoServicos() ? '—' : String(this.servicos().length),
        texto: `${this.emExecucao()} em execução · ${this.aguardando()} aguardando`,
        icone: 'relogio'
      },
      {
        id: 'faturamento',
        rotulo: 'Faturamento total',
        valor: moedaCurta(t.revenue),
        texto: `${origem} · ticket médio ${moedaCurta(ticketMedio)}`,
        icone: 'carteira'
      },
      {
        id: 'lucro',
        rotulo: 'Lucro estimado',
        valor: moedaCurta(t.estimatedProfit),
        texto: `${moedaCurta(t.revenue)} - ${moedaCurta(t.partsCost)} (peças e materiais)`,
        icone: 'carteira',
        destaque: true
      },
      {
        id: 'despesas',
        rotulo: 'Despesas com peças e materiais',
        valor: moedaCurta(t.partsCost),
        texto: 'Base para cálculo do lucro estimado',
        icone: 'caixa'
      }
    ];
  });

  // O ritmo considera todos os serviços do período, inclusive os cancelados (o `total` do back não conta cancelados)
  private readonly totalRitmo = computed(() => {
    const s = this.resumo()?.services;
    return s ? s.total + s.canceled : 0;
  });

  readonly percentualConcluidas = computed(() => {
    const s = this.resumo()?.services;
    const total = this.totalRitmo();
    return s && total > 0 ? Math.round((s.completed / total) * 100) : 0;
  });

  // Largura de cada trecho da barra "Ritmo da oficina" (em %)
  readonly barra = computed(() => {
    const s = this.resumo()?.services;
    const total = this.totalRitmo();
    if (!s || total === 0) return {concluidas: 0, execucao: 0, aguardando: 0, canceladas: 0};
    return {
      concluidas: (s.completed / total) * 100,
      execucao: (s.inProgress / total) * 100,
      aguardando: (s.pending / total) * 100,
      canceladas: (s.canceled / total) * 100
    };
  });

  // Números da lista do "Ritmo da oficina" ('—' enquanto não carregou)
  readonly contagens = computed(() => {
    const s = this.resumo()?.services;
    return {
      concluidas: s ? String(s.completed) : '—',
      execucao: s ? String(s.inProgress) : '—',
      aguardando: s ? String(s.pending) : '—',
      canceladas: s ? String(s.canceled) : '—'
    };
  });

  // ---------- Serviços em aberto (GET /services) ----------
  readonly servicos = signal<Servico[]>([]);
  readonly carregandoServicos = signal(true);
  readonly erroServicos = signal<string | null>(null);

  readonly emExecucao = computed(() => this.servicos().filter((s) => s.status === 'IN_PROGRESS').length);
  readonly aguardando = computed(() => this.servicos().filter((s) => s.status === 'PENDING').length);

  readonly textoServicos = computed(() => {
    if (this.carregandoServicos()) return 'Carregando serviços…';
    if (this.erroServicos()) return 'Não foi possível exibir os serviços.';
    if (this.servicos().length === 0) return 'Nenhum serviço em aberto no momento.';
    return `${this.emExecucao()} em execução e ${this.aguardando()} aguardando aprovação do orçamento.`;
  });

  // ---------- Estoque abaixo do mínimo (GET /items/alerts) ----------
  readonly alertas = signal<AlertaEstoque[]>([]);
  readonly carregandoAlertas = signal(true);
  readonly erroAlertas = signal<string | null>(null);

  readonly alertasVisiveis = computed(() => this.alertas().slice(0, LIMITE_ALERTAS));
  readonly alertasOcultos = computed(() => Math.max(0, this.alertas().length - LIMITE_ALERTAS));

  // ---------- Últimas movimentações (GET /metrics/activity) ----------
  readonly movimentos = signal<Movimento[]>([]);
  readonly carregandoMovimentos = signal(true);
  readonly erroMovimentos = signal<string | null>(null);
  private readonly todasDeHoje = signal(false);

  readonly rotuloMovimentos = computed(() => (this.todasDeHoje() ? 'Hoje · atividade recente' : 'Atividade recente'));

  // ---------- Mais vendidos e realizados (GET /metrics/ranking) ----------
  readonly diasRanking = DIAS_RANKING;
  readonly ranking = signal<Ranking | null>(null);
  readonly erroRanking = signal<string | null>(null);
  readonly ordemRanking = signal<OrdemRanking>('faturamento');

  readonly rankingItens = computed<LinhaRanking[]>(() => {
    const porQtd = this.ordemRanking() === 'quantidade';
    const lista = [...(this.ranking()?.items ?? [])]
      .sort((a, b) => (porQtd ? b.quantity - a.quantity : b.revenue - a.revenue))
      .slice(0, LIMITE_RANKING);
    const maior = Math.max(1, ...lista.map((i) => (porQtd ? i.quantity : Number(i.revenue))));
    return lista.map((i) => {
      const unidades = `${i.quantity} ${pluralizar(i.quantity, 'unidade', 'unidades')}`;
      const dinheiro = moedaCurta(Number(i.revenue));
      return {
        id: String(i.itemId),
        nome: i.itemName,
        sub: i.itemCode,
        valor: porQtd ? unidades : dinheiro,
        extra: porQtd ? dinheiro : unidades,
        largura: ((porQtd ? i.quantity : Number(i.revenue)) / maior) * 100
      };
    });
  });

  readonly rankingServicos = computed<LinhaRanking[]>(() => {
    const porQtd = this.ordemRanking() === 'quantidade';
    const lista = [...(this.ranking()?.services ?? [])]
      .sort((a, b) => (porQtd ? b.count - a.count : b.revenue - a.revenue))
      .slice(0, LIMITE_RANKING);
    const maior = Math.max(1, ...lista.map((s) => (porQtd ? s.count : Number(s.revenue))));
    return lista.map((s) => {
      const vezes = `${s.count} ${pluralizar(s.count, 'serviço', 'serviços')}`;
      const dinheiro = moedaCurta(Number(s.revenue));
      return {
        id: s.serviceType,
        nome: this.nomeTipo(s.serviceType) !== '—' ? this.nomeTipo(s.serviceType) : s.description,
        sub: '',
        valor: porQtd ? vezes : dinheiro,
        extra: porQtd ? dinheiro : vezes,
        largura: ((porQtd ? s.count : Number(s.revenue)) / maior) * 100
      };
    });
  });

  // Totais do período, para o rodapé de cada lista
  readonly totaisRanking = computed(() => {
    const r = this.ranking();
    if (!r) return null;
    return {
      unidades: r.items.reduce((t, i) => t + i.quantity, 0),
      vendas: r.items.reduce((t, i) => t + Number(i.revenue), 0),
      servicos: r.services.reduce((t, s) => t + s.count, 0),
      faturamentoServicos: r.services.reduce((t, s) => t + Number(s.revenue), 0)
    };
  });

  private pedidoResumo?: Subscription;

  ngOnInit(): void {
    this.carregarResumo();
    this.carregarServicos();
    this.carregarAlertas();
    this.carregarMovimentos();
    this.carregarRanking();
  }

  ngOnDestroy(): void {
    this.pedidoResumo?.unsubscribe();
  }

  // ---------- Carregamento ----------
  private carregarResumo(): void {
    // Cancela o pedido anterior: se a pessoa troca de dia rápido, vale só o último
    this.pedidoResumo?.unsubscribe();
    this.resumo.set(null);
    this.erroResumo.set(null);

    const {inicio, fim} = this.intervalo();
    this.pedidoResumo = this.metricas.resumo(inicio, fim).subscribe({
      next: (r) => this.resumo.set(r),
      error: (e: HttpErrorResponse) =>
        this.erroResumo.set(
          e.status === 0
            ? 'Sem conexão com o servidor. Não foi possível carregar os indicadores.'
            : 'Não foi possível carregar os indicadores agora.'
        )
    });
  }

  private carregarServicos(): void {
    this.servicosService.listar().subscribe({
      next: (lista) => {
        this.servicos.set(servicosEmAberto(lista));
        this.carregandoServicos.set(false);
      },
      error: () => {
        this.erroServicos.set('Não foi possível carregar os serviços agora.');
        this.carregandoServicos.set(false);
      }
    });
  }

  private carregarAlertas(): void {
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

  private carregarMovimentos(): void {
    this.metricas.atividade(LIMITE_MOVIMENTOS).subscribe({
      next: (lista) => {
        const agora = new Date();
        this.movimentos.set(lista.map((a) => this.montarMovimento(a, agora)));
        this.todasDeHoje.set(
          lista.length > 0 && lista.every((a) => dataIso(new Date(a.at)) === dataIso(agora))
        );
        this.carregandoMovimentos.set(false);
      },
      error: () => {
        this.erroMovimentos.set('Não foi possível carregar as movimentações agora.');
        this.carregandoMovimentos.set(false);
      }
    });
  }

  private carregarRanking(): void {
    this.metricas.ranking(DIAS_RANKING).subscribe({
      next: (r) => this.ranking.set(r),
      error: () => this.erroRanking.set('Não foi possível carregar o ranking agora.')
    });
  }

  private diasAtras(dias: number): string {
    const data = new Date();
    data.setDate(data.getDate() - dias);
    return dataIso(data);
  }

  // ---------- Eventos da tela ----------
  mudarOrdemRanking(ordem: OrdemRanking): void {
    this.ordemRanking.set(ordem);
  }

  moeda(valor: number): string {
    return moedaCurta(valor);
  }

  // De / até do período personalizado. Se o início passar do fim (ou o contrário), puxa a outra ponta junto
  aoMudarIntervalo(ponta: 'inicio' | 'fim', evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    if (!valor) return;
    if (ponta === 'inicio') {
      this.dataInicio.set(valor);
      if (valor > this.dataFim()) this.dataFim.set(valor);
    } else {
      this.dataFim.set(valor);
      if (valor < this.dataInicio()) this.dataInicio.set(valor);
    }
    this.carregarResumo();
  }

  mudarPeriodo(valor: Periodo): void {
    if (valor === this.periodo()) return;
    this.periodo.set(valor);
    this.carregarResumo();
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


  // Monta o texto de cada acontecimento (o back só devolve os dados)
  private montarMovimento(a: Atividade, agora: Date): Movimento {
    const id = `${a.type}-${a.referenceId}-${a.at}`;
    const hora = horaOuData(a.at, agora);
    const numero = numeroServico(a.referenceId);
    const cliente = a.clientName?.trim() || 'Venda de balcão';
    const servico = `${a.clientName ?? ''} · ${a.detail}`;

    switch (a.type) {
      case 'SERVICE_CREATED':
        return {id, hora, titulo: `Serviço ${numero} cadastrado`, detalhe: servico, icone: 'prancheta'};

      case 'SERVICE_STATUS_CHANGED':
        switch (a.status) {
          case 'COMPLETED':
            return {
              id,
              hora,
              titulo: `Serviço ${numero} concluído`,
              detalhe: `${a.detail} · ${numeroParaTexto(Number(a.amount))} recebidos`,
              icone: 'concluido'
            };
          case 'IN_PROGRESS':
            return {id, hora, titulo: `Serviço ${numero} em execução`, detalhe: servico, icone: 'ferramenta'};
          case 'CANCELED':
            return {id, hora, titulo: `Serviço ${numero} cancelado`, detalhe: servico, icone: 'cancelado'};
          default:
            return {id, hora, titulo: `Serviço ${numero} aguardando aprovação`, detalhe: servico, icone: 'prancheta'};
        }

      case 'SALE_CANCELED':
        return {
          id,
          hora,
          titulo: `Venda ${numero} cancelada`,
          detalhe: `${cliente} · ${a.detail} · ${numeroParaTexto(Number(a.amount))}`,
          icone: 'cancelado'
        };

      case 'SALE_CREATED':
      default:
        return {
          id,
          hora,
          titulo: `Venda ${numero} registrada`,
          detalhe: `${cliente} · ${a.detail} · ${numeroParaTexto(Number(a.amount))}`,
          icone: 'carrinho'
        };
    }
  }
}
