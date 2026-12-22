// Validações do servidor: o que a IA devolve nunca é aceito sem conferência.
import {
  CATEGORIAS_AO_VIVO,
  DIAS_JANELA,
  INTENCOES_AO_VIVO,
  janelaAoVivo,
  somarDias,
  type IntencaoAoVivo,
  type PeriodoIso,
} from "@/servicos/ao-vivo";
import type { Conta } from "@/servicos/fonte-dados";
import { formatarPeriodo } from "@/servicos/formatacao";
import { normalizar } from "@/servicos/interpretador";
import type { Resposta } from "@/servicos/responder";

export interface PedidoPeriodo {
  inicio: string | null;
  fim: string | null;
  ultimosDias: number | null;
}

export interface InterpretacaoIA {
  intencao: IntencaoAoVivo;
  categoria: string | null;
  conta: string | null;
  periodo: PedidoPeriodo;
}

const NAO_ENTENDIDA: InterpretacaoIA = {
  intencao: "nao_entendida",
  categoria: null,
  conta: null,
  periodo: { inicio: null, fim: null, ultimosDias: null },
};

function dataValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === texto;
}

/** Qualquer valor fora das listas fechadas vira `nao_entendida`. */
export function validarInterpretacao(bruto: unknown): InterpretacaoIA {
  if (typeof bruto !== "object" || bruto === null) return NAO_ENTENDIDA;
  const v = bruto as Record<string, unknown>;
  const intencao = INTENCOES_AO_VIVO.find((item) => item === v["intencao"]);
  if (!intencao) return NAO_ENTENDIDA;

  const texto = (chave: string): string | null | undefined => {
    const valor = v[chave];
    if (valor === undefined || valor === null || valor === "") return null;
    return typeof valor === "string" ? valor.trim() || null : undefined;
  };

  const categoria = texto("categoria");
  if (categoria === undefined) return NAO_ENTENDIDA;
  if (categoria !== null && !CATEGORIAS_AO_VIVO.some((item) => item === categoria)) return NAO_ENTENDIDA;

  const conta = texto("conta");
  if (conta === undefined || (conta !== null && conta.length > 80)) return NAO_ENTENDIDA;

  const inicio = texto("periodo_inicio");
  const fim = texto("periodo_fim");
  if (inicio === undefined || fim === undefined) return NAO_ENTENDIDA;
  if ((inicio !== null && !dataValida(inicio)) || (fim !== null && !dataValida(fim))) return NAO_ENTENDIDA;
  if (inicio !== null && fim !== null && inicio > fim) return NAO_ENTENDIDA;

  const dias = v["ultimos_dias"];
  let ultimosDias: number | null = null;
  if (dias !== undefined && dias !== null && dias !== 0) {
    if (typeof dias !== "number" || !Number.isInteger(dias) || dias < 0 || dias > 100_000) return NAO_ENTENDIDA;
    ultimosDias = dias;
  }

  return { intencao, categoria, conta, periodo: { inicio, fim, ultimosDias } };
}

export interface PeriodoResolvido {
  periodo: PeriodoIso;
  disponivel: boolean;
  aviso: string | null;
}

/** Padrão: os últimos 90 dias incluindo hoje. Um pedido maior é reduzido à janela, com aviso. */
export function resolverPeriodo(pedido: PedidoPeriodo, hoje: string): PeriodoResolvido {
  const janela = janelaAoVivo(hoje);
  const reduzido = (periodo: PeriodoIso) =>
    `A consulta ao vivo cobre no máximo os últimos ${DIAS_JANELA} dias. O período usado foi ${formatarPeriodo(periodo.inicio, periodo.fim)}.`;

  if (pedido.ultimosDias !== null) {
    if (pedido.ultimosDias > DIAS_JANELA) return { periodo: janela, disponivel: true, aviso: reduzido(janela) };
    return {
      periodo: { inicio: somarDias(hoje, -(pedido.ultimosDias - 1)), fim: hoje },
      disponivel: true,
      aviso: null,
    };
  }
  if (pedido.inicio === null && pedido.fim === null) {
    return { periodo: janela, disponivel: true, aviso: null };
  }

  const inicio = pedido.inicio ?? janela.inicio;
  const fim = pedido.fim ?? hoje;
  if (fim < janela.inicio || inicio > hoje) return { periodo: janela, disponivel: false, aviso: null };
  const periodo = {
    inicio: inicio < janela.inicio ? janela.inicio : inicio,
    fim: fim > hoje ? hoje : fim,
  };
  return { periodo, disponivel: true, aviso: inicio < janela.inicio ? reduzido(periodo) : null };
}

const IGNORADAS = ["plaid", "conta", "contas", "de", "do", "da", "a", "o", "minha", "meu"];
const TRADUCOES: Record<string, string[]> = {
  corrente: ["checking"],
  poupanca: ["saving"],
  cartao: ["credit", "card"],
  credito: ["credit"],
  empresarial: ["business"],
  emprestimo: ["loan"],
  estudantil: ["student"],
  hipoteca: ["mortgage"],
};

function singular(palavra: string): string {
  return palavra.length > 4 && palavra.endsWith("s") ? palavra.slice(0, -1) : palavra;
}

function palavrasDaConta(texto: string): string[] {
  const palavras = normalizar(texto)
    .filter((palavra) => !IGNORADAS.includes(palavra))
    .flatMap((palavra) => TRADUCOES[palavra] ?? [palavra])
    .map(singular);
  return [...new Set(palavras)];
}

