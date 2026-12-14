import { ErroFonteDados, type Conta, type FonteDados, type Transacao } from "./fonte-dados";

type Carregador = () => Promise<unknown>;

const carregarAmostra: Carregador = async () => {
  const modulo = await import("@/data/amostra-plaid-sandbox.json");
  return modulo.default;
};

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

function numeroOuNulo(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor.length > 0 ? valor : null;
}

/** Lê a amostra local da Plaid Sandbox. O campo `resumo` do arquivo nunca é lido aqui. */
export class FonteLocal implements FonteDados {
  private dados: Promise<Record<string, unknown>> | null = null;

  constructor(private readonly carregar: Carregador = carregarAmostra) {}

  private async ler(): Promise<Record<string, unknown>> {
    if (!this.dados) {
      this.dados = this.carregar().then((bruto) => {
        if (!ehObjeto(bruto)) throw new ErroFonteDados("Amostra em formato inesperado.");
        return bruto;
      });
      this.dados.catch(() => {
        this.dados = null;
      });
    }
    try {
      return await this.dados;
    } catch (erro) {
      if (erro instanceof ErroFonteDados) throw erro;
      throw new ErroFonteDados("Não foi possível ler a amostra local.");
    }
  }

  async obterContas(): Promise<Conta[]> {
    const lista = (await this.ler())["contas"];
    if (!Array.isArray(lista)) throw new ErroFonteDados("A amostra não traz a lista de contas.");
    return lista.map((item: unknown) => {
      if (!ehObjeto(item) || typeof item["id"] !== "string") {
        throw new ErroFonteDados("Há uma conta em formato inesperado na amostra.");
      }
      return {
        id: item["id"],
        nome: textoOuNulo(item["nome"]) ?? item["id"],
        tipo: textoOuNulo(item["tipo"]) ?? "",
        subtipo: textoOuNulo(item["subtipo"]),
        saldo_atual: numeroOuNulo(item["saldo_atual"]),
        disponivel: numeroOuNulo(item["disponivel"]),
        limite: numeroOuNulo(item["limite"]),
        moeda: textoOuNulo(item["moeda"]),
      };
    });
  }

  async obterTransacoes(): Promise<Transacao[]> {
    const lista = (await this.ler())["transacoes"];
    if (!Array.isArray(lista)) {
      throw new ErroFonteDados("A amostra não traz a lista de transações.");
    }
    return lista.map((item: unknown) => {
      if (
        !ehObjeto(item) ||
        typeof item["id"] !== "string" ||
        typeof item["data"] !== "string" ||
        typeof item["valor"] !== "number"
      ) {
        throw new ErroFonteDados("Há uma transação em formato inesperado na amostra.");
      }
      return {
        id: item["id"],
        data: item["data"],
        descricao: textoOuNulo(item["descricao"]) ?? "",
        valor: item["valor"],
        categoria: textoOuNulo(item["categoria"]) ?? "",
        conta: textoOuNulo(item["conta"]) ?? "",
        pending: item["pending"] === true,
      };
    });
  }
}
