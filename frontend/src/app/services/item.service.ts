import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';

export interface ItemRequest {
  idCode: string;
  name: string;
  brand: string;
  description: string;
  costPrice: number;
  sellPrice: number;
  stock: number;
  minStock: number;
  // Opcionais: itens cadastrados antes desses campos vêm sem eles
  category?: string;
  unit?: string;
}

export interface Item extends ItemRequest {
  id: number;
}

export type NivelAlertaEstoque = 'LOW_STOCK' | 'OUT_OF_STOCK';

export interface AlertaEstoque {
  id: number;
  idCode: string;
  name: string;
  stock: number;
  minStock: number;
  level: NivelAlertaEstoque;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class ItemService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/items`;

  cadastrar(item: ItemRequest): Observable<Item> {
    return this.http.post<Item>(this.url, item);
  }

  listar(): Observable<Item[]> {
    return this.http.get<Item[]>(this.url);
  }

  // O backend não tem GET /items/{id}; busca na lista (o estoque é pequeno)
  buscar(id: number): Observable<Item | undefined> {
    return this.listar().pipe(map((lista) => lista.find((i) => i.id === id)));
  }

  atualizar(id: number, item: ItemRequest): Observable<Item> {
    return this.http.put<Item>(`${this.url}/${id}`, item);
  }

  alertas(): Observable<AlertaEstoque[]>{
    return this.http.get<AlertaEstoque[]>(`${this.url}/alerts`);
  }

  // Entrada de mercadoria: soma a quantidade ao estoque atual, sem passar pela edição do item
  repor(id: number, quantidade: number): Observable<Item> {
    return this.http.patch<Item>(`${this.url}/${id}/restock`, { quantity: quantidade });
  }

  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
