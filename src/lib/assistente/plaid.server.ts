// Cliente somente leitura da Plaid Sandbox. Os segredos ficam aqui no servidor e nunca saem dele.
import {
  ENDPOINT_CONTAS,
  ENDPOINT_TRANSACOES,
  type EndpointPlaid,
  type Motivo,
} from "@/servicos/ao-vivo";
import type { Conta, Transacao } from "@/servicos/fonte-dados";
import { normalizar } from "@/servicos/interpretador";

export const PLAID_HOST = "https://sandbox.plaid.com";
const ENDPOINTS_PERMITIDOS: readonly string[] = [ENDPOINT_CONTAS, ENDPOINT_TRANSACOES];

const TEMPO_LIMITE_MS = 10_000;
const ESPERA_PREPARO_MS = 2_000;
const TENTATIVAS_PREPARO = 3;
const TENTATIVAS_REDE = 2;
const TAMANHO_PAGINA = 100;
const MAXIMO_PAGINAS = 20;
const SEM_NOVA_TENTATIVA = ["INVALID_API_KEYS", "INVALID_ACCESS_TOKEN", "ITEM_LOGIN_REQUIRED"];

export class ErroPlaid extends Error {
  constructor(
    readonly motivo: Extract<Motivo, `plaid_${string}`>,
    /** Código curto para o log; nunca contém segredo, identificador nem corpo da resposta. */
    readonly codigo: string,
  ) {
    super(codigo);
    this.name = "ErroPlaid";
  }
}

export interface Credenciais {
  clientId: string;
  secret: string;
  accessToken: string;
}

/** Segredo ausente vira `plaid_configuracao`, sem dizer qual falta. */
export function lerCredenciais(env: Record<string, string | undefined>): Credenciais {
  const clientId = env["PLAID_CLIENT_ID"];
  const secret = env["PLAID_SECRET"];
  const accessToken = env["PLAID_ACCESS_TOKEN"];
  if (!clientId || !secret || !accessToken) {
    throw new ErroPlaid("plaid_configuracao", "SEGREDO_AUSENTE");
  }
  return { clientId, secret, accessToken };
}

/** Bloqueia qualquer caminho ou host fora da lista antes de chamar. */
export function urlPermitida(caminho: string): string {
  if (!ENDPOINTS_PERMITIDOS.includes(caminho)) {
    throw new ErroPlaid("plaid_configuracao", "ENDPOINT_BLOQUEADO");
  }
  const url = new URL(caminho, PLAID_HOST);
  if (url.origin !== PLAID_HOST || url.pathname !== caminho) {
    throw new ErroPlaid("plaid_configuracao", "ENDPOINT_BLOQUEADO");
  }
  return url.toString();
}

export interface Dependencias {
  buscar: (url: string, opcoes: RequestInit) => Promise<Response>;
  esperar: (ms: number) => Promise<void>;
}

const DEPENDENCIAS: Dependencias = {
  buscar: (url, opcoes) => fetch(url, opcoes),
  esperar: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

function codigoSeguro(valor: unknown, reserva: string): string {
  return typeof valor === "string" && /^[A-Z0-9_]{1,48}$/.test(valor) ? valor : reserva;
}

export async function chamarPlaid(
  caminho: EndpointPlaid,
  corpo: Record<string, unknown>,
  credenciais: Credenciais,
  deps: Dependencias = DEPENDENCIAS,
): Promise<Record<string, unknown>> {
  const url = urlPermitida(caminho);
  let falhasRede = 0;
  let falhasPreparo = 0;
  for (;;) {
    let resposta: Response;
    try {
      resposta = await deps.buscar(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "PLAID-CLIENT-ID": credenciais.clientId,
          "PLAID-SECRET": credenciais.secret,
        },
        body: JSON.stringify({ ...corpo, access_token: credenciais.accessToken }),
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      });
    } catch {
      falhasRede += 1;
      if (falhasRede >= TENTATIVAS_REDE) throw new ErroPlaid("plaid_indisponivel", "REDE");
      continue;
    }

    let dados: unknown = null;
    try {
      dados = await resposta.json();
    } catch {
      dados = null;
    }
    if (resposta.ok) {
      if (!ehObjeto(dados)) throw new ErroPlaid("plaid_indisponivel", "RESPOSTA_INVALIDA");
      return dados;
    }

    const codigo = codigoSeguro(ehObjeto(dados) ? dados["error_code"] : null, `HTTP_${resposta.status}`);
    if (codigo === "PRODUCT_NOT_READY") {
      falhasPreparo += 1;
      if (falhasPreparo >= TENTATIVAS_PREPARO) throw new ErroPlaid("plaid_preparando", codigo);
      await deps.esperar(ESPERA_PREPARO_MS);
      continue;
    }
    if (SEM_NOVA_TENTATIVA.includes(codigo)) throw new ErroPlaid("plaid_configuracao", codigo);
    if (resposta.status >= 500) {
      falhasRede += 1;
      if (falhasRede >= TENTATIVAS_REDE) throw new ErroPlaid("plaid_indisponivel", codigo);
      continue;
    }
    throw new ErroPlaid("plaid_configuracao", codigo);
  }
}

