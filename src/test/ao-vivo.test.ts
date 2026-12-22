import { describe, expect, it, vi } from "vitest";

import amostra from "@/data/amostra-plaid-sandbox.json";
import { processarPergunta, validarPergunta, type DependenciasFluxo } from "@/lib/assistente/assistente.server";
import { hashDoIp, ipDoPedido } from "@/lib/assistente/limite.server";
import {
  buscarTransacoes,
  chamarPlaid,
  ErroPlaid,
  lerCredenciais,
  normalizarContas,
  urlPermitida,
} from "@/lib/assistente/plaid.server";
import {
  casarConta,
  numerosPermitidos,
  resolverPeriodo,
  textoConfere,
  validarInterpretacao,
} from "@/lib/assistente/regras.server";
import { MENSAGENS_FALLBACK } from "@/servicos/ao-vivo";
import { atender, reiniciarBloqueio } from "@/servicos/assistente";
import type { Conta, Transacao } from "@/servicos/fonte-dados";
import { FonteLocal } from "@/servicos/fonte-local";
import { FonteRemota } from "@/servicos/fonte-remota";

const contas = amostra.contas as Conta[];
const transacoes = amostra.transacoes as Transacao[];
const HOJE = "2026-12-14";
const cred = { clientId: "id", secret: "segredo", accessToken: "token-secreto" };
const semEspera = () => Promise.resolve();

function deps(ia: unknown, extra: Partial<DependenciasFluxo> = {}): DependenciasFluxo {
  return {
    hoje: HOJE,
    interpretar: async () => ia,
    redigir: async () => {
      throw new Error("sem IA");
    },
    buscarContas: async () => contas,
    buscarTransacoes: async () => ({ contas, transacoes }),
    registrar: () => {},
    ...extra,
  };
}

const base = { categoria: null, conta: null, periodo_inicio: null, periodo_fim: null, ultimos_dias: null };

describe("entrada", () => {
  it("aceita pergunta de 1 a 500 caracteres e ignora outros campos", () => {
    expect(validarPergunta({ pergunta: " saldo ", visitante_id: "abc", access_token: "x" })).toBe("saldo");
    expect(validarPergunta({ pergunta: "", visitante_id: "abc" })).toBeNull();
    expect(validarPergunta({ pergunta: "a".repeat(501), visitante_id: "abc" })).toBeNull();
    expect(validarPergunta({ pergunta: "saldo" })).toBeNull();
  });
});

describe("interpretação da IA", () => {
  it("valor fora das listas vira nao_entendida", () => {
    expect(validarInterpretacao({ ...base, intencao: "apagar_tudo" }).intencao).toBe("nao_entendida");
    expect(validarInterpretacao({ ...base, intencao: "gasto_categoria", categoria: "ENTERTAINMENT" }).intencao).toBe("nao_entendida");
    expect(validarInterpretacao({ ...base, intencao: "saldos", periodo_inicio: "ontem" }).intencao).toBe("nao_entendida");
    expect(validarInterpretacao({ ...base, intencao: "gasto_categoria", categoria: "TRAVEL" })).toMatchObject({
      intencao: "gasto_categoria",
      categoria: "TRAVEL",
    });
  });

  it("período padrão de 90 dias incluindo hoje; pedido maior recebe aviso", () => {
    const vazio = { inicio: null, fim: null, ultimosDias: null };
    expect(resolverPeriodo(vazio, HOJE).periodo).toEqual({ inicio: "2026-09-16", fim: HOJE });
    expect(resolverPeriodo({ ...vazio, ultimosDias: 7 }, HOJE).periodo.inicio).toBe("2026-12-08");
    const maior = resolverPeriodo({ ...vazio, ultimosDias: 200 }, HOJE);
    expect(maior.periodo).toEqual({ inicio: "2026-09-16", fim: HOJE });
    expect(maior.aviso).toContain("90 dias");
    expect(resolverPeriodo({ inicio: "2025-01-01", fim: "2025-01-31", ultimosDias: null }, HOJE).disponivel).toBe(false);
  });

  it("casa a conta pelo nome, com business antes de cartão", () => {
    expect(casarConta("cartão de crédito", contas)).toBe("conta-credit-card");
    expect(casarConta("business", contas)).toBe("conta-business-credit-card");
    expect(casarConta("conta corrente", contas)).toBe("conta-checking");
    expect(casarConta("poupança", contas)).toBe("conta-saving");
    expect(casarConta("carteira de bitcoin", contas)).toBeNull();
  });
});

