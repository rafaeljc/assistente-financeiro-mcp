import {
  ehContaDeDivida,
  filtrar,
  gastoDaCategoria,
  ordenarPorDataDesc,
  resumir,
  separar,
  type Resumo,
  type TotalCategoria,
} from "./calculos";
import type { Conta, FonteDados, Transacao } from "./fonte-dados";
import {
  emCentavos,
  formatarData,
  formatarDolar,
  formatarDolarOuAusente,
  formatarMovimento,
  formatarPeriodo,
  NAO_INFORMADO,
  plural,
  rotuloCategoria,
  rotuloSubtipo,
  rotuloTipo,
} from "./formatacao";
import { interpretar, type Interpretacao } from "./interpretador";
import { FIM_PERIODO, INICIO_PERIODO } from "./referencia";

/** De onde vêm os dados e qual janela de datas eles cobrem. As regras de cálculo são as mesmas. */
export interface Contexto {
  origem: "local" | "ao_vivo";
  inicio: string;
  fim: string;
}

export const CONTEXTO_LOCAL: Contexto = { origem: "local", inicio: INICIO_PERIODO, fim: FIM_PERIODO };

export type Tom = "disponivel" | "divida" | "limite";

export interface Celula {
  texto: string;
  tom?: Tom;
}

export type Bloco =
  | { tipo: "tabela"; titulo?: string; colunas: string[]; linhas: Celula[][] }
  | {
      tipo: "indicadores";
      itens: Array<{ rotulo: string; valor: string; detalhe?: string; tom?: Tom }>;
    }
  | {
      tipo: "barras";
      titulo: string;
      itens: Array<{ rotulo: string; valor: string; registros: number; fracao: number }>;
    }
  | { tipo: "nota"; texto: string }
  | { tipo: "vazio"; texto: string };

export interface Resposta {
  texto: string;
  blocos: Bloco[];
  /** Mostra as sugestões clicáveis junto da resposta. */
  sugestoes: boolean;
}

export const SUGESTOES = [
  "Mostrar minhas contas",
  "Consultar meus saldos",
  "Ver minhas últimas transações",
  "Quanto gastei com alimentação?",
  "Resumir minhas movimentações",
];

const NOTA_SINAL =
  "Na Plaid, valor positivo é saída de dinheiro da conta e valor negativo é entrada. Por isso cada valor aparece com (saída) ou (entrada).";

const c = (texto: string, tom?: Tom): Celula => (tom ? { texto, tom } : { texto });

function nomeDaConta(contas: Conta[], id: string): string {
  return contas.find((conta) => conta.id === id)?.nome ?? (id || NAO_INFORMADO);
}

function porRotulo(lista: TotalCategoria[]): TotalCategoria[] {
  return [...lista].sort((a, b) =>
    rotuloCategoria(a.categoria).localeCompare(rotuloCategoria(b.categoria), "pt-BR"),
  );
}

interface Recorte {
  inicio: string;
  fim: string;
  contaId: string | null;
  transacoes: Transacao[];
  contexto: string;
}

function blocoSaldos(contas: Conta[]): Bloco {
  return {
    tipo: "tabela",
    colunas: ["Conta", "Saldo atual", "Disponível"],
    linhas: contas.map((conta) => {
      const saldo = conta.saldo_atual === null ? null : emCentavos(conta.saldo_atual);
      const disponivel = conta.disponivel === null ? null : emCentavos(conta.disponivel);
      if (ehContaDeDivida(conta)) {
        return [
          c(conta.nome),
          saldo === null ? c(NAO_INFORMADO) : c(`${formatarDolar(saldo)} de dívida`, "divida"),
          disponivel === null
            ? c(NAO_INFORMADO)
            : c(`${formatarDolar(disponivel)} de crédito não usado`, "limite"),
        ];
      }
      return [
        c(conta.nome),
        c(formatarDolarOuAusente(saldo)),
        disponivel === null ? c(NAO_INFORMADO) : c(formatarDolar(disponivel), "disponivel"),
      ];
    }),
  };
}

