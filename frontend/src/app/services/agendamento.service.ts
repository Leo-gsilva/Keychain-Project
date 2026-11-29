import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

export interface AgendamentoRequest {
  date: string; // AAAA-MM-DD
  time: string; // HH:mm (09:00 a 17:30, de 30 em 30)
  clientName: string;
  clientPhone: string | null;
  description: string | null;
  responsibleId: number | null; // null = "Funcionário disponível"
}

export type StatusAgendamento = 'REQUESTED' | 'CONFIRMED';

export interface Agendamento extends AgendamentoRequest {
  id: number;
  responsibleName: string | null;
  // Pedidos feitos pelo cliente no site
  clientEmail: string | null;
  serviceType: string | null;
  status: StatusAgendamento | null; // null = criado antes do status existir (conta como confirmado)
  createdAt: string;
  updatedAt: string | null;
}

/** Agenda da oficina (rotas /appointments do backend) */
@Injectable({ providedIn: 'root' })
export class AgendamentoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/appointments`;

  // Só os horários ocupados do dia; os livres a tela monta
  doDia(data: string): Observable<Agendamento[]> {
    return this.http.get<Agendamento[]>(this.url, { params: new HttpParams().set('date', data) });
  }

  // Pedidos do site esperando confirmação (de hoje em diante)
  pendentes(): Observable<Agendamento[]> {
    return this.http.get<Agendamento[]>(`${this.url}/pending`);
  }

  // Confirma e envia o e-mail ao cliente. emailSent = o e-mail saiu; emailConfigured = SMTP configurado no backend
  confirmar(id: number): Observable<{ appointment: Agendamento; emailSent: boolean; emailConfigured: boolean }> {
    return this.http.patch<{ appointment: Agendamento; emailSent: boolean; emailConfigured: boolean }>(`${this.url}/${id}/confirm`, {});
  }

  criar(agendamento: AgendamentoRequest): Observable<Agendamento> {
    return this.http.post<Agendamento>(this.url, agendamento);
  }

  atualizar(id: number, agendamento: AgendamentoRequest): Observable<Agendamento> {
    return this.http.put<Agendamento>(`${this.url}/${id}`, agendamento);
  }

  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
