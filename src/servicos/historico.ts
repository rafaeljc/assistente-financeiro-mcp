// Histórico no armazenamento local: só perguntas, respostas em texto e a etiqueta do modo.
// Nunca dados brutos. Ao reabrir, respostas locais são recalculadas a partir da amostra;
// respostas ao vivo voltam só como texto (uma nova consulta só acontece se o usuário pedir).

export interface MensagemGuardada {
  pergunta: string;
  resposta: string;
  modo?: "ao_vivo" | "local";
  aviso?: string;
  detalhe?: string;
}

const CHAVE_VISITANTE = "assistente-financeiro:visitante";

/** Identificador aleatório do navegador, sem relação com dados financeiros. */
export function idDoVisitante(): string {
  const novo = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    const guardado = window.localStorage.getItem(CHAVE_VISITANTE);
    if (guardado && /^[A-Za-z0-9_-]{1,64}$/.test(guardado)) return guardado;
    const id = novo();
    window.localStorage.setItem(CHAVE_VISITANTE, id);
    return id;
  } catch {
    return novo();
  }
}

export interface Conversa {
  id: string;
  titulo: string;
  criadaEm: string;
  mensagens: MensagemGuardada[];
}

const CHAVE = "assistente-financeiro:conversas";

export type Leitura = { conversas: Conversa[]; problema: "corrompido" | "indisponivel" | null };

function ehConversa(valor: unknown): valor is Conversa {
  if (typeof valor !== "object" || valor === null) return false;
  const v = valor as Record<string, unknown>;
  return (
    typeof v["id"] === "string" &&
    typeof v["titulo"] === "string" &&
    typeof v["criadaEm"] === "string" &&
    Array.isArray(v["mensagens"]) &&
    v["mensagens"].every(
      (m: unknown) =>
        typeof m === "object" &&
        m !== null &&
        typeof (m as Record<string, unknown>)["pergunta"] === "string" &&
        typeof (m as Record<string, unknown>)["resposta"] === "string" &&
        ["ao_vivo", "local", undefined].includes(
          (m as Record<string, unknown>)["modo"] as string | undefined,
        ) &&
        ["string", "undefined"].includes(typeof (m as Record<string, unknown>)["aviso"]) &&
        ["string", "undefined"].includes(typeof (m as Record<string, unknown>)["detalhe"]),
    )
  );
}

export function lerConversas(): Leitura {
  let bruto: string | null;
  try {
    bruto = window.localStorage.getItem(CHAVE);
  } catch {
    return { conversas: [], problema: "indisponivel" };
  }
  if (bruto === null) return { conversas: [], problema: null };
  try {
    const dados: unknown = JSON.parse(bruto);
    if (!Array.isArray(dados) || !dados.every(ehConversa)) throw new Error("formato");
    return { conversas: dados, problema: null };
  } catch {
    return { conversas: [], problema: "corrompido" };
  }
}

/** Devolve false quando o navegador recusa a gravação (armazenamento cheio ou bloqueado). */
export function salvarConversas(conversas: Conversa[]): boolean {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(conversas));
    return true;
  } catch {
    return false;
  }
}
