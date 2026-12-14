// Contrato da fonte de dados. A Etapa 2 troca apenas a implementação (FonteLocal -> backend).

export interface Conta {
  id: string;
  nome: string;
  tipo: string;
  subtipo: string | null;
  saldo_atual: number | null;
  disponivel: number | null;
  limite: number | null;
  moeda: string | null;
}

export interface Transacao {
  id: string;
  data: string; // aaaa-mm-dd
  descricao: string;
  valor: number; // convenção Plaid: positivo = saída, negativo = entrada
  categoria: string;
  conta: string;
  pending: boolean;
}

export interface FonteDados {
  obterContas(): Promise<Conta[]>;
  obterTransacoes(): Promise<Transacao[]>;
}

export class ErroFonteDados extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroFonteDados";
  }
}