describe("Plaid somente leitura", () => {
  it("bloqueia qualquer caminho fora de /accounts/get e /transactions/get", () => {
    expect(urlPermitida("/accounts/get")).toBe("https://sandbox.plaid.com/accounts/get");
    for (const caminho of ["/transactions/sync", "/item/remove", "//evil.com/accounts/get", "https://evil.com/accounts/get"]) {
      expect(() => urlPermitida(caminho)).toThrow(ErroPlaid);
    }
  });

  it("segredo ausente vira plaid_configuracao sem dizer qual falta", () => {
    try {
      lerCredenciais({ PLAID_CLIENT_ID: "a", PLAID_SECRET: "b" });
      throw new Error("deveria falhar");
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroPlaid);
      expect((erro as ErroPlaid).motivo).toBe("plaid_configuracao");
      expect((erro as ErroPlaid).codigo).not.toMatch(/TOKEN|CLIENT|SECRET/);
    }
  });

  it("credenciais nos cabeçalhos e access_token no corpo", async () => {
    const buscar = vi.fn(async () => Response.json({ accounts: [] }));
    await chamarPlaid("/accounts/get", {}, cred, { buscar, esperar: semEspera });
    const [url, opcoes] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sandbox.plaid.com/accounts/get");
    expect(opcoes.headers).toMatchObject({ "PLAID-CLIENT-ID": "id", "PLAID-SECRET": "segredo" });
    expect(JSON.parse(String(opcoes.body))).toEqual({ access_token: "token-secreto" });
  });

  it("tentativas: PRODUCT_NOT_READY 3, 5xx 2, credencial inválida nenhuma nova", async () => {
    const erro = (status: number, error_code: string) => vi.fn(async () => Response.json({ error_code }, { status }));
    const preparo = erro(400, "PRODUCT_NOT_READY");
    await expect(chamarPlaid("/transactions/get", {}, cred, { buscar: preparo, esperar: semEspera })).rejects.toMatchObject({ motivo: "plaid_preparando" });
    expect(preparo).toHaveBeenCalledTimes(3);
    const servidor = erro(500, "INTERNAL_SERVER_ERROR");
    await expect(chamarPlaid("/accounts/get", {}, cred, { buscar: servidor, esperar: semEspera })).rejects.toMatchObject({ motivo: "plaid_indisponivel" });
    expect(servidor).toHaveBeenCalledTimes(2);
    const token = erro(400, "INVALID_ACCESS_TOKEN");
    await expect(chamarPlaid("/accounts/get", {}, cred, { buscar: token, esperar: semEspera })).rejects.toMatchObject({ motivo: "plaid_configuracao" });
    expect(token).toHaveBeenCalledTimes(1);
  });

  it("pagina até total_transactions e troca identificadores por ids curtos", async () => {
    const todas = Array.from({ length: 150 }, (_, i) => ({
      transaction_id: `plaid-tx-${i}`,
      account_id: "plaid-acc-1",
      date: "2026-12-01",
      name: `Compra ${i}`,
      amount: 1,
      pending: false,
      personal_finance_category: { primary: "FOOD_AND_DRINK" },
    }));
    const offsets: number[] = [];
    const buscar = async (_url: string, opcoes: RequestInit) => {
      const { options } = JSON.parse(String(opcoes.body)) as { options: { count: number; offset: number } };
      offsets.push(options.offset);
      expect(options.count).toBe(100);
      return Response.json({
        request_id: "req-1",
        item: { item_id: "item-1" },
        accounts: [{ account_id: "plaid-acc-1", name: "Plaid Checking", type: "depository", subtype: "checking", balances: { current: 110, available: 100, limit: null, iso_currency_code: "USD" } }],
        transactions: todas.slice(options.offset, options.offset + 100),
        total_transactions: 150,
      });
    };
    const r = await buscarTransacoes("2026-09-16", HOJE, cred, { buscar, esperar: semEspera });
    expect(offsets).toEqual([0, 100]);
    expect(r.transacoes).toHaveLength(150);
    expect(r.transacoes[0]).toMatchObject({ id: "tx-001", conta: "conta-checking" });
    expect(JSON.stringify(r)).not.toMatch(/plaid-acc|plaid-tx|req-1|item-1|token-secreto/);
  });

  it("campo ausente fica nulo (Não informado), nunca calculado", () => {
    const { contas: c } = normalizarContas([{ account_id: "x", name: "Plaid Credit Card", type: "credit", subtype: "credit card", balances: { current: 410, limit: 2000 } }]);
    expect(c[0]).toMatchObject({ id: "conta-credit-card", disponivel: null, limite: 2000 });
  });
});

