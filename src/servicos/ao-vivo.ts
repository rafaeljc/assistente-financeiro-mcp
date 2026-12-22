// Contrato entre o navegador e o backend do modo ao vivo. Sem segredos nem identificadores da Plaid.
import type { Conta, Transacao } from "./fonte-dados";
import type { GastoCategoria, Resumo, Separacao } from "./calculos";
import type { Intencao, Interpretacao } from "./interpretador";

export const INTENCOES_AO_VIVO = [
  "contas",
  "saldos",
  "disponivel_dividas_limites",
  "ultimas_transacoes",
  "transacoes_filtradas",
  "gasto_categoria",
  "resumo_movimentacoes",
  "operacao_nao_suportada",
  "conversao_moeda",
  "nao_entendida",
] as const;
export type IntencaoAoVivo = (typeof INTENCOES_AO_VIVO)[number];

export const CATEGORIAS_AO_VIVO = [
  "FOOD_AND_DRINK",
  "TRANSPORTATION",
  "TRAVEL",
  "RENT_AND_UTILITIES",
  "GENERAL_MERCHANDISE",
  "PERSONAL_CARE",
] as const;

export const ENDPOINT_CONTAS = "/accounts/get";
export const ENDPOINT_TRANSACOES = "/transactions/get";
export type EndpointPlaid = typeof ENDPOINT_CONTAS | typeof ENDPOINT_TRANSACOES;

/** A intenção decide o endpoint; a IA nunca escolhe endpoint nem URL. */
export const ENDPOINT_POR_INTENCAO: Record<IntencaoAoVivo, EndpointPlaid | null> = {
  contas: ENDPOINT_CONTAS,
  saldos: ENDPOINT_CONTAS,
  disponivel_dividas_limites: ENDPOINT_CONTAS,
  ultimas_transacoes: ENDPOINT_TRANSACOES,
  transacoes_filtradas: ENDPOINT_TRANSACOES,
  gasto_categoria: ENDPOINT_TRANSACOES,
  resumo_movimentacoes: ENDPOINT_TRANSACOES,
  operacao_nao_suportada: null,
  conversao_moeda: null,
  nao_entendida: null,
};

const INTENCAO_INTERNA: Record<IntencaoAoVivo, Intencao> = {
  contas: "contas",
  saldos: "saldos",
  disponivel_dividas_limites: "separacao",
  ultimas_transacoes: "ultimas",
  transacoes_filtradas: "lista",
  gasto_categoria: "gastos",
  resumo_movimentacoes: "resumo",
  operacao_nao_suportada: "nao_suportada",
  conversao_moeda: "conversao",
  nao_entendida: "nao_entendida",
};

export type Motivo =
  | "limite"
  | "plaid_preparando"
  | "plaid_configuracao"
  | "plaid_indisponivel"
  | "ia_indisponivel";

export const MOTIVOS: Motivo[] = [
  "limite",
  "plaid_preparando",
  "plaid_configuracao",
  "plaid_indisponivel",
  "ia_indisponivel",
];

export const MENSAGENS_FALLBACK: Record<Motivo, string> = {
  limite:
    "Você atingiu o limite de consultas ao vivo. Esta resposta usa a amostra local de 14/12/2026.",
  plaid_preparando:
    "Os dados da Plaid Sandbox ainda estão sendo preparados. Esta resposta usa a amostra local.",
  plaid_configuracao:
    "A conexão de demonstração com a Plaid Sandbox está indisponível. Esta resposta usa a amostra local.",
  plaid_indisponivel: "A Plaid Sandbox não respondeu. Esta resposta usa a amostra local.",
  ia_indisponivel: "O modo ao vivo está indisponível agora. Esta resposta usa a amostra local.",
};

export interface PeriodoIso {
  inicio: string;
  fim: string;
}

export interface ResultadoAoVivo {
  contas: Conta[];
  transacoes: Transacao[];
  categorias: string[];
  conta_id: string | null;
  /** Falso quando o período pedido fica todo fora da janela de 90 dias. */
  periodo_disponivel: boolean;
  /** Janela máxima da consulta: os últimos 90 dias, incluindo hoje. */
  janela: PeriodoIso;
  avisos: string[];
  /** Totais calculados pelo código do servidor, nunca pela IA. */
  totais: Resumo | null;
  separacao: Separacao | null;
  gastos: GastoCategoria[];
}

export interface RespostaAoVivo {
  modo: "ao_vivo";
  intencao: IntencaoAoVivo;
  endpoint: EndpointPlaid | null;
  periodo: PeriodoIso;
  quantidade_registros: number;
  resultado: ResultadoAoVivo;
  texto: string;
}

export const DIAS_JANELA = 90;

/** aaaa-mm-dd deslocado em dias (UTC). */
export function somarDias(iso: string, dias: number): string {
  const [ano = 0, mes = 1, dia = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

/** Os últimos 90 dias, contando hoje como dia 1. */
export function janelaAoVivo(hoje: string): PeriodoIso {
  return { inicio: somarDias(hoje, -(DIAS_JANELA - 1)), fim: hoje };
}

/** Converte a resposta do backend na interpretação usada pelas regras da Etapa 1. */
export function paraInterpretacao(
  intencao: IntencaoAoVivo,
  periodo: PeriodoIso,
  resultado: Pick<ResultadoAoVivo, "categorias" | "conta_id" | "periodo_disponivel">,
): Interpretacao {
  return {
    intencao: INTENCAO_INTERNA[intencao],
    categorias: resultado.categorias,
    contaId: resultado.conta_id,
    periodo: resultado.periodo_disponivel
      ? { tipo: "intervalo", inicio: periodo.inicio, fim: periodo.fim }
      : { tipo: "indisponivel" },
  };
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

function ehPeriodo(valor: unknown): valor is PeriodoIso {
  return ehObjeto(valor) && typeof valor["inicio"] === "string" && typeof valor["fim"] === "string";
}

/** Confere o formato do que o backend devolveu antes de montar cartões e tabelas. */
export function lerRespostaAoVivo(valor: unknown): RespostaAoVivo | null {
  if (!ehObjeto(valor) || valor["modo"] !== "ao_vivo") return null;
  const intencao = INTENCOES_AO_VIVO.find((item) => item === valor["intencao"]);
  const resultado = valor["resultado"];
  if (!intencao || !ehPeriodo(valor["periodo"]) || !ehObjeto(resultado)) return null;
  if (typeof valor["texto"] !== "string" || typeof valor["quantidade_registros"] !== "number") {
    return null;
  }
  if (
    !Array.isArray(resultado["contas"]) ||
    !Array.isArray(resultado["transacoes"]) ||
    !Array.isArray(resultado["categorias"]) ||
    !Array.isArray(resultado["avisos"]) ||
    !ehPeriodo(resultado["janela"])
  ) {
    return null;
  }
  return valor as unknown as RespostaAoVivo;
}
