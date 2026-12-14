import { describe, expect, it } from "vitest";

import amostra from "@/data/amostra-plaid-sandbox.json";
import { filtrar, gastoDaCategoria, ordenarPorDataDesc, resumir, separar } from "@/servicos/calculos";
import { ErroFonteDados } from "@/servicos/fonte-dados";
import { FonteLocal } from "@/servicos/fonte-local";
import { emCentavos, formatarData, formatarDolar, formatarMovimento, rotuloCategoria } from "@/servicos/formatacao";
import { interpretar } from "@/servicos/interpretador";
import { responder, type Bloco } from "@/servicos/responder";

const fonte = new FonteLocal();
const usd = formatarDolar;

function tabela(blocos: Bloco[], indice = 0) {
  const t = blocos.filter((b) => b.tipo === "tabela")[indice];
  if (!t || t.tipo !== "tabela") throw new Error("sem tabela");
  return t.linhas.map((linha) => linha.map((celula) => celula.texto));
}

describe("formatação", () => {
  it("mantém dólar no formato brasileiro e datas em dd/mm/aaaa", () => {
    expect(usd(123456)).toBe("US$ 1.234,56");
    expect(formatarData("2026-12-14")).toBe("14/12/2026");
    expect(formatarMovimento(1200)).toBe("US$ 12,00 (saída)");
    expect(formatarMovimento(-50000)).toBe("US$ 500,00 (entrada)");
    expect(rotuloCategoria("INCOME")).toBe("Renda");
    expect(rotuloCategoria("ENTERTAINMENT")).toBe("ENTERTAINMENT");
  });
});

describe("valores esperados da amostra", () => {
  it("resumo: totais, consumo e pagamentos que não são consumo", async () => {
    const r = resumir(await fonte.obterTransacoes());
    expect([r.registros, r.pendentes]).toEqual([20, 0]);
    expect(r.saidas).toEqual({ centavos: 466026, registros: 17 });
    expect(r.entradas).toEqual({ centavos: 50844, registros: 3 });
    expect(r.consumo).toEqual({ centavos: 253176, registros: 14 });
    expect(r.saidasNaoConsumo).toEqual([{ categoria: "LOAN_PAYMENTS", centavos: 212850, registros: 3 }]);
    const porCat = Object.fromEntries(r.consumoPorCategoria.map((x) => [x.categoria, [x.registros, x.centavos]]));
    expect(porCat).toEqual({
      FOOD_AND_DRINK: [3, 51633],
      GENERAL_MERCHANDISE: [3, 26820],
      PERSONAL_CARE: [3, 23550],
      RENT_AND_UTILITIES: [2, 100000],
      TRANSPORTATION: [2, 1173],
      TRAVEL: [1, 50000],
    });
    const entradas = Object.fromEntries(r.entradasPorCategoria.map((x) => [x.categoria, [x.registros, x.centavos]]));
    expect(entradas).toEqual({ TRAVEL: [1, 50000], TRANSFER_IN: [2, 844] });
    // o campo resumo do arquivo serve só para conferência
    expect(r.saidas.centavos).toBe(emCentavos(amostra.resumo.total_saidas));
    expect(r.entradas.centavos).toBe(emCentavos(amostra.resumo.total_entradas));
  });

  it("pendentes ficam fora dos totais confirmados", async () => {
    const ts = await fonte.obterTransacoes();
    const r = resumir(ts.map((t) => (t.id === "tx-005" ? { ...t, pending: true } : t)));
    expect(r.pendentes).toBe(1);
    expect(r.saidas).toEqual({ centavos: 464826, registros: 16 });
    expect(r.saidasPendentes).toEqual({ centavos: 1200, registros: 1 });
  });

  it("disponível, dívidas e limites separados; crédito não usado nunca calculado", async () => {
    const s = separar(await fonte.obterContas());
    expect(s.disponivelCentavos).toBe(30000);
    expect(s.dividasCentavos).toBe(543000);
    expect(s.limitesCentavos).toBe(1200000);
    expect(s.credito.map((x) => x.naoUsadoCentavos)).toEqual([null, 498000]);
  });

  it("gasto de categoria conta só saídas confirmadas", async () => {
    const ts = await fonte.obterTransacoes();
    expect(gastoDaCategoria(ts, "FOOD_AND_DRINK").gasto).toEqual({ centavos: 51633, registros: 3 });
    const viagens = gastoDaCategoria(ts, "TRAVEL");
    expect(viagens.gasto).toEqual({ centavos: 50000, registros: 1 });
    expect(viagens.entradas).toEqual({ centavos: 50000, registros: 1 });
  });

  it("ordena por data decrescente mantendo a ordem do arquivo no empate", async () => {
    const ordenadas = ordenarPorDataDesc(await fonte.obterTransacoes());
    expect(ordenadas.slice(0, 5).map((t) => t.id)).toEqual(["tx-001", "tx-002", "tx-003", "tx-004", "tx-005"]);
    const cartaoNov = filtrar(ordenadas, { inicio: "2026-11-01", fim: "2026-11-30", contaId: "conta-credit-card" });
    expect(cartaoNov.map((t) => t.id)).toEqual(["tx-009", "tx-011", "tx-012", "tx-013", "tx-015"]);
  });
});