function blocoTransacoes(transacoes: Transacao[], contas: Conta[], titulo?: string): Bloco {
  return {
    tipo: "tabela",
    ...(titulo ? { titulo } : {}),
    colunas: ["Descrição", "Data", "Categoria", "Conta", "Valor", "Situação"],
    linhas: transacoes.map((t) => [
      c(t.descricao || NAO_INFORMADO),
      c(formatarData(t.data)),
      c(rotuloCategoria(t.categoria)),
      c(nomeDaConta(contas, t.conta)),
      c(formatarMovimento(emCentavos(t.valor))),
      c(t.pending ? "Pendente" : "Confirmada"),
    ]),
  };
}

function blocoBarras(titulo: string, lista: TotalCategoria[]): Bloco {
  const maior = Math.max(1, ...lista.map((item) => item.centavos));
  return {
    tipo: "barras",
    titulo,
    itens: porRotulo(lista).map((item) => ({
      rotulo: rotuloCategoria(item.categoria),
      valor: formatarDolar(item.centavos),
      registros: item.registros,
      fracao: item.centavos / maior,
    })),
  };
}

function notaPendentes(resumo: Resumo): Bloco[] {
  if (resumo.pendentes === 0) return [];
  return [
    {
      tipo: "nota",
      texto: `Pendentes, fora dos totais confirmados: saídas ${formatarDolar(resumo.saidasPendentes.centavos)} (${resumo.saidasPendentes.registros}) e entradas ${formatarDolar(resumo.entradasPendentes.centavos)} (${resumo.entradasPendentes.registros}).`,
    },
  ];
}

function vazio(recorte: Recorte, ctx: Contexto): Resposta {
  return {
    texto:
      ctx.origem === "local"
        ? "Não encontrei transações na amostra para este filtro."
        : "Não encontrei transações na Plaid Sandbox para este filtro.",
    blocos: [{ tipo: "vazio", texto: `Nenhum registro. ${recorte.contexto}` }],
    sugestoes: false,
  };
}

function periodoIndisponivel(ctx: Contexto): Resposta {
  return {
    texto:
      ctx.origem === "local"
        ? `A amostra só cobre o período de ${formatarPeriodo(ctx.inicio, ctx.fim)}. Não tenho registros fora dele, então não posso responder sobre o período pedido. Você pode perguntar por setembro, outubro, novembro, dezembro ou pelos últimos N dias (até 90).`
        : `A consulta ao vivo cobre só os últimos 90 dias, de ${formatarPeriodo(ctx.inicio, ctx.fim)}. Não posso responder sobre o período pedido. Você pode perguntar por datas dentro desse intervalo ou pelos últimos N dias (até 90).`,
    blocos: [],
    sugestoes: true,
  };
}

function responderContas(contas: Conta[], ctx: Contexto): Resposta {
  return {
    texto:
      ctx.origem === "local"
        ? `A amostra tem ${plural(contas.length, "conta", "contas")}.`
        : `A Plaid Sandbox retornou ${plural(contas.length, "conta", "contas")}.`,
    blocos: [
      {
        tipo: "tabela",
        colunas: ["Conta", "Tipo", "Subtipo", "Moeda"],
        linhas: contas.map((conta) => [
          c(conta.nome),
          c(rotuloTipo(conta.tipo)),
          c(rotuloSubtipo(conta.subtipo)),
          c(conta.moeda ?? NAO_INFORMADO),
        ]),
      },
    ],
    sugestoes: false,
  };
}

function responderSaldos(
  contas: Conta[],
  contaId: string | null,
  ctx: Contexto,
  introducao?: string,
): Resposta {
  const escolhidas = contaId ? contas.filter((conta) => conta.id === contaId) : contas;
  const texto = `Saldo atual e disponível de ${plural(escolhidas.length, "conta", "contas")}, na data de referência ${formatarData(ctx.fim)}.`;
  return {
    texto: introducao ? `${introducao}\n${texto}` : texto,
    blocos: [
      blocoSaldos(escolhidas),
      {
        tipo: "nota",
        texto:
          ctx.origem === "local"
            ? "Em cartões, o saldo atual é dívida e não dinheiro disponível. O crédito não usado só aparece quando a fonte informa; ele não é calculado aqui."
            : "Em cartões e empréstimos, o saldo atual é dívida e não dinheiro disponível. O crédito não usado só aparece quando a fonte informa; ele não é calculado aqui.",
      },
    ],
    sugestoes: false,
  };
}

