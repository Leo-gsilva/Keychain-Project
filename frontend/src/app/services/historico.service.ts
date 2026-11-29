import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

export type TipoHistorico = 'ITEM' | 'SALE' | 'SERVICE' | 'APPOINTMENT';

/** Uma alteração registrada (GET /history/{tipo}/{id}) */
export interface Alteracao {
  id: number;
  action: 'CREATED' | 'UPDATED' | 'STATUS_CHANGED' | 'RESTOCKED' | 'CANCELED' | string;
  detail: string | null;
  accountName: string | null;
  at: string;
}

@Injectable({ providedIn: 'root' })
export class HistoricoService {
  private readonly http = inject(HttpClient);

  listar(tipo: TipoHistorico, id: number): Observable<Alteracao[]> {
    return this.http.get<Alteracao[]>(`${environment.apiUrl}/history/${tipo}/${id}`);
  }
}