describe("interpretador", () => {
  const intencao = (p: string) => interpretar(p).intencao;

  it("segue a ordem das palavras-chave", () => {
    expect(intencao("Mostrar minhas contas")).toBe("contas");
    expect(intencao("Consultar meus saldos")).toBe("saldos");
    expect(intencao("Ver minhas últimas transações")).toBe("ultimas");
    expect(intencao("Quanto gastei com alimentação?")).toBe("gastos");
    expect(intencao("Resumir minhas movimentações")).toBe("resumo");
    expect(intencao("Transações do cartão em novembro")).toBe("lista");
    expect(intencao("Quero pagar um boleto")).toBe("nao_suportada");
    expect(intencao("Qual meu saldo em reais?")).toBe("conversao");
    expect(intencao("Quanto eu devo?")).toBe("separacao");
    expect(intencao("Qual a previsão do tempo?")).toBe("nao_entendida");
  });

  it("compara palavras inteiras, aceitando plural e flexões simples", () => {
    expect(intencao("quanto paguei no extrato")).toBe("lista");
    expect(intencao("houve devolucao nos lancamentos")).toBe("lista");
    expect(intencao("quero contar algo")).toBe("nao_entendida");
    expect(interpretar("gastos na cafeteria").categorias).toEqual([]);
    expect(intencao("ver transacao")).toBe("lista");
    expect(interpretar("gastos com viagens e cafés").categorias).toEqual(["FOOD_AND_DRINK", "TRAVEL"]);
  });

  it("períodos relativos a 14/12/2026", () => {
    const periodo = (p: string) => interpretar(p).periodo;
    expect(periodo("extrato dos últimos 7 dias")).toEqual({ tipo: "intervalo", inicio: "2026-12-08", fim: "2026-12-14" });
    expect(periodo("extrato dos últimos 90 dias")).toEqual({ tipo: "intervalo", inicio: "2026-09-16", fim: "2026-12-14" });
    expect(periodo("extrato dos últimos 91 dias")).toEqual({ tipo: "indisponivel" });
    expect(periodo("extrato de setembro")).toEqual({ tipo: "intervalo", inicio: "2026-09-16", fim: "2026-09-30" });
    expect(periodo("extrato do mês passado")).toEqual({ tipo: "intervalo", inicio: "2026-11-01", fim: "2026-11-30" });
    expect(periodo("extrato")).toEqual({ tipo: "intervalo", inicio: "2026-09-16", fim: "2026-12-14" });
    expect(periodo("extrato de agosto")).toEqual({ tipo: "indisponivel" });
    expect(periodo("extrato de 2025")).toEqual({ tipo: "indisponivel" });
    expect(periodo("extrato do ano passado")).toEqual({ tipo: "indisponivel" });
  });

  it("testa business antes de cartão", () => {
    expect(interpretar("transações do business credit card").contaId).toBe("conta-business-credit-card");
    expect(interpretar("transações do cartão").contaId).toBe("conta-credit-card");
    expect(interpretar("extrato da poupança").contaId).toBe("conta-saving");
    expect(interpretar("extrato").contaId).toBeNull();
  });
});

describe("respostas", () => {
  it("saldos", async () => {
    const r = await responder("Consultar meus saldos", fonte);
    expect(tabela(r.blocos)).toEqual([
      ["Plaid Checking", "US$ 110,00", "US$ 100,00"],
      ["Plaid Saving", "US$ 210,00", "US$ 200,00"],
      ["Plaid Credit Card", "US$ 410,00 de dívida", "Não informado"],
      ["Plaid Business Credit Card", "US$ 5.020,00 de dívida", "US$ 4.980,00 de crédito não usado"],
    ]);
  });

  it("últimas transações", async () => {
    const linhas = tabela((await responder("Ver minhas últimas transações", fonte)).blocos);
    expect(linhas).toHaveLength(5);
    expect(linhas[3]?.[0]).toBe("United Airlines");
    expect(linhas[3]?.[4]).toBe("US$ 500,00 (entrada)");
  });

  it("gasto com alimentação e com várias categorias", async () => {
    const r = await responder("Quanto gastei com alimentação?", fonte);
    expect(r.texto).toContain("US$ 516,33 em 3 transações confirmadas, de 16/09/2026 a 14/12/2026");
    const varias = await responder("Quanto gastei com viagem e transporte?", fonte);
    expect(varias.texto.split("\n")).toEqual([
      "Transporte: US$ 11,73 em 2 transações confirmadas, de 16/09/2026 a 14/12/2026.",
      "Viagens: US$ 500,00 em 1 transação confirmada, de 16/09/2026 a 14/12/2026.",
    ]);
    expect(JSON.stringify(varias.blocos)).toContain("houve entrada de US$ 500,00");
  });

  it("resumo", async () => {
    const r = await responder("Resumir minhas movimentações", fonte);
    expect(r.texto).toBe(
      "Analisei 20 registros, 0 pendentes. Saídas US$ 4.660,26 (17); entradas US$ 508,44 (3); consumo US$ 2.531,76 (14).",
    );
    const texto = JSON.stringify(r.blocos);
    expect(texto).toContain("US$ 2.128,50");
    expect(texto).toContain("3 registros · não é consumo");
  });

  it("filtros: cartão em novembro, lista sem filtro e conjunto vazio", async () => {
    expect(tabela((await responder("Transações do cartão em novembro", fonte)).blocos)).toHaveLength(5);
    expect(tabela((await responder("Meu extrato", fonte)).blocos)).toHaveLength(20);
    const business = await responder("Transações do business", fonte);
    expect(business.blocos[0]?.tipo).toBe("vazio");
  });

  it("não inventa números quando não tem resposta", async () => {
    for (const pergunta of ["Faça um pix de 50", "Qual a previsão do tempo?", "Extrato de janeiro"]) {
      const r = await responder(pergunta, fonte);
      expect(r.sugestoes).toBe(true);
      expect(r.blocos).toEqual([]);
      expect(r.texto).not.toContain("US$");
    }
  });

  it("falha ao ler a amostra vira erro tratável", async () => {
    const quebrada = new FonteLocal(() => Promise.reject(new Error("x")));
    await expect(responder("saldos", quebrada)).rejects.toBeInstanceOf(ErroFonteDados);
  });
});
