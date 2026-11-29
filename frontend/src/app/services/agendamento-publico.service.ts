import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

export interface SolicitacaoAgendamento {
  fullName: string;
  email: string;
  phone: string;
  serviceType: string;
  description: string;
  date: string; // AAAA-MM-DD
  time: string; // HH:mm
  website: string; // honeypot: sempre vazio
}

/** Agendamento feito pelo cliente na landing (rotas públicas, sem login) */
@Injectable({ providedIn: 'root' })
export class AgendamentoPublicoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/public`;

  // Horários livres do dia ("09:00", "09:30"...)
  horariosLivres(data: string): Observable<string[]> {
    return this.http.get<string[]>(`${this.url}/availability`, { params: new HttpParams().set('date', data) });
  }

  solicitar(corpo: SolicitacaoAgendamento): Observable<unknown> {
    return this.http.post(`${this.url}/appointments`, corpo);
  }
}