function responderSeparacao(contas: Conta[], ctx: Contexto): Resposta {
  const s = separar(contas);
  const nomes = s.contasDisponivel.map((conta) => conta.nome).join(", ");
  return {
    texto:
      "Separei o que é dinheiro disponível, o que é dívida e o que é limite. São três coisas diferentes e não se somam.",
    blocos: [
      {
        tipo: "indicadores",
        itens: [
          {
            rotulo: "Disponível",
            valor: formatarDolar(s.disponivelCentavos),
            tom: "disponivel",
            detalhe: nomes ? `Contas de depósito: ${nomes}` : "Nenhuma conta de depósito informada",
          },
          {
            rotulo: "Dívidas",
            valor: formatarDolar(s.dividasCentavos),
            tom: "divida",
            detalhe: ctx.origem === "local" ? "Saldo devedor dos cartões" : "Saldo devedor dos cartões e empréstimos",
          },
          {
            rotulo: "Limites",
            valor: formatarDolar(s.limitesCentavos),
            tom: "limite",
            detalhe: ctx.origem === "local" ? "Limite total dos cartões" : "Limites informados pela fonte",
          },
        ],
      },
      {
        tipo: "tabela",
        titulo: "Crédito não usado por conta (fora do disponível)",
        colunas: ["Conta", "Dívida", "Limite", "Crédito não usado"],
        linhas: s.credito.map((item) => [
          c(item.conta.nome),
          item.dividaCentavos === null
            ? c(NAO_INFORMADO)
            : c(formatarDolar(item.dividaCentavos), "divida"),
          item.limiteCentavos === null
            ? c(NAO_INFORMADO)
            : c(formatarDolar(item.limiteCentavos), "limite"),
          item.naoUsadoCentavos === null
            ? c(NAO_INFORMADO)
            : c(formatarDolar(item.naoUsadoCentavos), "limite"),
        ]),
      },
      {
        tipo: "nota",
        texto:
          "Saldo devedor não é dinheiro disponível. O crédito não usado vem da fonte, não é calculado e não entra no disponível.",
      },
    ],
    sugestoes: false,
  };
}

function responderLista(recorte: Recorte, contas: Conta[], ctx: Contexto, limite?: number): Resposta {
  if (recorte.transacoes.length === 0) return vazio(recorte, ctx);
  const mostradas = limite ? recorte.transacoes.slice(0, limite) : recorte.transacoes;
  const resumo = resumir(mostradas);
  const texto = limite
    ? mostradas.length < limite
      ? `Há só ${plural(mostradas.length, "transação", "transações")} neste filtro; ${mostradas.length === 1 ? "é a mais recente" : "são as mais recentes"}.`
      : `Estas são as ${limite} transações mais recentes, de ${plural(recorte.transacoes.length, "registro analisado", "registros analisados")}.`
    : `Encontrei ${plural(mostradas.length, "transação", "transações")}, da mais recente para a mais antiga.`;
  return {
    texto,
    blocos: [
      blocoTransacoes(mostradas, contas),
      {
        tipo: "nota",
        texto: `Confirmadas nesta lista: saídas ${formatarDolar(resumo.saidas.centavos)} (${resumo.saidas.registros}) e entradas ${formatarDolar(resumo.entradas.centavos)} (${resumo.entradas.registros}).`,
      },
      ...notaPendentes(resumo),
      { tipo: "nota", texto: NOTA_SINAL },
      { tipo: "nota", texto: recorte.contexto },
    ],
    sugestoes: false,
  };
}

