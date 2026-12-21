<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- UI components read financial data only through `src/servicos` (`responder` + `FonteDados`); never import the sample JSON in a component. Why: stage 2 swaps only the data source.
- `FonteDados` exposes `obterContas` and `obterTransacoes` returning Promises; `FonteLocal` (sample) and `FonteRemota` (backend) are interchangeable. Why: the same rules in `src/servicos` compute both modes.
- Money is computed in integer cents (`emCentavos`), formatted only in `formatacao.ts`. Why: avoids float drift in totals.
- The JSON `resumo` field is used only in tests to cross-check; never displayed or read by services. Why: spec requirement.
- localStorage holds only question/answer text, the mode label and a random visitor id (`historico.ts`); local answers are recomputed on reopen, live answers reopen as text and never trigger a query. Why: no raw financial data in browser storage; queries are always user-initiated.
- Colors come from tokens in `src/styles.css`; no red anywhere; colored text only via `text-disponivel`, `text-divida`, `text-limite`. Why: "Grafite e pedra" palette rule.
- Live mode goes through `POST /api/assistente` only; Plaid, AI and rate-limit code live in `src/lib/assistente/*.server.ts`, and the browser never calls Plaid. Why: secrets and Plaid identifiers stay on the server.
- Plaid is read-only: only `/accounts/get` and `/transactions/get` on `sandbox.plaid.com`, enforced by `urlPermitida`. Why: no writes, Items, webhooks or sync.
- AI only classifies intent and drafts text; server code validates both (`regras.server.ts`) and all numbers and cards come from `responderInterpretado`. Why: the AI never calculates or picks endpoints.
- Server errors reach the browser only as a `motivo`; logs carry only an error code and the intent. Why: no secrets or Plaid data in errors or logs.
- The UI says "Plaid Sandbox ao vivo" only after a successful live answer; otherwise "Demonstração local". Why: honesty about the data source.
