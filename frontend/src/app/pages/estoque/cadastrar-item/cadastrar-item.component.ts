import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { Item, ItemRequest, ItemService } from '../../../services/item.service';
import { numeroParaTexto, textoParaNumero } from '../../../utils/dinheiro';
import { CATEGORIAS, UNIDADES } from '../../../utils/estoque';
import { HistoricoComponent } from '../../../components/historico/historico.component';

function dinheiroValido(controle: AbstractControl): ValidationErrors | null {
  const texto = String(controle.value ?? '').trim();
  if (texto === '') return null;
  const numero = textoParaNumero(texto);
  if (numero === null) return { dinheiro: true };
  return numero < 0 ? { negativo: true } : null;
}

type Modo = 'novo' | 'editar' | 'visualizar';

@Component({
  selector: 'app-cadastrar-item',
  imports: [ReactiveFormsModule, RouterLink, HistoricoComponent],
  templateUrl: './cadastrar-item.component.html',
  styleUrl: './cadastrar-item.component.scss'
})
// Mesma tela para cadastrar, editar (campos carregados) e visualizar (campos carregados e desabilitados)
export class CadastrarItemComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly itens = inject(ItemService);
  private readonly router = inject(Router);
  private readonly rota = inject(ActivatedRoute);

  readonly categorias = CATEGORIAS;
  readonly unidades = UNIDADES;

  readonly modo: Modo = this.rota.snapshot.data['modo'] ?? 'novo';
  readonly id = Number(this.rota.snapshot.paramMap.get('id'));
  // "/funcionario/estoque" ou "/administrador/estoque", conforme a área atual
  readonly listagem = `/${this.router.url.split('/')[1]}/estoque`;
  readonly linkEditar = `${this.listagem}/${this.id}/editar`;

  readonly carregando = signal(this.modo !== 'novo');
  readonly enviando = signal(false);
  readonly erro = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required]],
    idCode: ['', [Validators.required]],
    category: ['', [Validators.required]],
    brand: [''],
    unit: ['UN', [Validators.required]],
    costPrice: ['', [Validators.required, dinheiroValido]],
    sellPrice: ['', [Validators.required, dinheiroValido]],
    stock: [0, [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)]],
    minStock: [0, [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)]],
    description: ['']
  });

  // O preço de venda é o valor unitário cobrado do cliente (é ele que entra na venda).
  // A margem é só uma referência calculada a partir do custo e da venda; não é salva.
  // getRawValue: no visualizar o form fica desabilitado e o value normal viria vazio
  private readonly valores = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue()
  });

  get titulo(): string {
    if (this.modo === 'novo') return 'Cadastrar item';
    return this.modo === 'editar' ? 'Editar item' : 'Visualizar item';
  }

  get subtitulo(): string {
    if (this.modo === 'novo') return 'Inclua um material no estoque e defina os parâmetros de reposição.';
    if (this.modo === 'editar') return 'Atualize os dados do material e os parâmetros de reposição.';
    return 'Dados do material cadastrado no estoque.';
  }

  ngOnInit(): void {
    if (this.modo === 'novo') return;
    if (this.modo === 'visualizar') this.form.disable();

    this.itens.buscar(this.id).subscribe({
      next: (item) => {
        this.carregando.set(false);
        if (!item) {
          this.erro.set('Item não encontrado. Ele pode ter sido excluído.');
          return;
        }
        this.preencher(item);
      },
      error: () => {
        this.carregando.set(false);
        this.erro.set('Não foi possível carregar o item.');
      }
    });
  }

  private preencher(item: Item): void {
    this.form.patchValue({
      name: item.name,
      idCode: item.idCode,
      category: item.category ?? '',
      brand: item.brand ?? '',
      unit: item.unit ?? 'UN',
      costPrice: numeroParaTexto(Number(item.costPrice)),
      sellPrice: numeroParaTexto(Number(item.sellPrice)),
      stock: item.stock,
      minStock: item.minStock,
      description: item.description ?? ''
    });
  }

  readonly margem = computed(() => {
    const custo = textoParaNumero(this.valores().costPrice);
    const venda = textoParaNumero(this.valores().sellPrice);
    if (custo === null || venda === null || venda <= 0) return null;
    const lucro = venda - custo;
    return { lucro, percentual: (lucro / venda) * 100 };
  });

  readonly textoMargem = computed(() => {
    const m = this.margem();
    if (!m) return '—';
    return `${numeroParaTexto(m.lucro)} (${m.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)`;
  });

  invalido(campo: string): boolean {
    const c = this.form.get(campo);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  mensagem(campo: string): string {
    const e = this.form.get(campo)?.errors;
    if (!e) return '';
    if (e['required']) return 'Campo obrigatório.';
    if (e['negativo'] || e['min']) return 'O valor não pode ser negativo.';
    if (e['dinheiro']) return 'Informe um valor válido, ex.: R$ 12,50.';
    if (e['pattern']) return 'Informe um número inteiro.';
    if (e['conflito']) return 'Já existe um item com esse código.';
    return 'Valor inválido.';
  }

  formatarDinheiro(campo: 'costPrice' | 'sellPrice'): void {
    const controle = this.form.controls[campo];
    const numero = textoParaNumero(controle.value);
    if (numero !== null && numero >= 0) controle.setValue(numeroParaTexto(numero));
  }

  salvar(): void {
    if (this.modo === 'visualizar') return;
    this.erro.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const v = this.form.getRawValue();
    const corpo: ItemRequest = {
      idCode: v.idCode.trim(),
      name: v.name.trim(),
      brand: v.brand.trim(),
      description: v.description.trim(),
      costPrice: textoParaNumero(v.costPrice)!,
      sellPrice: textoParaNumero(v.sellPrice)!,
      stock: Number(v.stock),
      minStock: Number(v.minStock),
      category: v.category,
      unit: v.unit
    };

    this.enviando.set(true);
    const requisicao = this.modo === 'editar' ? this.itens.atualizar(this.id, corpo) : this.itens.cadastrar(corpo);
    requisicao.subscribe({
      next: () => {
        this.enviando.set(false);
        this.router.navigate([this.listagem]);
      },
      error: (e: HttpErrorResponse) => {
        this.enviando.set(false);
        this.tratarErro(e);
      }
    });
  }

  private tratarErro(e: HttpErrorResponse): void {
    switch (e.status) {
      case 409:
        this.form.controls.idCode.setErrors({ conflito: true });
        this.form.controls.idCode.markAsTouched();
        this.erro.set('Já existe um item cadastrado com esse código de identificação.');
        break;
      case 404:
        this.erro.set('Item não encontrado. Ele pode ter sido excluído.');
        break;
      case 400:
        this.erro.set('Revise os campos: o servidor recusou os dados (a marca é obrigatória no backend).');
        break;
      case 401:
      case 403:
        this.erro.set('Sem permissão para salvar. Faça login novamente.');
        break;
      case 0:
        this.erro.set('Não foi possível falar com o servidor. Confira se a API está no ar.');
        break;
      default:
        this.erro.set('Não foi possível salvar o item. Tente novamente.');
    }
  }
}