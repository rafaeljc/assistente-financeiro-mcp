// Fluxo do modo ao vivo: IA interpreta -> Plaid é consultada -> o código calcula -> IA redige.
import {
  ENDPOINT_CONTAS,
  ENDPOINT_POR_INTENCAO,
  janelaAoVivo,
  paraInterpretacao,
  type Motivo,
  type RespostaAoVivo,
  type ResultadoAoVivo,
} from "@/servicos/ao-vivo";
import { filtrar, resumir, separar, gastoDaCategoria } from "@/servicos/calculos";
import { fonteDe, type Conta, type Transacao } from "@/servicos/fonte-dados";
import { formatarData } from "@/servicos/formatacao";
import { responderInterpretado, type Contexto } from "@/servicos/responder";

import { ErroIA } from "./ia.server";
import { ErroPlaid } from "./plaid.server";
import {
  casarConta,
  numerosPermitidos,
  resolverPeriodo,
  resumoParaRedacao,
  textoConfere,
  validarInterpretacao,
} from "./regras.server";

export interface DependenciasFluxo {
  hoje: string;
  interpretar: (pergunta: string, hoje: string) => Promise<unknown>;
  redigir: (dados: Record<string, unknown>) => Promise<string>;
  buscarContas: () => Promise<Conta[]>;
  buscarTransacoes: (inicio: string, fim: string) => Promise<{ contas: Conta[]; transacoes: Transacao[] }>;
  /** Só o código do erro e a intenção. */
  registrar: (codigo: string, intencao: string) => void;
}

export type Saida =
  | { status: 200; corpo: RespostaAoVivo }
  | { status: 502 | 503; corpo: { motivo: Motivo } };

export function validarPergunta(corpo: unknown): string | null {
  if (typeof corpo !== "object" || corpo === null) return null;
  const dados = corpo as Record<string, unknown>;
  const pergunta = dados["pergunta"];
  const visitante = dados["visitante_id"];
  if (typeof pergunta !== "string" || typeof visitante !== "string") return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(visitante)) return null;
  const limpa = pergunta.trim();
  return limpa.length >= 1 && limpa.length <= 500 ? limpa : null;
}

export async function processarPergunta(pergunta: string, deps: DependenciasFluxo): Promise<Saida> {
  let intencaoLog = "desconhecida";
  try {
    const ia = validarInterpretacao(await deps.interpretar(pergunta, deps.hoje));
    intencaoLog = ia.intencao;
    const endpoint = ENDPOINT_POR_INTENCAO[ia.intencao];
    const janela = janelaAoVivo(deps.hoje);
    const ctx: Contexto = { origem: "ao_vivo", inicio: janela.inicio, fim: janela.fim };
    const avisos: string[] = [];

    let contas: Conta[] = [];
    let transacoes: Transacao[] = [];
    let periodo = { inicio: deps.hoje, fim: deps.hoje };
    let periodoDisponivel = true;
    let contaId: string | null = null;
    let quantidade = 0;

    if (endpoint === ENDPOINT_CONTAS) {
      contas = await deps.buscarContas();
    } else if (endpoint !== null) {
      const resolvido = resolverPeriodo(ia.periodo, deps.hoje);
      periodo = resolvido.periodo;
      periodoDisponivel = resolvido.disponivel;
      if (resolvido.aviso) avisos.push(resolvido.aviso);
      if (periodoDisponivel) {
        const dados = await deps.buscarTransacoes(periodo.inicio, periodo.fim);
        contas = dados.contas;
        transacoes = dados.transacoes;
      }
    }

    if (ia.conta !== null && contas.length > 0 && ia.intencao !== "contas" && ia.intencao !== "disponivel_dividas_limites") {
      contaId = casarConta(ia.conta, contas);
      if (contaId === null) avisos.push("Não encontrei a conta citada na pergunta; a resposta considera todas as contas.");
    }

    if (endpoint === ENDPOINT_CONTAS) {
      quantidade = contaId ? 1 : contas.length;
    } else if (endpoint !== null) {
      transacoes = filtrar(transacoes, { inicio: periodo.inicio, fim: periodo.fim, contaId });
      quantidade = transacoes.length;
    }

    const resultado: ResultadoAoVivo = {
      contas,
      transacoes,
      categorias: ia.intencao === "gasto_categoria" && ia.categoria ? [ia.categoria] : [],
      conta_id: contaId,
      periodo_disponivel: periodoDisponivel,
      janela,
      avisos,
      totais: endpoint !== null && endpoint !== ENDPOINT_CONTAS ? resumir(transacoes) : null,
      separacao: endpoint === ENDPOINT_CONTAS ? separar(contas) : null,
      gastos:
        ia.intencao === "gasto_categoria" && ia.categoria
          ? [gastoDaCategoria(transacoes, ia.categoria)]
          : [],
    };

    const padrao = await responderInterpretado(
      paraInterpretacao(ia.intencao, periodo, resultado),
      fonteDe(contas, transacoes),
      ctx,
    );

    let texto = padrao.texto;
    // Só há o que redigir quando houve consulta com registros; o resto usa o texto padrão.
    if (endpoint !== null && periodoDisponivel && quantidade > 0) {
      const datas = endpoint === ENDPOINT_CONTAS ? [formatarData(periodo.fim)] : [formatarData(periodo.inicio), formatarData(periodo.fim)];
      try {
        const redigido = await deps.redigir({
          ...resumoParaRedacao(padrao),
          periodo: endpoint === ENDPOINT_CONTAS ? `data de referência ${datas[0]}` : `${datas[0]} a ${datas[1]}`,
          quantidade_registros: quantidade,
        });
        const permitidos = numerosPermitidos(padrao, quantidade);
        for (const data of datas) permitidos.datas.add(data);
        if (textoConfere(redigido, permitidos, [...datas, String(quantidade)])) texto = redigido;
        else deps.registrar("TEXTO_RECUSADO", ia.intencao);
      } catch (erro) {
        deps.registrar(erro instanceof ErroIA ? erro.codigo : "FALHA_REDACAO", ia.intencao);
      }
    }

    return {
      status: 200,
      corpo: {
        modo: "ao_vivo",
        intencao: ia.intencao,
        endpoint,
        periodo,
        quantidade_registros: quantidade,
        resultado,
        texto,
      },
    };
  } catch (erro) {
    if (erro instanceof ErroPlaid) {
      deps.registrar(erro.codigo, intencaoLog);
      return { status: erro.motivo === "plaid_configuracao" ? 503 : 502, corpo: { motivo: erro.motivo } };
    }
    deps.registrar(erro instanceof ErroIA ? erro.codigo : "FALHA_INTERNA", intencaoLog);
    return { status: 503, corpo: { motivo: "ia_indisponivel" } };
  }
}
