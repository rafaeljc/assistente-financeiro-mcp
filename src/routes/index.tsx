import { createFileRoute } from "@tanstack/react-router";

import { AssistenteFinanceiro } from "@/components/chat/AssistenteFinanceiro";

const DESCRICAO =
  "Demonstração educacional: chat para consultar contas, saldos e transações fictícias da Plaid Sandbox.";

// Sem og:image: a hospedagem injeta a prévia social do projeto.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Assistente Financeiro · Demonstração" },
      { name: "description", content: DESCRICAO },
      { property: "og:title", content: "Assistente Financeiro · Demonstração" },
      { property: "og:description", content: DESCRICAO },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return <AssistenteFinanceiro />;
}
