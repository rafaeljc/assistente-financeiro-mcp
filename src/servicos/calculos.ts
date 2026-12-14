import type { Conta, Transacao } from "./fonte-dados";
import { emCentavos } from "./formatacao";

/** Categorias que movimentam dinheiro mas não são consumo. */
export const CATEGORIAS_NAO_CONSUMO = ["LOAN_PAYMENTS", "TRANSFER_IN", "TRANSFER_OUT", "INCOME"];

export function ehConsumo(categoria: string): boolean {
  return !CATEGORIAS_NAO_CONSUMO.includes(categoria);
}

/** Data decrescente; no empate, mantém a ordem do arquivo. */
export function ordenarPorDataDesc(transacoes: Transacao[]): Transacao[] {
  return transacoes
    .map((transacao, indice) => ({ transacao, indice }))
    .sort((a, b) => {
      if (a.transacao.data !== b.transacao.data) return a.transacao.data < b.transacao.data ? 1 : -1;
      return a.indice - b.indice;
    })
    .map((item) => item.transacao);
}

export interface Filtro {
  inicio: string;
  fim: string;
  contaId: string | null;
}

export function filtrar(transacoes: Transacao[], filtro: Filtro): Transacao[] {
  return transacoes.filter(
    (t) =>
      t.data >= filtro.inicio &&
      t.data <= filtro.fim &&
      (filtro.contaId === null || t.conta === filtro.contaId),
  );
}

export interface Total {
  centavos: number;
  registros: number;
}

export interface TotalCategoria extends Total {
  categoria: string;
}

function novoTotal(): Total {
  return { centavos: 0, registros: 0 };
}

function acumular(total: Total, centavos: number): void {
  total.centavos += centavos;
  total.registros += 1;
}

function acumularPorCategoria(mapa: Map<string, Total>, categoria: string, centavos: number) {
  let total = mapa.get(categoria);
  if (!total) {
    total = novoTotal();
    mapa.set(categoria, total);
  }
  acumular(total, centavos);
}

function emLista(mapa: Map<string, Total>): TotalCategoria[] {
  return [...mapa.entries()].map(([categoria, total]) => ({ categoria, ...total }));
}

export interface Resumo {
  registros: number;
  pendentes: number;
  /** Totais só com transações confirmadas. */
  saidas: Total;
  entradas: Total;
  consumo: Total;
  consumoPorCategoria: TotalCategoria[];
  /** Saídas confirmadas que não são consumo (ex.: pagamento de cartão). */
  saidasNaoConsumo: TotalCategoria[];
  entradasPorCategoria: TotalCategoria[];
  /** Pendentes ficam fora dos totais acima. */
  saidasPendentes: Total;
  entradasPendentes: Total;
}

export function resumir(transacoes: Transacao[]): Resumo {
  const saidas = novoTotal();
  const entradas = novoTotal();
  const consumo = novoTotal();
  const saidasPendentes = novoTotal();
  const entradasPendentes = novoTotal();
  const consumoCat = new Map<string, Total>();
  const naoConsumoCat = new Map<string, Total>();
  const entradasCat = new Map<string, Total>();
  let pendentes = 0;

  for (const t of transacoes) {
    const centavos = emCentavos(t.valor);
    const ehEntrada = centavos < 0;
    if (t.pending) {
      pendentes += 1;
      acumular(ehEntrada ? entradasPendentes : saidasPendentes, Math.abs(centavos));
      continue;
    }
    if (ehEntrada) {
      acumular(entradas, -centavos);
      acumularPorCategoria(entradasCat, t.categoria, -centavos);
    } else {
      acumular(saidas, centavos);
      if (ehConsumo(t.categoria)) {
        acumular(consumo, centavos);
        acumularPorCategoria(consumoCat, t.categoria, centavos);
      } else {
        acumularPorCategoria(naoConsumoCat, t.categoria, centavos);
      }
    }
  }

  return {
    registros: transacoes.length,
    pendentes,
    saidas,
    entradas,
    consumo,
    consumoPorCategoria: emLista(consumoCat),
    saidasNaoConsumo: emLista(naoConsumoCat),
    entradasPorCategoria: emLista(entradasCat),
    saidasPendentes,
    entradasPendentes,
  };
}

export interface GastoCategoria {
  categoria: string;
  /** Só saídas confirmadas. */
  gasto: Total;
  entradas: Total;
  saidasPendentes: Total;
  transacoes: Transacao[];
}

export function gastoDaCategoria(transacoes: Transacao[], categoria: string): GastoCategoria {
  const gasto = novoTotal();
  const entradas = novoTotal();
  const saidasPendentes = novoTotal();
  const daCategoria = transacoes.filter((t) => t.categoria === categoria);
  for (const t of daCategoria) {
    const centavos = emCentavos(t.valor);
    if (centavos < 0) {
      if (!t.pending) acumular(entradas, -centavos);
    } else if (t.pending) {
      acumular(saidasPendentes, centavos);
    } else {
      acumular(gasto, centavos);
    }
  }
  return { categoria, gasto, entradas, saidasPendentes, transacoes: daCategoria };
}

export interface CreditoPorConta {
  conta: Conta;
  dividaCentavos: number | null;
  limiteCentavos: number | null;
  /** Vem da fonte; nunca é calculado como limite menos dívida. */
  naoUsadoCentavos: number | null;
}

export interface Separacao {
  disponivelCentavos: number;
  contasDisponivel: Conta[];
  dividasCentavos: number;
  limitesCentavos: number;
  credito: CreditoPorConta[];
}

export function ehContaDeDivida(conta: Conta): boolean {
  return conta.tipo === "credit" || conta.tipo === "loan";
}

function centavosOuNulo(valor: number | null): number | null {
  return valor === null ? null : emCentavos(valor);
}

/** Disponível, dívidas e limites ficam em totais separados e nunca se somam. */
export function separar(contas: Conta[]): Separacao {
  const resultado: Separacao = {
    disponivelCentavos: 0,
    contasDisponivel: [],
    dividasCentavos: 0,
    limitesCentavos: 0,
    credito: [],
  };
  for (const conta of contas) {
    if (ehContaDeDivida(conta)) {
      const divida = centavosOuNulo(conta.saldo_atual);
      const limite = centavosOuNulo(conta.limite);
      resultado.dividasCentavos += divida ?? 0;
      resultado.limitesCentavos += limite ?? 0;
      resultado.credito.push({
        conta,
        dividaCentavos: divida,
        limiteCentavos: limite,
        naoUsadoCentavos: centavosOuNulo(conta.disponivel),
      });
    } else if (conta.tipo === "depository" && conta.disponivel !== null) {
      resultado.disponivelCentavos += emCentavos(conta.disponivel);
      resultado.contasDisponivel.push(conta);
    }
  }
  return resultado;
}
