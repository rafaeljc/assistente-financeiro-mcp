export const NAO_INFORMADO = "Não informado";

/** Converte um valor decimal da fonte em centavos inteiros. */
export function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

/** "US$ 1.234,56". Sempre em dólar, sem conversão. */
export function formatarDolar(centavos: number): string {
  const absoluto = Math.abs(centavos);
  const inteiros = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fracao = (absoluto % 100).toString().padStart(2, "0");
  return `${centavos < 0 ? "-" : ""}US$ ${inteiros},${fracao}`;
}

export function formatarDolarOuAusente(centavos: number | null): string {
  return centavos === null ? NAO_INFORMADO : formatarDolar(centavos);
}

/** Convenção da Plaid: positivo é saída, negativo é entrada. */
export function formatarMovimento(centavos: number): string {
  return `${formatarDolar(Math.abs(centavos))} (${centavos < 0 ? "entrada" : "saída"})`;
}

/** aaaa-mm-dd -> dd/mm/aaaa */
export function formatarData(iso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!partes) return NAO_INFORMADO;
  return `${partes[3]}/${partes[2]}/${partes[1]}`;
}

export function formatarPeriodo(inicio: string, fim: string): string {
  return `${formatarData(inicio)} a ${formatarData(fim)}`;
}

const ROTULOS_CATEGORIA: Record<string, string> = {
  FOOD_AND_DRINK: "Alimentação",
  TRANSPORTATION: "Transporte",
  TRAVEL: "Viagens",
  RENT_AND_UTILITIES: "Moradia e serviços",
  GENERAL_MERCHANDISE: "Compras em geral",
  PERSONAL_CARE: "Cuidados pessoais",
  LOAN_PAYMENTS: "Pagamento de cartão e empréstimos",
  TRANSFER_IN: "Transferência recebida",
  TRANSFER_OUT: "Transferência enviada",
  INCOME: "Renda",
};

/** Categoria desconhecida aparece com o código bruto da fonte. */
export function rotuloCategoria(codigo: string): string {
  if (!codigo) return NAO_INFORMADO;
  return ROTULOS_CATEGORIA[codigo] ?? codigo;
}

const ROTULOS_TIPO: Record<string, string> = {
  depository: "Conta de depósito",
  credit: "Crédito",
  loan: "Empréstimo",
  investment: "Investimento",
};

const ROTULOS_SUBTIPO: Record<string, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  "credit card": "Cartão de crédito",
};

export function rotuloTipo(tipo: string): string {
  if (!tipo) return NAO_INFORMADO;
  return ROTULOS_TIPO[tipo] ?? tipo;
}

export function rotuloSubtipo(subtipo: string | null): string {
  if (!subtipo) return NAO_INFORMADO;
  return ROTULOS_SUBTIPO[subtipo] ?? subtipo;
}

export function plural(quantidade: number, singular: string, pluralTexto: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : pluralTexto}`;
}
