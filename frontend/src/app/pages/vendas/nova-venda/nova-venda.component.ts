import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';

import { HistoricoComponent } from '../../../components/historico/historico.component';
import { EquipeService, FUNCIONARIO_DISPONIVEL } from '../../../services/equipe.service';
import { Item, ItemService } from '../../../services/item.service';
import { SessionService } from '../../../services/session.service';
import { FormaPagamento, NovaVenda, Venda, VendaService } from '../../../services/venda.service';
import { numeroParaTexto, textoParaNumero } from '../../../utils/dinheiro';

/** A mesma tela serve para cadastrar, visualizar (tudo desabilitado) e editar uma venda. */
export type ModoVenda = 'novo' | 'visualizar' | 'editar';

function dinheiroValido(controle: AbstractControl): ValidationErrors | null {
  const texto = String(controle.value ?? '').trim();
  if (texto === '') return null;
  const numero = textoParaNumero(texto);
  if (numero === null) return { dinheiro: true };
  return numero < 0 ? { negativo: true } : null;
}

/** Opcional, mas se preenchido precisa ter 11 dígitos. */
function cpfValido(controle: AbstractControl): ValidationErrors | null {
  const numeros = String(controle.value ?? '').replace(/\D/g, '');
  return numeros === '' || numeros.length === 11 ? null : { cpf: true };
}

/** Opcional, mas se preenchido precisa ter DDD + 8 ou 9 dígitos. */
function telefoneValido(controle: AbstractControl): ValidationErrors | null {
  const numeros = String(controle.value ?? '').replace(/\D/g, '');
  return numeros === '' || numeros.length === 10 || numeros.length === 11 ? null : { telefone: true };
}

/** Remove acentos e deixa minúsculo, para a busca achar "cilindro" digitando "CILÍNDRO". */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

interface OpcaoPagamento {
  valor: FormaPagamento;
  nome: string;
  dica?: string;
}

interface LinhaVenda {
  item: Item;
  quantidade: number;
  /** Preço unitário da linha: o do estoque na venda nova; o da venda original para itens que já estavam nela. */
  preco: number;
}

