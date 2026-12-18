// Fonte de dados do modo ao vivo. Fala só com o backend do aplicativo, nunca com a Plaid.
import { lerRespostaAoVivo, MOTIVOS, type Motivo, type RespostaAoVivo } from "./ao-vivo";
import { ErroFonteDados, type Conta, type FonteDados, type Transacao } from "./fonte-dados";

const CAMINHO = "/api/assistente";
export const TEMPO_LIMITE_MS = 20_000;

export class ErroAoVivo extends Error {
  constructor(
    readonly motivo: Motivo,
    readonly tentarDepoisEm: string | null = null,
  ) {
    super(motivo);
    this.name = "ErroAoVivo";
  }
}

type Buscar = (url: string, opcoes: RequestInit) => Promise<Response>;

export class FonteRemota implements FonteDados {
  private ultima: RespostaAoVivo | null = null;

  constructor(
    private readonly visitanteId: string,
    private readonly buscar: Buscar = (url, opcoes) => fetch(url, opcoes),
  ) {}

  /** Envia a pergunta ao backend. Falhas viram um `motivo`; nunca há detalhe técnico. */
  async perguntar(pergunta: string): Promise<RespostaAoVivo> {
    this.ultima = null;
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
    let resposta: Response;
    let corpo: unknown = null;
    try {
      resposta = await this.buscar(CAMINHO, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta, visitante_id: this.visitanteId }),
        signal: controle.signal,
      });
      corpo = await resposta.json().catch(() => null);
    } catch {
      throw new ErroAoVivo("ia_indisponivel");
    } finally {
      clearTimeout(relogio);
    }

    if (!resposta.ok) {
      const dados = typeof corpo === "object" && corpo !== null ? (corpo as Record<string, unknown>) : {};
      const motivo = MOTIVOS.find((item) => item === dados["motivo"]) ?? "ia_indisponivel";
      const quando = dados["tentar_depois_em"];
      throw new ErroAoVivo(
        resposta.status === 429 ? "limite" : motivo,
        typeof quando === "string" ? quando : null,
      );
    }
    const lida = lerRespostaAoVivo(corpo);
    if (!lida) throw new ErroAoVivo("ia_indisponivel");
    this.ultima = lida;
    return lida;
  }

  private dados(): RespostaAoVivo {
    if (!this.ultima) throw new ErroFonteDados("Nenhuma consulta ao vivo foi feita.");
    return this.ultima;
  }

  async obterContas(): Promise<Conta[]> {
    return this.dados().resultado.contas;
  }

  async obterTransacoes(): Promise<Transacao[]> {
    return this.dados().resultado.transacoes;
  }
}
