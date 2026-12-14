import type { Bloco, Celula, Tom } from "@/servicos/responder";
import { cn } from "@/lib/utils";

// A cor aparece só nos números de disponível, dívida e limite.
const TONS: Record<Tom, string> = {
  disponivel: "text-disponivel",
  divida: "text-divida",
  limite: "text-limite",
};

function classeDoTom(celula: { tom?: Tom }): string {
  return celula.tom ? cn(TONS[celula.tom], "font-medium") : "";
}

function Tabela({ bloco }: { bloco: Extract<Bloco, { tipo: "tabela" }> }) {
  return (
    <div>
      {bloco.titulo ? <h3 className="mb-2 text-sm font-semibold">{bloco.titulo}</h3> : null}

      {/* Telas largas: tabela com rolagem horizontal própria */}
      <div className="hidden overflow-x-auto rounded-lg border lg:block">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-background text-xs text-muted-foreground">
            <tr>
              {bloco.colunas.map((coluna) => (
                <th key={coluna} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                  {coluna}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bloco.linhas.map((linha, i) => (
              <tr key={i} className="border-t">
                {linha.map((celula: Celula, j) => (
                  <td key={j} className={cn("px-3 py-2 align-top", classeDoTom(celula))}>
                    {celula.texto}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Telas estreitas: cartões empilhados */}
      <ul className="space-y-2 lg:hidden">
        {bloco.linhas.map((linha, i) => (
          <li key={i} className="rounded-lg border p-3 text-sm">
            <p className="font-medium">{linha[0]?.texto}</p>
            <dl className="mt-2 space-y-1">
              {linha.slice(1).map((celula, j) => (
                <div key={j} className="flex items-baseline justify-between gap-4">
                  <dt className="shrink-0 text-xs text-muted-foreground">{bloco.colunas[j + 1]}</dt>
                  <dd className={cn("min-w-0 text-right tabular-nums", classeDoTom(celula))}>
                    {celula.texto}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Blocos({ blocos }: { blocos: Bloco[] }) {
  return (
    <div className="space-y-4">
      {blocos.map((bloco, i) => {
        switch (bloco.tipo) {
          case "tabela":
            return <Tabela key={i} bloco={bloco} />;
          case "indicadores":
            return (
              <dl key={i} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {bloco.itens.map((item) => (
                  <div key={item.rotulo} className="rounded-lg border p-3">
                    <dt className="text-xs text-muted-foreground">{item.rotulo}</dt>
                    <dd className={cn("mt-1 text-lg font-semibold tabular-nums", classeDoTom(item))}>
                      {item.valor}
                    </dd>
                    {item.detalhe ? (
                      <dd className="mt-1 text-xs text-muted-foreground">{item.detalhe}</dd>
                    ) : null}
                  </div>
                ))}
              </dl>
            );
          case "barras":
            return (
              <div key={i}>
                <h3 className="mb-2 text-sm font-semibold">{bloco.titulo}</h3>
                <ul className="space-y-3">
                  {bloco.itens.map((item) => (
                    <li key={item.rotulo} className="text-sm">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="min-w-0">
                          {item.rotulo}{" "}
                          <span className="text-xs text-muted-foreground">
                            ({item.registros} {item.registros === 1 ? "registro" : "registros"})
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums">{item.valor}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-muted" aria-hidden="true">
                        <div
                          className="h-2 rounded-full bg-secondary"
                          style={{ width: `${Math.max(2, item.fracao * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          case "vazio":
            return (
              <p key={i} className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                {bloco.texto}
              </p>
            );
          case "nota":
            return (
              <p key={i} className="text-xs leading-relaxed text-muted-foreground">
                {bloco.texto}
              </p>
            );
        }
      })}
    </div>
  );
}