function numeroOuNulo(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor.length > 0 ? valor : null;
}

export interface ContasNormalizadas {
  contas: Conta[];
  /** Fica só no servidor: liga o identificador da Plaid ao id curto devolvido ao navegador. */
  idCurto: Map<string, string>;
}

/** Troca os identificadores da Plaid por ids curtos (`conta-checking`) e mantém só os campos permitidos. */
export function normalizarContas(brutas: unknown): ContasNormalizadas {
  const contas: Conta[] = [];
  const idCurto = new Map<string, string>();
  const usados = new Set<string>();
  for (const bruta of Array.isArray(brutas) ? brutas : []) {
    if (!ehObjeto(bruta)) continue;
    const nome = textoOuNulo(bruta["name"]) ?? textoOuNulo(bruta["official_name"]) ?? "Conta";
    const partes = normalizar(nome).filter((parte) => parte !== "plaid");
    const base = `conta-${partes.join("-") || "sem-nome"}`;
    let id = base;
    for (let n = 2; usados.has(id); n += 1) id = `${base}-${n}`;
    usados.add(id);
    if (typeof bruta["account_id"] === "string") idCurto.set(bruta["account_id"], id);
    const saldos = ehObjeto(bruta["balances"]) ? bruta["balances"] : {};
    contas.push({
      id,
      nome,
      tipo: textoOuNulo(bruta["type"]) ?? "",
      subtipo: textoOuNulo(bruta["subtype"]),
      saldo_atual: numeroOuNulo(saldos["current"]),
      disponivel: numeroOuNulo(saldos["available"]),
      limite: numeroOuNulo(saldos["limit"]),
      moeda: textoOuNulo(saldos["iso_currency_code"]),
    });
  }
  return { contas, idCurto };
}

/** Da mais recente para a mais antiga, com ids `tx-001`, `tx-002`… */
export function normalizarTransacoes(brutas: unknown[], idCurto: Map<string, string>): Transacao[] {
  const lista: Array<Omit<Transacao, "id">> = [];
  for (const bruta of brutas) {
    if (!ehObjeto(bruta)) continue;
    const data = textoOuNulo(bruta["date"]);
    const valor = numeroOuNulo(bruta["amount"]);
    if (!data || valor === null) continue;
    const categoria = ehObjeto(bruta["personal_finance_category"])
      ? textoOuNulo(bruta["personal_finance_category"]["primary"])
      : null;
    lista.push({
      data,
      descricao: textoOuNulo(bruta["merchant_name"]) ?? textoOuNulo(bruta["name"]) ?? "",
      valor,
      categoria: categoria ?? "",
      conta: (typeof bruta["account_id"] === "string" && idCurto.get(bruta["account_id"])) || "",
      pending: bruta["pending"] === true,
    });
  }
  return lista
    .map((transacao, indice) => ({ transacao, indice }))
    .sort((a, b) =>
      a.transacao.data === b.transacao.data
        ? a.indice - b.indice
        : a.transacao.data < b.transacao.data
          ? 1
          : -1,
    )
    .map(({ transacao }, indice) => ({ id: `tx-${String(indice + 1).padStart(3, "0")}`, ...transacao }));
}

export async function buscarContas(credenciais: Credenciais, deps?: Dependencias): Promise<Conta[]> {
  const dados = await chamarPlaid(ENDPOINT_CONTAS, {}, credenciais, deps);
  return normalizarContas(dados["accounts"]).contas;
}

/** Pagina com `count` = 100 e `offset` crescente até reunir `total_transactions`. */
export async function buscarTransacoes(
  inicio: string,
  fim: string,
  credenciais: Credenciais,
  deps?: Dependencias,
): Promise<{ contas: Conta[]; transacoes: Transacao[] }> {
  const brutas: unknown[] = [];
  let contas: ContasNormalizadas = { contas: [], idCurto: new Map() };
  for (let pagina = 0; pagina < MAXIMO_PAGINAS; pagina += 1) {
    const dados = await chamarPlaid(
      ENDPOINT_TRANSACOES,
      { start_date: inicio, end_date: fim, options: { count: TAMANHO_PAGINA, offset: brutas.length } },
      credenciais,
      deps,
    );
    if (pagina === 0) contas = normalizarContas(dados["accounts"]);
    const lote = Array.isArray(dados["transactions"]) ? dados["transactions"] : [];
    brutas.push(...lote);
    const total = numeroOuNulo(dados["total_transactions"]) ?? brutas.length;
    if (brutas.length >= total) break;
    // Nunca devolver um conjunto incompleto como se fosse a consulta inteira.
    if (lote.length === 0 || pagina === MAXIMO_PAGINAS - 1) {
      throw new ErroPlaid("plaid_indisponivel", "PAGINACAO_INCOMPLETA");
    }
  }
  return { contas: contas.contas, transacoes: normalizarTransacoes(brutas, contas.idCurto) };
}