function responderResumo(recorte: Recorte, ctx: Contexto): Resposta {
  if (recorte.transacoes.length === 0) return vazio(recorte, ctx);
  const r = resumir(recorte.transacoes);
  const blocos: Bloco[] = [
    {
      tipo: "indicadores",
      itens: [
        {
          rotulo: "Saídas confirmadas",
          valor: formatarDolar(r.saidas.centavos),
          detalhe: plural(r.saidas.registros, "registro", "registros"),
        },
        {
          rotulo: "Entradas confirmadas",
          valor: formatarDolar(r.entradas.centavos),
          detalhe: plural(r.entradas.registros, "registro", "registros"),
        },
        {
          rotulo: "Consumo",
          valor: formatarDolar(r.consumo.centavos),
          detalhe: plural(r.consumo.registros, "registro", "registros"),
        },
        ...porRotulo(r.saidasNaoConsumo).map((item) => ({
          rotulo: rotuloCategoria(item.categoria),
          valor: formatarDolar(item.centavos),
          detalhe: `${plural(item.registros, "registro", "registros")} · não é consumo`,
        })),
      ],
    },
  ];
  if (r.consumoPorCategoria.length > 0) {
    blocos.push(blocoBarras("Consumo por categoria", r.consumoPorCategoria));
  }
  if (r.entradasPorCategoria.length > 0) {
    blocos.push({
      tipo: "tabela",
      titulo: "Entradas por categoria",
      colunas: ["Categoria", "Registros", "Total"],
      linhas: porRotulo(r.entradasPorCategoria)
        .sort((a, b) => b.centavos - a.centavos)
        .map((item) => [
          c(rotuloCategoria(item.categoria)),
          c(String(item.registros)),
          c(`${formatarDolar(item.centavos)} (entrada)`),
        ]),
    });
  }
  blocos.push(
    ...notaPendentes(r),
    {
      tipo: "nota",
      texto:
        "Pagamentos de cartão e empréstimos, transferências e renda não são consumo. Consumo conta só saídas confirmadas.",
    },
    { tipo: "nota", texto: recorte.contexto },
  );
  return {
    texto: `Analisei ${plural(r.registros, "registro", "registros")}, ${plural(r.pendentes, "pendente", "pendentes")}. Saídas ${formatarDolar(r.saidas.centavos)} (${r.saidas.registros}); entradas ${formatarDolar(r.entradas.centavos)} (${r.entradas.registros}); consumo ${formatarDolar(r.consumo.centavos)} (${r.consumo.registros}).`,
    blocos,
    sugestoes: false,
  };
}

function responderGastos(
  recorte: Recorte,
  contas: Conta[],
  categorias: string[],
  ctx: Contexto,
): Resposta {
  if (recorte.transacoes.length === 0) return vazio(recorte, ctx);
  const periodo = `de ${formatarPeriodo(recorte.inicio, recorte.fim)}`;

  if (categorias.length === 0) {
    const r = resumir(recorte.transacoes);
    return {
      texto: `Você não indicou uma categoria, então mostro o consumo do período por categoria: ${formatarDolar(r.consumo.centavos)} em ${plural(r.consumo.registros, "transação confirmada", "transações confirmadas")}, ${periodo}.`,
      blocos: [
        ...(r.consumoPorCategoria.length > 0
          ? [blocoBarras("Consumo por categoria", r.consumoPorCategoria)]
          : []),
        ...notaPendentes(r),
        {
          tipo: "nota",
          texto:
            "Pagamentos de cartão e empréstimos, transferências e renda não são consumo e ficam fora deste total.",
        },
        { tipo: "nota", texto: recorte.contexto },
      ],
      sugestoes: false,
    };
  }

  const gastos = categorias.map((categoria) => gastoDaCategoria(recorte.transacoes, categoria));
  const linhas = gastos.map((g) => {
    const rotulo = rotuloCategoria(g.categoria);
    const total = `${formatarDolar(g.gasto.centavos)} em ${plural(g.gasto.registros, "transação confirmada", "transações confirmadas")}, ${periodo}`;
    return gastos.length === 1 ? `${rotulo}: você gastou ${total}.` : `${rotulo}: ${total}.`;
  });
  const blocos: Bloco[] = [];
  for (const g of gastos) {
    const rotulo = rotuloCategoria(g.categoria);
    if (g.transacoes.length > 0) {
      blocos.push(blocoTransacoes(g.transacoes, contas, rotulo));
    }
    if (g.entradas.registros > 0) {
      blocos.push({
        tipo: "nota",
        texto: `${rotulo}: houve entrada de ${formatarDolar(g.entradas.centavos)} nesta categoria (${plural(g.entradas.registros, "registro", "registros")}). Ela não reduz o gasto mostrado.`,
      });
    }
    if (g.saidasPendentes.registros > 0) {
      blocos.push({
        tipo: "nota",
        texto: `${rotulo}: há ${formatarDolar(g.saidasPendentes.centavos)} em saídas pendentes (${g.saidasPendentes.registros}), fora do total.`,
      });
    }
  }
  blocos.push(
    { tipo: "nota", texto: "O gasto conta só saídas confirmadas. " + NOTA_SINAL },
    { tipo: "nota", texto: recorte.contexto },
  );
  return { texto: linhas.join("\n"), blocos, sugestoes: false };
}

