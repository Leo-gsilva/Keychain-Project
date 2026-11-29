// Listas do estoque usadas no cadastro e na listagem (os valores são os mesmos gravados no backend)

export const CATEGORIAS = [
  { valor: 'CHAVES_VIRGENS', nome: 'Chaves virgens' },
  { valor: 'CHAVES_AUTOMOTIVAS', nome: 'Chaves automotivas' },
  { valor: 'CONTROLES_REMOTOS', nome: 'Controles remotos' },
  { valor: 'FECHADURAS', nome: 'Fechaduras' },
  { valor: 'CILINDROS_MIOLOS', nome: 'Cilindros e miolos' },
  { valor: 'CADEADOS', nome: 'Cadeados' },
  { valor: 'PECAS_REPOSICAO', nome: 'Peças de reposição' },
  { valor: 'BATERIAS_PILHAS', nome: 'Baterias e pilhas' },
  { valor: 'ACESSORIOS', nome: 'Acessórios' },
  { valor: 'FERRAMENTAS_INSUMOS', nome: 'Ferramentas e insumos' },
  { valor: 'OUTROS', nome: 'Outros' }
];

export const UNIDADES = [
  { valor: 'UN', nome: 'Unidade (un.)', sigla: 'un.' },
  { valor: 'PAR', nome: 'Par', sigla: 'par' },
  { valor: 'CX', nome: 'Caixa (cx.)', sigla: 'cx.' },
  { valor: 'PCT', nome: 'Pacote (pct.)', sigla: 'pct.' },
  { valor: 'M', nome: 'Metro (m)', sigla: 'm' }
];

// Sigla curta para mostrar ao lado da quantidade: "12 un.", "3 cx."; itens antigos sem unidade contam como "un."
export function siglaUnidade(valor?: string | null): string {
  return UNIDADES.find((u) => u.valor === valor)?.sigla ?? 'un.';
}
