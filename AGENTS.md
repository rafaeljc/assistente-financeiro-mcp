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
- `FonteDados` exposes `obterContas` and `obterTransacoes` returning Promises; `FonteLocal` is the only implementation. Why: a backend source must be a drop-in replacement.
- Money is computed in integer cents (`emCentavos`), formatted only in `formatacao.ts`. Why: avoids float drift in totals.
- The JSON `resumo` field is used only in tests to cross-check; never displayed or read by services. Why: spec requirement.
- localStorage holds only question/answer text (`historico.ts`); rich answers are recomputed from the source on reopen. Why: no raw financial data in browser storage.
- Colors come from tokens in `src/styles.css`; no red anywhere; colored text only via `text-disponivel`, `text-divida`, `text-limite`. Why: "Grafite e pedra" palette rule.
- No backend, AI or credentials in stage 1; UI must never claim "Conectado", "Online" or "ao vivo". Why: demo honesty criterion.
