import { createFileRoute } from "@tanstack/react-router";

import { processarPergunta, validarPergunta } from "@/lib/assistente/assistente.server";
import { interpretarComIA, redigirComIA } from "@/lib/assistente/ia.server";
import { registrarRequisicao } from "@/lib/assistente/limite.server";
import { buscarContas, buscarTransacoes, lerCredenciais } from "@/lib/assistente/plaid.server";

const SEM_CACHE = { "Cache-Control": "no-store" };

function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function registrar(codigo: string, intencao: string): void {
  console.error(JSON.stringify({ origem: "assistente", codigo, intencao }));
}

// POST /api/assistente { pergunta, visitante_id }. Qualquer outro campo (inclusive access_token) é ignorado.
export const Route = createFileRoute("/api/assistente")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Este endereço atende só o aplicativo; rejeita chamadas de outras páginas.
        const origem = request.headers.get("origin");
        if (origem && origem !== new URL(request.url).origin) {
          return Response.json({ motivo: "pergunta_invalida" }, { status: 403, headers: SEM_CACHE });
        }
        let corpo: unknown = null;
        try {
          const texto = await request.text();
          if (texto.length <= 4000) corpo = JSON.parse(texto);
        } catch {
          corpo = null;
        }
        const pergunta = validarPergunta(corpo);
        if (pergunta === null) {
          return Response.json({ motivo: "pergunta_invalida" }, { status: 400, headers: SEM_CACHE });
        }

        try {
          const decisao = await registrarRequisicao(request.headers);
          if (!decisao.permitido) {
            return Response.json(
              { motivo: "limite", tentar_depois_em: decisao.tentarDepoisEm },
              { status: 429, headers: SEM_CACHE },
            );
          }
        } catch {
          registrar("LIMITE_INDISPONIVEL", "desconhecida");
          return Response.json({ motivo: "ia_indisponivel" }, { status: 503, headers: SEM_CACHE });
        }

        const saida = await processarPergunta(pergunta, {
          hoje: hojeEmSaoPaulo(),
          interpretar: interpretarComIA,
          redigir: redigirComIA,
          buscarContas: () => buscarContas(lerCredenciais(process.env)),
          buscarTransacoes: (inicio, fim) => buscarTransacoes(inicio, fim, lerCredenciais(process.env)),
          registrar,
        });
        return Response.json(saida.corpo, { status: saida.status, headers: SEM_CACHE });
      },
    },
  },
});
