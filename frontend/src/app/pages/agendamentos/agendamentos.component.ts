import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { HistoricoComponent } from '../../components/historico/historico.component';
import { Agendamento, AgendamentoRequest, AgendamentoService } from '../../services/agendamento.service';
import { EquipeService, FUNCIONARIO_DISPONIVEL } from '../../services/equipe.service';
import { mascararTelefone } from '../../utils/servico-formulario';
import { dataBr, dataIso } from '../../utils/home';
import { TIPOS_SERVICO } from '../../utils/servico-rotulos';

// Agenda das 9h às 18h, em horários de 30 minutos (o último começa às 17:30)
const HORARIOS = Array.from({ length: 18 }, (_, i) => {
  const minutos = 9 * 60 + i * 30;
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
});

interface Horario {
  hora: string;
  agendamento: Agendamento | null;
  passado: boolean; // horário de hoje que já passou
}

@Component({
  selector: 'app-agendamentos',
  imports: [ReactiveFormsModule, HistoricoComponent],
  templateUrl: './agendamentos.component.html',
  styleUrl: './agendamentos.component.scss'
})
export class AgendamentosComponent implements OnInit {
  private readonly servico = inject(AgendamentoService);
  private readonly fb = inject(FormBuilder);
  readonly equipe = inject(EquipeService);

