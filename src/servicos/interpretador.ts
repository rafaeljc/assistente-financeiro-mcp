import { DATA_REFERENCIA, FIM_PERIODO, INICIO_PERIODO } from "./referencia";

export type Intencao =
  | "nao_suportada"
  | "conversao"
  | "separacao"
  | "saldos"
  | "ultimas"
  | "gastos"
  | "resumo"
  | "lista"
  | "contas"
  | "nao_entendida";

export type Periodo =
  | { tipo: "intervalo"; inicio: string; fim: string }
  | { tipo: "indisponivel" };

export interface Interpretacao {
  intencao: Intencao;
  categorias: string[];
  periodo: Periodo;
  contaId: string | null;
}

/** Minúsculas, sem acentos, só letras e algarismos. */
export function normalizar(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Plural e flexões simples: conta/contas, transacao/transacoes, viagem/viagens. */
function variantes(palavra: string): string[] {
  const lista = [palavra, `${palavra}s`];
  if (palavra.endsWith("oes")) lista.push(`${palavra.slice(0, -3)}ao`);
  else if (palavra.endsWith("s") && palavra.length > 4) lista.push(palavra.slice(0, -1));
  if (palavra.endsWith("ao")) lista.push(`${palavra.slice(0, -2)}oes`);
  if (palavra.endsWith("m")) lista.push(`${palavra.slice(0, -1)}ns`);
  return lista;
}

/** Compara palavras inteiras; uma chave com espaço exige as palavras em sequência. */
function tem(tokens: string[], chave: string): boolean {
  const partes = chave.split(" ").map(variantes);
  for (let i = 0; i + partes.length <= tokens.length; i += 1) {
    if (partes.every((opcoes, j) => opcoes.includes(tokens[i + j] ?? ""))) return true;
  }
  return false;
}

function temAlguma(tokens: string[], chaves: string[]): boolean {
  return chaves.some((chave) => tem(tokens, chave));
}

const INTENCOES: Array<{ intencao: Intencao; chaves: string[] }> = [
  {
    intencao: "nao_suportada",
    chaves: ["pix", "transferir", "transfira", "pagar", "pague", "boleto", "contratar", "investir", "sacar"],
  },
  { intencao: "conversao", chaves: ["reais", "em real", "converter", "cotacao"] },
  { intencao: "separacao", chaves: ["divida", "devo", "limite", "separar"] },
  { intencao: "saldos", chaves: ["saldo"] },
  { intencao: "ultimas", chaves: ["ultimas", "recentes"] },
  { intencao: "gastos", chaves: ["gastei", "gasto", "gastos"] },
  { intencao: "resumo", chaves: ["resumo", "resumir", "movimentacoes", "categorias"] },
  { intencao: "lista", chaves: ["transacoes", "extrato", "lancamentos"] },
  { intencao: "contas", chaves: ["conta", "contas"] },
];

const CATEGORIAS: Array<{ categoria: string; chaves: string[] }> = [
  { categoria: "FOOD_AND_DRINK", chaves: ["alimentacao", "comida", "restaurante", "lanche", "cafe"] },
  { categoria: "TRANSPORTATION", chaves: ["transporte", "uber", "corrida", "taxi"] },
  { categoria: "TRAVEL", chaves: ["viagem", "passagem", "voo"] },
  { categoria: "RENT_AND_UTILITIES", chaves: ["moradia", "internet", "casa", "servicos"] },
  { categoria: "GENERAL_MERCHANDISE", chaves: ["compras", "loja", "presentes"] },
  { categoria: "PERSONAL_CARE", chaves: ["academia", "cuidados", "saude"] },
];

// Business vem antes de cartão: "business credit card" contém "credit card".
const CONTAS: Array<{ contaId: string; chaves: string[] }> = [
  { contaId: "conta-business-credit-card", chaves: ["business", "empresarial"] },
  { contaId: "conta-credit-card", chaves: ["cartao", "credit card"] },
  { contaId: "conta-checking", chaves: ["corrente", "checking"] },
  { contaId: "conta-saving", chaves: ["poupanca", "saving"] },
];

const MESES_FORA = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto"];

const MESES: Array<{ chaves: string[]; inicio: string; fim: string }> = [
  { chaves: ["este mes", "dezembro"], inicio: "2026-12-01", fim: "2026-12-14" },
  { chaves: ["mes passado", "novembro"], inicio: "2026-11-01", fim: "2026-11-30" },
  { chaves: ["outubro"], inicio: "2026-10-01", fim: "2026-10-31" },
  { chaves: ["setembro"], inicio: "2026-09-16", fim: "2026-09-30" },
];

const ANO_REFERENCIA = DATA_REFERENCIA.slice(0, 4);

/** Os N dias até a data de referência, contando a própria data como dia 1. */
export function inicioDosUltimosDias(dias: number): string {
  const [ano = 0, mes = 1, dia = 1] = DATA_REFERENCIA.split("-").map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia - (dias - 1)));
  return data.toISOString().slice(0, 10);
}

function interpretarPeriodo(tokens: string[]): Periodo {
  for (let i = 0; i + 2 < tokens.length; i += 1) {
    const [a = "", n = "", d = ""] = tokens.slice(i, i + 3);
    if ((a === "ultimos" || a === "ultimo") && /^\d+$/.test(n) && (d === "dias" || d === "dia")) {
      const dias = Number(n);
      if (dias < 1 || dias > 90) return { tipo: "indisponivel" };
      return { tipo: "intervalo", inicio: inicioDosUltimosDias(dias), fim: FIM_PERIODO };
    }
  }

  const anos = tokens.filter((t) => /^(19|20)\d\d$/.test(t));
  if (tem(tokens, "ano passado") || temAlguma(tokens, MESES_FORA)) return { tipo: "indisponivel" };
  if (anos.some((ano) => ano !== ANO_REFERENCIA)) return { tipo: "indisponivel" };

  const mes = MESES.find((item) => temAlguma(tokens, item.chaves));
  if (mes) return { tipo: "intervalo", inicio: mes.inicio, fim: mes.fim };

  // O ano de referência sozinho pede o ano inteiro, que a amostra não cobre.
  if (anos.length > 0) return { tipo: "indisponivel" };

  return { tipo: "intervalo", inicio: INICIO_PERIODO, fim: FIM_PERIODO };
}

export function interpretar(pergunta: string): Interpretacao {
  const tokens = normalizar(pergunta);
  const intencao =
    INTENCOES.find((item) => temAlguma(tokens, item.chaves))?.intencao ?? "nao_entendida";
  return {
    intencao,
    categorias: CATEGORIAS.filter((c) => temAlguma(tokens, c.chaves)).map((c) => c.categoria),
    periodo: interpretarPeriodo(tokens),
    contaId: CONTAS.find((c) => temAlguma(tokens, c.chaves))?.contaId ?? null,
  };
}
