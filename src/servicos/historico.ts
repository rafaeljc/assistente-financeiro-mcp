// Histórico no armazenamento local: só perguntas e respostas em texto, nunca dados brutos.
// Ao reabrir uma conversa, as respostas são recalculadas a partir da amostra.

export interface MensagemGuardada {
  pergunta: string;
  resposta: string;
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
        typeof (m as Record<string, unknown>)["resposta"] === "string",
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