@Component({
  selector: 'app-nova-venda',
  imports: [ReactiveFormsModule, RouterLink, HistoricoComponent],
  templateUrl: './nova-venda.component.html',
  styleUrl: './nova-venda.component.scss'
})
export class NovaVendaComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly itensApi = inject(ItemService);
  private readonly vendas = inject(VendaService);
  private readonly router = inject(Router);
  private readonly rota = inject(ActivatedRoute);
  private readonly session = inject(SessionService);
  readonly equipe = inject(EquipeService);
  readonly funcionarioDisponivel = FUNCIONARIO_DISPONIVEL;

  // ---------- Modo da tela ----------
  readonly modo: ModoVenda = this.rota.snapshot.data['modo'] ?? 'novo';
  readonly somenteLeitura = this.modo === 'visualizar';
  readonly vendaId = Number(this.rota.snapshot.paramMap.get('id'));

  /** Venda carregada (visualizar e editar). */
  readonly venda = signal<Venda | null>(null);
  readonly carregandoVenda = signal(this.modo !== 'novo');

  /** Quantidade de cada item na venda como estava salva: já saiu do estoque, então conta como disponível ao editar. */
  private readonly quantidadeOriginal = signal(new Map<number, number>());

  private readonly campoQuantidade = viewChild<ElementRef<HTMLInputElement>>('campoQuantidade');
  private readonly campoBusca = viewChild<ElementRef<HTMLInputElement>>('campoBusca');

  readonly formasPagamento: OpcaoPagamento[] = [
    { valor: 'CASH', nome: 'Dinheiro', dica: 'Calcula o troco ao finalizar' },
    { valor: 'PIX', nome: 'Pix' },
    { valor: 'DEBIT_CARD', nome: 'Cartão de débito' },
    { valor: 'CREDIT_CARD', nome: 'Cartão de crédito', dica: 'Habilita o campo Parcelas' }
  ];

  readonly opcoesParcelas = Array.from({ length: 12 }, (_, i) => i + 1);

  readonly form = this.fb.nonNullable.group({
    clientName: [''],
    clientPhone: ['', [telefoneValido]],
    clientCpf: ['', [cpfValido]],
    paymentMethod: this.fb.nonNullable.control<FormaPagamento | ''>('', [Validators.required]),
    // Habilitado só no cartão de crédito (ver atualizarParcelas)
    installments: [{ value: 1, disabled: true }],
    received: ['', [dinheiroValido]],
    discount: ['', [dinheiroValido]],
    observations: [''],
    // Encarregado pelo atendimento; null = "Funcionário disponível"
    responsibleId: this.fb.control<number | null>(null)
  });

  // ---------- Estoque e busca ----------
  readonly estoque = signal<Item[]>([]);
  readonly carregandoEstoque = signal(true);
  readonly erroEstoque = signal<string | null>(null);

  readonly busca = signal('');
  readonly buscaAberta = signal(false);
  readonly destaqueBusca = signal(0);
  readonly itemSelecionado = signal<Item | null>(null);
  readonly quantidade = signal(1);
  readonly erroAdicionar = signal<string | null>(null);

  readonly resultados = computed(() => {
    const termo = normalizar(this.busca().trim());
    if (termo === '') return [];
    return this.estoque()
      .filter((i) => normalizar(i.name).includes(termo) || normalizar(i.idCode).includes(termo))
      .slice(0, 8);
  });

  // ---------- Itens da venda ----------
  readonly linhas = signal<LinhaVenda[]>([]);
  readonly totalUnidades = computed(() => this.linhas().reduce((soma, l) => soma + l.quantidade, 0));
  readonly subtotal = computed(() => this.linhas().reduce((soma, l) => soma + l.preco * l.quantidade, 0));
  readonly semItens = signal(false);

  // ---------- Dropdown de pagamento ----------
  readonly pagamentoAberto = signal(false);
  readonly destaquePagamento = signal(0);

  readonly enviando = signal(false);
  readonly erro = signal<string | null>(null);

  ngOnInit(): void {
    this.equipe.carregar();
    if (this.modo === 'novo') {
      this.carregarEstoque();
      return;
    }
    this.carregarVenda();
  }

  // ================= Visualizar / editar =================

  /** Busca a venda e o estoque juntos, para montar as linhas com o estoque atual de cada item. */
  private carregarVenda(): void {
    if (this.somenteLeitura) this.form.disable();

    forkJoin({
      venda: this.vendas.buscar(this.vendaId),
      // Sem o estoque a venda ainda pode ser exibida
      itens: this.itensApi.listar().pipe(catchError(() => of(null)))
    }).subscribe({
      next: ({ venda, itens }) => {
        this.carregandoVenda.set(false);
        this.carregandoEstoque.set(false);
        if (itens) this.estoque.set(itens);
        else this.erroEstoque.set('Não foi possível carregar o estoque atual dos itens.');
        this.preencher(venda, itens ?? []);
      },
      error: (e: HttpErrorResponse) => {
        this.carregandoVenda.set(false);
        this.carregandoEstoque.set(false);
        this.form.disable();
        this.erro.set(e.status === 404 ? 'Venda não encontrada.' : this.mensagemHttp(e, 'carregar a venda'));
      }
    });
  }

  private preencher(venda: Venda, itens: Item[]): void {
    this.venda.set(venda);

    this.form.patchValue({
      clientName: venda.clientName ?? '',
      clientPhone: venda.clientPhone ?? '',
      clientCpf: venda.clientCpf ?? '',
      paymentMethod: venda.paymentMethod,
      installments: venda.installments,
      discount: venda.discount > 0 ? numeroParaTexto(Number(venda.discount)) : '',
      observations: venda.observations ?? '',
      responsibleId: venda.responsibleId ?? null
    });

    const originais = new Map<number, number>();
    this.linhas.set(
      venda.items.map((linha) => {
        originais.set(linha.itemId, (originais.get(linha.itemId) ?? 0) + linha.quantity);
        // Item excluído do estoque depois da venda: monta um item só com o que a venda guardou
        const item: Item = itens.find((i) => i.id === linha.itemId) ?? {
          id: linha.itemId,
          idCode: linha.itemCode,
          name: linha.itemName,
          brand: '',
          description: '',
          costPrice: 0,
          sellPrice: Number(linha.unitPrice),
          stock: 0,
          minStock: 0
        };
        return { item, quantidade: linha.quantity, preco: Number(linha.unitPrice) };
      })
    );
    this.quantidadeOriginal.set(originais);

    // Venda cancelada não pode ser editada: abre como visualização
    if (this.modo === 'editar' && venda.status === 'CANCELED') {
      this.form.disable();
      this.erro.set('Esta venda foi cancelada e não pode ser editada.');
      return;
    }
    if (!this.somenteLeitura) this.atualizarParcelas();
  }

  /** Visualizar desabilita tudo; editar uma venda cancelada também. */
  get bloqueado(): boolean {
    return this.somenteLeitura || (this.modo === 'editar' && this.venda()?.status === 'CANCELED');
  }

  get numeroVenda(): string {
    return `V-${String(this.vendaId).padStart(4, '0')}`;
  }

  get titulo(): string {
    if (this.modo === 'novo') return 'Nova venda';
    return this.modo === 'editar' ? `Editar venda ${this.numeroVenda}` : `Venda ${this.numeroVenda}`;
  }

  get subtitulo(): string {
    if (this.modo === 'novo') {
      return 'Informe o pagamento, adicione os itens vendidos e finalize. O estoque é baixado automaticamente.';
    }
    const v = this.venda();
    if (!v) return this.carregandoVenda() ? 'Carregando venda…' : '';
    const registro = `Registrada em ${this.dataHora(v.createdAt)} por ${v.sellerName}.`;
    if (v.status === 'CANCELED' && v.canceledAt) {
      return `${registro} Cancelada em ${this.dataHora(v.canceledAt)}; os itens voltaram para o estoque.`;
    }
    return this.modo === 'editar'
      ? `${registro} Ao salvar, o estoque é ajustado pela diferença dos itens.`
      : registro;
  }

  get nomeVendedor(): string {
    if (this.modo !== 'novo') return this.venda()?.sellerName ?? '';
    const nome = this.session.user()?.name;
    return nome ? `${nome} (você)` : 'Você (usuário logado)';
  }

  private dataHora(iso: string): string {
    const d = new Date(iso);
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `${d.toLocaleDateString('pt-BR')} às ${hora}`;
  }

  carregarEstoque(): void {
    this.carregandoEstoque.set(true);
    this.erroEstoque.set(null);
    this.itensApi.listar().subscribe({
      next: (itens) => {
        this.estoque.set(itens);
        // Atualiza o estoque das linhas já adicionadas (ex.: depois de um 409)
        this.linhas.update((ls) => ls.map((l) => ({ ...l, item: itens.find((i) => i.id === l.item.id) ?? l.item })));
        this.carregandoEstoque.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.carregandoEstoque.set(false);
        this.erroEstoque.set(this.mensagemHttp(e, 'carregar os itens do estoque'));
      }
    });
  }

  // ================= Busca de itens =================

  quantidadeNaVenda(item: Item): number {
    return this.linhas().find((l) => l.item.id === item.id)?.quantidade ?? 0;
  }

  disponivel(item: Item): number {
    return this.limite(item) - this.quantidadeNaVenda(item);
  }

  /** Máximo que a venda pode ter do item: o estoque atual + o que esta venda já tinha tirado dele (ao editar). */
  limite(item: Item): number {
    return item.stock + (this.quantidadeOriginal().get(item.id) ?? 0);
  }

  /** Separa o nome em partes para deixar em negrito o trecho que bate com a busca. */
  partesNome(nome: string): { texto: string; destaque: boolean }[] {
    const termo = normalizar(this.busca().trim());
    const inicio = termo ? normalizar(nome).indexOf(termo) : -1;
    if (inicio < 0) return [{ texto: nome, destaque: false }];
    const fim = inicio + termo.length;
    return [
      { texto: nome.slice(0, inicio), destaque: false },
      { texto: nome.slice(inicio, fim), destaque: true },
      { texto: nome.slice(fim), destaque: false }
    ].filter((p) => p.texto !== '');
  }

  aoDigitarBusca(valor: string): void {
    this.busca.set(valor);
    this.itemSelecionado.set(null);
    this.erroAdicionar.set(null);
    this.destaqueBusca.set(this.primeiroDisponivel());
    this.buscaAberta.set(valor.trim() !== '');
  }

  teclaBusca(evento: KeyboardEvent): void {
    const lista = this.resultados();
    switch (evento.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        evento.preventDefault();
        if (!this.buscaAberta()) {
          this.buscaAberta.set(lista.length > 0);
          return;
        }
        this.destaqueBusca.set(this.proximoDisponivel(evento.key === 'ArrowDown' ? 1 : -1));
        break;
      }
      case 'Enter': {
        evento.preventDefault();
        const item = this.buscaAberta() ? lista[this.destaqueBusca()] : this.itemSelecionado();
        if (item && this.disponivel(item) > 0) {
          this.itemSelecionado.set(item);
          this.adicionar();
        }
        break;
      }
      case 'Escape':
        this.buscaAberta.set(false);
        break;
    }
  }

  escolherResultado(item: Item): void {
    if (this.disponivel(item) <= 0) return;
    this.itemSelecionado.set(item);
    this.busca.set(item.name);
    this.buscaAberta.set(false);
    this.erroAdicionar.set(null);
    this.campoQuantidade()?.nativeElement.focus();
  }

  aoMudarQuantidade(valor: string): void {
    const n = Math.floor(Number(valor));
    this.quantidade.set(Number.isFinite(n) ? n : 0);
  }

  adicionar(): void {
    this.erroAdicionar.set(null);
    const item = this.itemSelecionado();
    const qtd = this.quantidade();

    if (!item) {
      this.erroAdicionar.set('Selecione um item da lista de resultados.');
      return;
    }
    if (qtd < 1) {
      this.erroAdicionar.set('A quantidade precisa ser pelo menos 1.');
      return;
    }
    if (qtd > this.disponivel(item)) {
      this.erroAdicionar.set(`Só há ${this.disponivel(item)} un. disponíveis de ${item.name}.`);
      return;
    }

    this.linhas.update((ls) => {
      const existente = ls.find((l) => l.item.id === item.id);
      return existente
        ? ls.map((l) => (l === existente ? { ...l, quantidade: l.quantidade + qtd } : l))
        : [...ls, { item, quantidade: qtd, preco: item.sellPrice }];
    });

    this.semItens.set(false);
    this.itemSelecionado.set(null);
    this.busca.set('');
    this.quantidade.set(1);
    this.buscaAberta.set(false);
    this.campoBusca()?.nativeElement.focus();
  }

  alterarQuantidade(linha: LinhaVenda, delta: number): void {
    const nova = linha.quantidade + delta;
    if (this.bloqueado || nova < 1 || nova > this.limite(linha.item)) return;
    this.linhas.update((ls) => ls.map((l) => (l === linha ? { ...l, quantidade: nova } : l)));
  }

  remover(linha: LinhaVenda): void {
    if (this.bloqueado) return;
    this.linhas.update((ls) => ls.filter((l) => l !== linha));
  }

  private primeiroDisponivel(): number {
    const i = this.resultados().findIndex((item) => this.disponivel(item) > 0);
    return i < 0 ? 0 : i;
  }

  /** Anda pela lista pulando os itens sem estoque. */
  private proximoDisponivel(passo: 1 | -1): number {
    const lista = this.resultados();
    let i = this.destaqueBusca();
    for (let n = 0; n < lista.length; n++) {
      i = (i + passo + lista.length) % lista.length;
      if (this.disponivel(lista[i]) > 0) return i;
    }
    return this.destaqueBusca();
  }

  // ================= Dropdown de pagamento =================

  get pagamentoAtual(): OpcaoPagamento | undefined {
    return this.formasPagamento.find((f) => f.valor === this.form.controls.paymentMethod.value);
  }

  get ehCredito(): boolean {
    return this.form.controls.paymentMethod.value === 'CREDIT_CARD';
  }

  get ehDinheiro(): boolean {
    return this.form.controls.paymentMethod.value === 'CASH';
  }

  alternarPagamento(): void {
    if (this.bloqueado) return;
    if (this.pagamentoAberto()) {
      this.fecharPagamento();
      return;
    }
    const atual = this.formasPagamento.findIndex((f) => f.valor === this.form.controls.paymentMethod.value);
    this.destaquePagamento.set(Math.max(atual, 0));
    this.pagamentoAberto.set(true);
  }

  teclaPagamento(evento: KeyboardEvent): void {
    const total = this.formasPagamento.length;
    switch (evento.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        evento.preventDefault();
        if (!this.pagamentoAberto()) {
          this.alternarPagamento();
          return;
        }
        this.destaquePagamento.update((i) => (i + (evento.key === 'ArrowDown' ? 1 : -1) + total) % total);
        break;
      case 'Enter':
      case ' ':
        evento.preventDefault();
        if (this.pagamentoAberto()) this.escolherPagamento(this.formasPagamento[this.destaquePagamento()]);
        else this.alternarPagamento();
        break;
      case 'Escape':
      case 'Tab':
        this.fecharPagamento();
        break;
    }
  }

  escolherPagamento(opcao: OpcaoPagamento): void {
    this.form.controls.paymentMethod.setValue(opcao.valor);
    this.form.controls.paymentMethod.markAsTouched();
    if (opcao.valor !== 'CASH') this.form.controls.received.setValue('');
    this.atualizarParcelas();
    this.pagamentoAberto.set(false);
  }

  /** O campo Parcelas fica sempre na tela, mas só é habilitado no cartão de crédito. */
  private atualizarParcelas(): void {
    const parcelas = this.form.controls.installments;
    if (this.ehCredito) {
      parcelas.enable();
    } else {
      parcelas.setValue(1);
      parcelas.disable();
    }
  }

  private fecharPagamento(): void {
    if (!this.pagamentoAberto()) return;
    this.pagamentoAberto.set(false);
    this.form.controls.paymentMethod.markAsTouched();
  }

  /** Fecha os dois painéis ao clicar fora deles. */
  @HostListener('document:click', ['$event'])
  aoClicarFora(evento: MouseEvent): void {
    const alvo = evento.target as HTMLElement;
    if (!alvo.closest('.dropdown')) this.fecharPagamento();
    if (!alvo.closest('.busca')) this.buscaAberta.set(false);
  }

  // ================= Totais =================

  get desconto(): number {
    const n = textoParaNumero(this.form.controls.discount.value);
    return n !== null && n > 0 ? n : 0;
  }

  get total(): number {
    return Math.max(this.subtotal() - this.desconto, 0);
  }

  get descontoMaiorQueSubtotal(): boolean {
    return this.desconto > 0 && this.desconto > this.subtotal();
  }

  get valorRecebido(): number | null {
    return textoParaNumero(this.form.controls.received.value);
  }

  get troco(): number | null {
    const recebido = this.valorRecebido;
    return recebido === null ? null : recebido - this.total;
  }

  get resumoPagamento(): string {
    const forma = this.pagamentoAtual;
    if (!forma) return 'Forma de pagamento não selecionada';
    if (!this.ehCredito) return `Pagamento: ${forma.nome} · à vista`;
    const parcelas = Number(this.form.controls.installments.value);
    return parcelas > 1
      ? `Pagamento: ${forma.nome} · ${parcelas}x de ${this.dinheiro(this.total / parcelas)}`
      : `Pagamento: ${forma.nome} · à vista`;
  }

  // Volta para a lista de vendas da área atual (funcionário ou administrador)
  voltarPara(): string {
    return this.router.url.startsWith('/administrador') ? '/administrador/vendas' : '/funcionario/vendas';
  }

  dinheiro(valor: number): string {
    return numeroParaTexto(valor);
  }

  formatarDinheiro(campo: 'discount' | 'received'): void {
    const controle = this.form.controls[campo];
    const numero = textoParaNumero(controle.value);
    if (numero !== null && numero >= 0) controle.setValue(numeroParaTexto(numero));
  }

  // ================= Validação e envio =================

  invalido(campo: string): boolean {
    const c = this.form.get(campo);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  mensagem(campo: string): string {
    const e = this.form.get(campo)?.errors;
    if (!e) return '';
    if (e['required']) return 'Campo obrigatório.';
    if (e['negativo']) return 'O valor não pode ser negativo.';
    if (e['dinheiro']) return 'Informe um valor válido, ex.: R$ 12,50.';
    if (e['cpf']) return 'O CPF precisa ter 11 dígitos.';
    if (e['telefone']) return 'Informe DDD + número, ex.: (11) 90000-0000.';
    return 'Valor inválido.';
  }

  finalizar(): void {
    if (this.bloqueado) return;
    this.erro.set(null);
    const vazia = this.linhas().length === 0;
    this.semItens.set(vazia);

    if (this.form.invalid || vazia || this.descontoMaiorQueSubtotal) {
      this.form.markAllAsTouched();
      if (vazia) this.erro.set('Adicione pelo menos 1 item para finalizar a venda.');
      else if (this.descontoMaiorQueSubtotal) this.erro.set('O desconto não pode ser maior que o subtotal dos itens.');
      return;
    }
    if (this.ehDinheiro && this.troco !== null && this.troco < 0) {
      this.erro.set('O valor recebido em dinheiro é menor que o total da venda.');
      return;
    }

    const v = this.form.getRawValue();
    const texto = (s: string) => (s.trim() === '' ? null : s.trim());
    const corpo: NovaVenda = {
      clientName: texto(v.clientName),
      clientPhone: texto(v.clientPhone),
      clientCpf: texto(v.clientCpf.replace(/\D/g, '')),
      paymentMethod: v.paymentMethod as FormaPagamento,
      installments: this.ehCredito ? Number(v.installments) : 1, // getRawValue inclui o campo desabilitado
      discount: this.desconto,
      observations: texto(v.observations),
      responsibleId: v.responsibleId ?? null,
      items: this.linhas().map((l) => ({ itemId: l.item.id, quantity: l.quantidade }))
    };

    this.enviando.set(true);
    const envio = this.modo === 'editar' ? this.vendas.editar(this.vendaId, corpo) : this.vendas.registrar(corpo);
    envio.subscribe({
      next: (salva) => {
        this.enviando.set(false);
        // Depois de editar, abre a venda salva; depois de cadastrar, volta para a lista
        this.router.navigate(this.modo === 'editar' ? [this.voltarPara(), salva.id] : [this.voltarPara()]);
      },
      error: (e: HttpErrorResponse) => {
        this.enviando.set(false);
        this.tratarErro(e);
      }
    });
  }

  private tratarErro(e: HttpErrorResponse): void {
    if (e.status === 409) {
      // Outro usuário vendeu o item enquanto esta venda era montada (ou, ao editar, a venda foi cancelada)
      this.erro.set(this.modo === 'editar'
        ? 'Não foi possível salvar: algum item não tem estoque suficiente ou a venda foi cancelada. Revise e tente de novo.'
        : 'Algum item não tem mais estoque suficiente. O estoque foi atualizado; revise as quantidades.');
      this.carregarEstoque();
      return;
    }
    if (e.status === 400) {
      this.erro.set('Revise os campos: o servidor recusou os dados da venda.');
      return;
    }
    if (e.status === 404) {
      this.erro.set('Algum item da venda não existe mais no estoque. Remova-o e tente novamente.');
      this.carregarEstoque();
      return;
    }
    this.erro.set(this.mensagemHttp(e, 'finalizar a venda'));
  }

  private mensagemHttp(e: HttpErrorResponse, acao: string): string {
    switch (e.status) {
      case 401:
      case 403:
        return 'Sem permissão. Faça login novamente.';
      case 0:
        return 'Não foi possível falar com o servidor. Confira se a API está no ar.';
      default:
        return `Não foi possível ${acao}. Tente novamente.`;
    }
  }
}
