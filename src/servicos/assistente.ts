// Ponto de entrada da interface: tenta o modo ao vivo e, se ele falhar, responde pela amostra local.
import { MENSAGENS_FALLBACK, paraInterpretacao } from "./ao-vivo";
import type { FonteDados } from "./fonte-dados";
import { ErroAoVivo, type FonteRemota } from "./fonte-remota";
import { formatarData, formatarPeriodo, plural } from "./formatacao";
import { responder, responderInterpretado, type Resposta } from "./responder";

export type Modo = "ao_vivo" | "local";

export const ROTULO_MODO: Record<Modo, string> = {
  ao_vivo: "Plaid Sandbox ao vivo",
  local: "Demonstração local",
};

export interface Atendimento {
  modo: Modo;
  resposta: Resposta;
  /** Por que a resposta veio da amostra local. */
  aviso?: string;
  /** Período e quantidade de registros da consulta ao vivo. */
  detalhe?: string;
}

/** Depois de um 429, só o local até o horário informado pelo backend. */
let bloqueadoAte = 0;

export function reiniciarBloqueio(): void {
  bloqueadoAte = 0;
}

export async function atender(
  pergunta: string,
  local: FonteDados,
  remota: FonteRemota | null,
  agora: () => number = Date.now,
): Promise<Atendimento> {
  if (!remota) return { modo: "local", resposta: await responder(pergunta, local) };
  if (agora() < bloqueadoAte) {
    return { modo: "local", resposta: await responder(pergunta, local), aviso: MENSAGENS_FALLBACK.limite };
  }

  try {
    const r = await remota.perguntar(pergunta);
    const calculada = await responderInterpretado(
      paraInterpretacao(r.intencao, r.periodo, r.resultado),
      remota,
      { origem: "ao_vivo", inicio: r.resultado.janela.inicio, fim: r.resultado.janela.fim },
    );
    const registros = plural(r.quantidade_registros, "registro", "registros");
    const detalhe =
      r.endpoint === null
        ? undefined
        : r.endpoint === "/accounts/get"
          ? `Consulta de ${formatarData(r.periodo.fim)} · ${registros}`
          : `Período: ${formatarPeriodo(r.periodo.inicio, r.periodo.fim)} · ${registros}`;
    return {
      modo: "ao_vivo",
      resposta: {
        ...calculada,
        texto: r.texto,
        blocos: [
          ...calculada.blocos,
          ...r.resultado.avisos.map((texto) => ({ tipo: "nota" as const, texto: String(texto) })),
        ],
      },
      ...(detalhe ? { detalhe } : {}),
    };
  } catch (erro) {
    const motivo = erro instanceof ErroAoVivo ? erro.motivo : "ia_indisponivel";
    if (erro instanceof ErroAoVivo && motivo === "limite") {
      const quando = erro.tentarDepoisEm ? Date.parse(erro.tentarDepoisEm) : Number.NaN;
      bloqueadoAte = Number.isNaN(quando) ? agora() + 60_000 : quando;
    }
    return { modo: "local", resposta: await responder(pergunta, local), aviso: MENSAGENS_FALLBACK[motivo] };
  }
}