  readonly disponivel = FUNCIONARIO_DISPONIVEL;
  readonly hojeIso = dataIso(new Date());
  readonly data = signal(this.hojeIso);
  readonly agendamentos = signal<Agendamento[]>([]);
  readonly carregando = signal(true);
  readonly erro = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);

  readonly horarios = computed<Horario[]>(() => {
    const porHora = new Map(this.agendamentos().map((a) => [a.time.slice(0, 5), a]));
    const agora = new Date();
    const horaAgora = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
    const ehHoje = this.data() === this.hojeIso;
    const ehPassado = this.data() < this.hojeIso;
    return HORARIOS.map((hora) => ({
      hora,
      agendamento: porHora.get(hora) ?? null,
      // Um horário "passou" quando o próximo já começou
      passado: ehPassado || (ehHoje && this.fimDoHorario(hora) <= horaAgora)
    }));
  });

  readonly ocupados = computed(() => this.agendamentos().length);
  readonly livres = computed(() => this.horarios().filter((h) => !h.agendamento && !h.passado).length);
  readonly semEncarregado = computed(() => this.agendamentos().filter((a) => a.responsibleId === null).length);

  readonly rotuloData = computed(() => {
    const [a, m, d] = this.data().split('-').map(Number);
    const texto = new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    const prefixo = this.data() === this.hojeIso ? 'Hoje, ' : '';
    return prefixo + texto.charAt(0).toUpperCase() + texto.slice(1);
  });

  // ---------- Diálogo de agendar/editar ----------
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  readonly editando = signal<Agendamento | null>(null);
  readonly horaDialogo = signal('');
  readonly salvando = signal(false);
  readonly erroDialogo = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    clientName: ['', [Validators.required]],
    clientPhone: [''],
    description: [''],
    responsibleId: ['']
  });

  // ---------- Pedidos feitos pelo cliente no site ----------
  readonly pendentes = signal<Agendamento[]>([]);
  readonly confirmando = signal<number | null>(null);

  ngOnInit(): void {
    this.equipe.carregar();
    this.carregar();
    this.carregarPendentes();
  }

  private carregarPendentes(): void {
    this.servico.pendentes().subscribe({
      next: (lista) => this.pendentes.set(lista),
      error: () => this.pendentes.set([])
    });
  }

  pendente(a: Agendamento): boolean {
    return a.status === 'REQUESTED';
  }

  nomeServico(tipo: string | null): string {
    return TIPOS_SERVICO.find((t) => t.valor === tipo)?.nome ?? 'Atendimento';
  }

  // "Seg, 01/12"
  diaCurto(iso: string): string {
    const [a, m, d] = iso.split('-').map(Number);
    const semana = new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    return `${semana.charAt(0).toUpperCase() + semana.slice(1)}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  }

  confirmar(a: Agendamento): void {
    this.confirmando.set(a.id);
    this.servico.confirmar(a.id).subscribe({
      next: ({ appointment, emailSent, emailConfigured }) => {
        this.confirmando.set(null);
        this.pendentes.update((lista) => lista.filter((x) => x.id !== a.id));
        this.substituir(appointment);
        const quando = `${this.diaCurto(appointment.date)} às ${appointment.time.slice(0, 5)}`;
        if (emailSent) this.aviso.set(`Agendamento de ${appointment.clientName} confirmado (${quando}). E-mail enviado para ${appointment.clientEmail}.`);
        else if (!emailConfigured) this.aviso.set(`Agendamento confirmado (${quando}), mas o e-mail não está configurado no servidor: avise ${appointment.clientName} por telefone.`);
        else this.aviso.set(`Agendamento confirmado (${quando}), mas o e-mail não pôde ser enviado: avise ${appointment.clientName} por telefone.`);
      },
      error: () => {
        this.confirmando.set(null);
        this.erro.set('Não foi possível confirmar o agendamento.');
      }
    });
  }

  recusar(a: Agendamento): void {
    if (!confirm(`Recusar o pedido de ${a.clientName} (${this.diaCurto(a.date)} às ${a.time.slice(0, 5)})? O horário fica livre.`)) return;
    this.servico.excluir(a.id).subscribe({
      next: () => {
        this.pendentes.update((lista) => lista.filter((x) => x.id !== a.id));
        this.agendamentos.update((lista) => lista.filter((x) => x.id !== a.id));
        this.aviso.set(`Pedido de ${a.clientName} recusado. O horário ficou livre.`);
      },
      error: () => this.erro.set('Não foi possível recusar o pedido.')
    });
  }

  private carregar(): void {
    this.carregando.set(true);
    this.erro.set(null);
    this.servico.doDia(this.data()).subscribe({
      next: (lista) => {
        this.agendamentos.set(lista);
        this.carregando.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.carregando.set(false);
        this.erro.set(e.status === 0 ? 'Sem conexão com o servidor.' : 'Não foi possível carregar a agenda.');
      }
    });
  }

  // ---------- Navegação entre dias ----------
  mudarDia(dias: number): void {
    const [a, m, d] = this.data().split('-').map(Number);
    this.irPara(dataIso(new Date(a, m - 1, d + dias)));
  }

  irPara(data: string): void {
    if (!data || data === this.data()) return;
    this.data.set(data);
    this.aviso.set(null);
    this.carregar();
  }

  aoEscolherData(evento: Event): void {
    this.irPara((evento.target as HTMLInputElement).value);
  }

  // ---------- Encarregado ----------
  nomeEncarregado(a: Agendamento): string {
    return a.responsibleName ?? this.disponivel;
  }



  aoTrocarEncarregado(a: Agendamento, evento: Event): void {
    const valor = (evento.target as HTMLSelectElement).value;
    this.trocarEncarregado(a, valor ? Number(valor) : null);
  }

  private trocarEncarregado(a: Agendamento, responsibleId: number | null): void {
    this.servico.atualizar(a.id, { ...this.corpoDe(a), responsibleId }).subscribe({
      next: (atualizado) => {
        this.substituir(atualizado);
        this.aviso.set(`${atualizado.time.slice(0, 5)} · encarregado: ${this.nomeEncarregado(atualizado)}`);
      },
      error: () => this.erro.set('Não foi possível trocar o encarregado.')
    });
  }

  // ---------- Agendar / editar / cancelar ----------
  abrirNovo(hora: string): void {
    this.editando.set(null);
    this.horaDialogo.set(hora);
    this.form.reset({ clientName: '', clientPhone: '', description: '', responsibleId: '' });
    this.erroDialogo.set(null);
    this.dialogo().nativeElement.showModal();
  }

  abrirEdicao(a: Agendamento): void {
    this.editando.set(a);
    this.horaDialogo.set(a.time.slice(0, 5));
    this.form.reset({
      clientName: a.clientName,
      clientPhone: a.clientPhone ?? '',
      description: a.description ?? '',
      responsibleId: a.responsibleId === null ? '' : String(a.responsibleId)
    });
    this.erroDialogo.set(null);
    this.dialogo().nativeElement.showModal();
  }

  fecharDialogo(): void {
    this.dialogo().nativeElement.close();
  }

  aoDigitarTelefone(evento: Event): void {
    this.form.controls.clientPhone.setValue(mascararTelefone((evento.target as HTMLInputElement).value), { emitEvent: false });
  }

  salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const corpo: AgendamentoRequest = {
      date: this.data(),
      time: this.horaDialogo(),
      clientName: v.clientName.trim(),
      clientPhone: v.clientPhone.trim() || null,
      description: v.description.trim() || null,
      responsibleId: v.responsibleId ? Number(v.responsibleId) : null
    };
    const atual = this.editando();
    const pedido = atual ? this.servico.atualizar(atual.id, corpo) : this.servico.criar(corpo);

    this.salvando.set(true);
    this.erroDialogo.set(null);
    pedido.subscribe({
      next: (salvo) => {
        this.salvando.set(false);
        if (atual) this.substituir(salvo);
        else this.agendamentos.update((lista) => [...lista, salvo]);
        this.aviso.set(`${salvo.time.slice(0, 5)} agendado para ${salvo.clientName}.`);
        this.fecharDialogo();
      },
      error: (e: HttpErrorResponse) => {
        this.salvando.set(false);
        this.erroDialogo.set(
          e.status === 409 ? 'Esse horário acabou de ser ocupado. Escolha outro.' : 'Não foi possível salvar o agendamento.'
        );
      }
    });
  }

  cancelar(a: Agendamento): void {
    if (!confirm(`Cancelar o agendamento das ${a.time.slice(0, 5)} (${a.clientName})? O horário fica livre.`)) return;
    this.servico.excluir(a.id).subscribe({
      next: () => {
        this.agendamentos.update((lista) => lista.filter((x) => x.id !== a.id));
        this.pendentes.update((lista) => lista.filter((x) => x.id !== a.id));
        this.aviso.set(`Horário das ${a.time.slice(0, 5)} liberado.`);
        if (this.editando()?.id === a.id) this.fecharDialogo();
      },
      error: () => this.erro.set('Não foi possível cancelar o agendamento.')
    });
  }

  invalido(campo: 'clientName'): boolean {
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || c.dirty);
  }

  dataBr(iso: string): string {
    return dataBr(iso);
  }

  private substituir(atualizado: Agendamento): void {
    this.agendamentos.update((lista) => lista.map((x) => (x.id === atualizado.id ? atualizado : x)));
  }

  private corpoDe(a: Agendamento): AgendamentoRequest {
    return {
      date: a.date,
      time: a.time.slice(0, 5),
      clientName: a.clientName,
      clientPhone: a.clientPhone,
      description: a.description,
      responsibleId: a.responsibleId
    };
  }

  private fimDoHorario(hora: string): string {
    const [h, m] = hora.split(':').map(Number);
    const fim = h * 60 + m + 30;
    return `${String(Math.floor(fim / 60)).padStart(2, '0')}:${String(fim % 60).padStart(2, '0')}`;
  }
}