function montarRecorte(i: Interpretacao, contas: Conta[], transacoes: Transacao[]): Recorte | null {
  if (i.periodo.tipo === "indisponivel") return null;
  const { inicio, fim } = i.periodo;
  const filtradas = ordenarPorDataDesc(filtrar(transacoes, { inicio, fim, contaId: i.contaId }));
  const conta = i.contaId ? nomeDaConta(contas, i.contaId) : "todas";
  return {
    inicio,
    fim,
    contaId: i.contaId,
    transacoes: filtradas,
    contexto: `Período: ${formatarPeriodo(inicio, fim)} · Conta: ${conta} · ${plural(filtradas.length, "registro analisado", "registros analisados")}.`,
  };
}

/** Único ponto de entrada da interface: da pergunta à resposta, só com os dados da fonte. */
export async function responder(pergunta: string, fonte: FonteDados): Promise<Resposta> {
  return responderInterpretado(interpretar(pergunta), fonte, CONTEXTO_LOCAL);
}

/** Mesmas regras para a amostra local e para a consulta ao vivo: só mudam a fonte e a janela. */
export async function responderInterpretado(
  i: Interpretacao,
  fonte: FonteDados,
  ctx: Contexto,
): Promise<Resposta> {
  const local = ctx.origem === "local";

  if (i.intencao === "nao_suportada") {
    return {
      texto: local
        ? "Não faço pagamentos, transferências, Pix, boletos, saques, investimentos nem contratação de crédito. Este assistente só lê dados fictícios de uma amostra. Posso ajudar com estas consultas:"
        : "Não faço pagamentos, transferências, Pix, boletos, saques, investimentos nem contratação de crédito, e não mostro chaves nem dados internos. Este assistente só lê dados fictícios da Plaid Sandbox. Posso ajudar com estas consultas:",
      blocos: [],
      sugestoes: true,
    };
  }
  if (i.intencao === "nao_entendida") {
    return {
      texto: local
        ? "Não consegui relacionar sua pergunta aos dados da amostra. Respondo por palavras-chave, sem inteligência artificial, sobre contas, saldos, transações e gastos por categoria. Tente uma destas:"
        : "Não consegui relacionar sua pergunta às consultas disponíveis. Respondo sobre contas, saldos, transações e gastos por categoria. Tente uma destas:",
      blocos: [],
      sugestoes: true,
    };
  }
  if (i.intencao === "conversao" && !local) {
    return {
      texto:
        "Não converto para reais: os valores ficam em dólar (USD), como vieram da Plaid Sandbox, e não tenho cotação. Posso ajudar com estas consultas:",
      blocos: [],
      sugestoes: true,
    };
  }

  const [contas, transacoes] = await Promise.all([fonte.obterContas(), fonte.obterTransacoes()]);

  switch (i.intencao) {
    case "conversao":
      return responderSaldos(
        contas,
        i.contaId,
        ctx,
        "Não converto para reais: os valores ficam em dólar (USD), como vieram da Plaid Sandbox, e não tenho cotação.",
      );
    case "separacao":
      return responderSeparacao(contas, ctx);
    case "saldos":
      return responderSaldos(contas, i.contaId, ctx);
    case "contas":
      return responderContas(contas, ctx);
    default: {
      const recorte = montarRecorte(i, contas, transacoes);
      if (!recorte) return periodoIndisponivel(ctx);
      if (i.intencao === "ultimas") return responderLista(recorte, contas, ctx, 5);
      if (i.intencao === "gastos") return responderGastos(recorte, contas, i.categorias, ctx);
      if (i.intencao === "resumo") return responderResumo(recorte, ctx);
      return responderLista(recorte, contas, ctx);
    }
  }
}