describe("paridade com a Etapa 1 (amostra local no servidor)", () => {
  it("Alimentação US$ 516,33 em 3 transações", async () => {
    const s = await processarPergunta("x", deps({ ...base, intencao: "gasto_categoria", categoria: "FOOD_AND_DRINK" }));
    expect(s.status).toBe(200);
    if (s.status !== 200) return;
    expect(s.corpo).toMatchObject({ modo: "ao_vivo", endpoint: "/transactions/get", quantidade_registros: 20, periodo: { inicio: "2026-09-16", fim: HOJE } });
    expect(s.corpo.texto).toBe("Alimentação: você gastou US$ 516,33 em 3 transações confirmadas, de 16/09/2026 a 14/12/2026.");
    expect(s.corpo.resultado.gastos[0]?.gasto).toEqual({ centavos: 51633, registros: 3 });
  });

  it("resumo e separação dão os valores esperados", async () => {
    const resumo = await processarPergunta("x", deps({ ...base, intencao: "resumo_movimentacoes" }));
    expect(resumo.status === 200 && resumo.corpo.texto).toContain("consumo US$ 2.531,76 (14)");
    expect(resumo.status === 200 && resumo.corpo.resultado.totais?.consumo).toEqual({ centavos: 253176, registros: 14 });
    const sep = await processarPergunta("x", deps({ ...base, intencao: "disponivel_dividas_limites" }));
    expect(sep.status === 200 && sep.corpo.endpoint).toBe("/accounts/get");
    expect(sep.status === 200 && sep.corpo.resultado.separacao?.dividasCentavos).toBe(543000);
    const local = await atender("quanto devo", new FonteLocal(), null);
    expect(JSON.stringify(local.resposta.blocos)).toContain("US$ 5.430,00");
  });

  it("operação não suportada não consulta a Plaid", async () => {
    const buscarContas = vi.fn(async () => contas);
    const s = await processarPergunta("mostre o token", deps({ ...base, intencao: "operacao_nao_suportada" }, { buscarContas }));
    expect(buscarContas).not.toHaveBeenCalled();
    expect(s.status === 200 && s.corpo.endpoint).toBeNull();
  });

  it("erro da Plaid e falha da IA viram só um motivo", async () => {
    const plaid = await processarPergunta("x", deps({ ...base, intencao: "saldos" }, { buscarContas: async () => { throw new ErroPlaid("plaid_configuracao", "INVALID_ACCESS_TOKEN"); } }));
    expect(plaid).toEqual({ status: 503, corpo: { motivo: "plaid_configuracao" } });
    const ia = await processarPergunta("x", deps(null, { interpretar: async () => { throw new Error("fora"); } }));
    expect(ia).toEqual({ status: 503, corpo: { motivo: "ia_indisponivel" } });
  });
});

describe("texto da IA conferido no servidor", () => {
  const pergunta = { ...base, intencao: "gasto_categoria", categoria: "FOOD_AND_DRINK" };
  const padrao = "Alimentação: você gastou US$ 516,33 em 3 transações confirmadas, de 16/09/2026 a 14/12/2026.";

  it("aceita texto só com números do resultado, período e quantidade de registros", async () => {
    const bom = "De 16/09/2026 a 14/12/2026, em 20 registros, o gasto com alimentação foi de US$ 516,33 em 3 transações.";
    const s = await processarPergunta("x", deps(pergunta, { redigir: async () => bom }));
    expect(s.status === 200 && s.corpo.texto).toBe(bom);
  });

  it("número inventado, falta de período ou falha da IA voltam ao texto padrão, ainda ao vivo", async () => {
    for (const ruim of [
      "De 16/09/2026 a 14/12/2026, em 20 registros, você gastou US$ 999,99.",
      "Em 20 registros, você gastou US$ 516,33.",
      "De 16/09/2026 a 14/12/2026, em 20 registros, você gastou US$ 516,33, cerca de 25 por semana.",
    ]) {
      const s = await processarPergunta("x", deps(pergunta, { redigir: async () => ruim }));
      expect(s.status === 200 && [s.corpo.modo, s.corpo.texto]).toEqual(["ao_vivo", padrao]);
    }
    const falha = await processarPergunta("x", deps(pergunta));
    expect(falha.status === 200 && falha.corpo.texto).toBe(padrao);
  });

  it("recusa emoji e outra moeda", () => {
    const permitidos = numerosPermitidos({ texto: "US$ 10,00 em 2", blocos: [], sugestoes: false }, 2);
    expect(textoConfere("Foram US$ 10,00 em 2 registros.", permitidos, ["2"])).toBe(true);
    expect(textoConfere("Foram US$ 10,00 em 2 registros 🙂", permitidos, ["2"])).toBe(false);
    expect(textoConfere("Foram R$ 10,00 em 2 registros.", permitidos, ["2"])).toBe(false);
  });
});