/**
 * Encontra a conta pelo nome que a IA extraiu da pergunta. Com mais de uma candidata vale a de
 * nome mais curto: "cartão de crédito" é o Credit Card, não o Business Credit Card.
 */
export function casarConta(pedido: string, contas: Conta[]): string | null {
  const procuradas = palavrasDaConta(pedido);
  if (procuradas.length === 0) return null;
  let melhor: { id: string; tamanho: number } | null = null;
  for (const conta of contas) {
    const nome = palavrasDaConta(`${conta.nome} ${conta.subtipo ?? ""}`);
    if (!procuradas.every((palavra) => nome.includes(palavra))) continue;
    const tamanho = palavrasDaConta(conta.nome).length;
    if (!melhor || tamanho < melhor.tamanho) melhor = { id: conta.id, tamanho };
  }
  return melhor?.id ?? null;
}

function textosDaResposta(resposta: Resposta): string[] {
  const textos = [resposta.texto];
  for (const bloco of resposta.blocos) {
    if (bloco.tipo === "tabela") {
      for (const linha of bloco.linhas) for (const celula of linha) textos.push(celula.texto);
    } else if (bloco.tipo === "indicadores") {
      for (const item of bloco.itens) textos.push(item.valor, item.detalhe ?? "");
    } else if (bloco.tipo === "barras") {
      for (const item of bloco.itens) textos.push(item.valor, String(item.registros));
    } else {
      textos.push(bloco.texto);
    }
  }
  return textos;
}

const VALOR = /US\$\s?\d{1,3}(?:\.\d{3})*,\d{2}/g;
const DATA = /\b\d{2}\/\d{2}\/\d{4}\b/g;

function valoresDe(texto: string): string[] {
  return (texto.match(VALOR) ?? []).map((valor) => valor.replace(/\s+/g, ""));
}

function inteirosDe(texto: string): string[] {
  return texto.replace(VALOR, " ").replace(DATA, " ").match(/\d+/g) ?? [];
}

export interface NumerosPermitidos {
  valores: Set<string>;
  datas: Set<string>;
  inteiros: Set<string>;
}

/** Tudo o que o texto da IA pode citar: só o que o código calculou. */
export function numerosPermitidos(resposta: Resposta, quantidadeRegistros: number): NumerosPermitidos {
  const textos = textosDaResposta(resposta);
  return {
    valores: new Set(textos.flatMap(valoresDe)),
    datas: new Set(textos.flatMap((texto) => texto.match(DATA) ?? [])),
    inteiros: new Set([...textos.flatMap(inteirosDe), String(quantidadeRegistros), String(DIAS_JANELA)]),
  };
}

/**
 * Todo "US$ x", toda data e toda quantidade do texto da IA precisa existir no resultado calculado,
 * e o texto precisa citar o que é obrigatório (período e quantidade de registros).
 */
export function textoConfere(texto: string, permitidos: NumerosPermitidos, obrigatorios: string[]): boolean {
  const limpo = texto.trim();
  if (limpo.length === 0 || limpo.length > 700) return false;
  if (/\p{Extended_Pictographic}/u.test(limpo)) return false;
  if (/recomend|aconselh|sugir|sugest|previs|provavel|deveria|economiz|invista|poupar/i.test(limpo)) return false;
  const semNumeros = limpo.replace(VALOR, " ").replace(DATA, " ");
  // De 1 a 3 frases; pontos que separam milhares não contam como fim de frase.
  if ((semNumeros.match(/[.!?]+(?=\s|$)/g) ?? []).length > 3) return false;
  // Qualquer cifra fora do formato "US$ 1.234,56" (por exemplo "R$ 10" ou "$ 5.20") é recusada.
  const semValores = limpo.replace(VALOR, " ");
  if (/[$€£%]|\bUSD\b|\breais\b/i.test(semValores)) return false;
  if (!valoresDe(limpo).every((valor) => permitidos.valores.has(valor))) return false;
  if (!(limpo.match(DATA) ?? []).every((data) => permitidos.datas.has(data))) return false;
  const inteiros = inteirosDe(limpo);
  if (!inteiros.every((inteiro) => permitidos.inteiros.has(inteiro))) return false;
  return obrigatorios.every((item) => (/^\d+$/.test(item) ? inteiros.includes(item) : limpo.includes(item)));
}

/** O que a IA recebe para redigir: só o que foi calculado, sem identificadores. */
export function resumoParaRedacao(resposta: Resposta): Record<string, unknown> {
  const itens: unknown[] = [];
  for (const bloco of resposta.blocos) {
    if (bloco.tipo === "indicadores") {
      itens.push(...bloco.itens.map((item) => ({ rotulo: item.rotulo, valor: item.valor, detalhe: item.detalhe ?? "" })));
    } else if (bloco.tipo === "barras") {
      itens.push({
        titulo: bloco.titulo,
        linhas: bloco.itens.map((item) => ({ rotulo: item.rotulo, valor: item.valor, registros: item.registros })),
      });
    } else if (bloco.tipo === "tabela") {
      if (bloco.linhas.length <= 15) {
        itens.push({
          titulo: bloco.titulo ?? "",
          colunas: bloco.colunas,
          linhas: bloco.linhas.map((linha) => linha.map((celula) => celula.texto)),
        });
      }
    } else {
      itens.push({ observacao: bloco.texto });
    }
  }
  return { texto_padrao: resposta.texto, itens };
}