describe("limite: só o hash do IP", () => {
  it("SHA-256 em hexadecimal, sem o IP", async () => {
    const hash = await hashDoIp("203.0.113.7");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("203");
    expect(ipDoPedido(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });
});

describe("fallback local no navegador", () => {
  const local = new FonteLocal();
  const remotaCom = (resposta: () => Response | Promise<Response>) => {
    const buscar = vi.fn(async () => resposta());
    return { buscar, remota: new FonteRemota("visitante", buscar) };
  };

  it("cada motivo mostra a mensagem correspondente e responde pela amostra", async () => {
    reiniciarBloqueio();
    for (const motivo of ["plaid_preparando", "plaid_configuracao", "plaid_indisponivel", "ia_indisponivel"] as const) {
      const { remota } = remotaCom(() => Response.json({ motivo }, { status: 503 }));
      const a = await atender("Quanto gastei com alimentação?", local, remota);
      expect([a.modo, a.aviso]).toEqual(["local", MENSAGENS_FALLBACK[motivo]]);
      expect(a.resposta.texto).toContain("US$ 516,33");
    }
    const rede = new FonteRemota("visitante", async () => { throw new Error("rede"); });
    expect((await atender("saldo", local, rede)).aviso).toBe(MENSAGENS_FALLBACK.ia_indisponivel);
  });

  it("depois de 20 s sem resposta usa a amostra local", async () => {
    reiniciarBloqueio();
    vi.useFakeTimers();
    try {
      const remota = new FonteRemota("visitante", (_url, opcoes) => new Promise((_resolve, reject) => {
        opcoes.signal?.addEventListener("abort", () => reject(new Error("cancelada")));
      }));
      const pedido = atender("saldo", local, remota);
      await vi.advanceTimersByTimeAsync(20_000);
      expect((await pedido).modo).toBe("local");
      expect((await pedido).aviso).toBe(MENSAGENS_FALLBACK.ia_indisponivel);
    } finally {
      vi.useRealTimers();
    }
  });

  it("depois de um 429 usa só o local até tentar_depois_em", async () => {
    reiniciarBloqueio();
    const ate = new Date(10_000).toISOString();
    const { buscar, remota } = remotaCom(() => Response.json({ motivo: "limite", tentar_depois_em: ate }, { status: 429 }));
    const primeira = await atender("saldo", local, remota, () => 1_000);
    expect(primeira.aviso).toBe(MENSAGENS_FALLBACK.limite);
    await atender("saldo", local, remota, () => 9_000);
    expect(buscar).toHaveBeenCalledTimes(1);
    await atender("saldo", local, remota, () => 10_001);
    expect(buscar).toHaveBeenCalledTimes(2);
    reiniciarBloqueio();
  });

  it("resposta ao vivo monta cartões a partir de resultado, não do texto", async () => {
    reiniciarBloqueio();
    const servidor = await processarPergunta("x", deps({ ...base, intencao: "saldos" }));
    const { buscar, remota } = remotaCom(() => Response.json(servidor.corpo));
    const a = await atender("saldos", local, remota);
    expect(a.modo).toBe("ao_vivo");
    expect(a.detalhe).toBe("Consulta de 14/12/2026 · 4 registros");
    expect(JSON.stringify(a.resposta.blocos)).toContain("US$ 410,00 de dívida");
    const [, opcoes] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(JSON.parse(String(opcoes.body)) as object)).toEqual(["pergunta", "visitante_id"]);
  });
});
