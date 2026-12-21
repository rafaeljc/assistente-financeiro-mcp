import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { History, Plus, SendHorizontal, Trash2 } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { atender, ROTULO_MODO, type Atendimento, type Modo } from "@/servicos/assistente";
import { FonteLocal } from "@/servicos/fonte-local";
import type { FonteDados } from "@/servicos/fonte-dados";
import { FonteRemota } from "@/servicos/fonte-remota";
import {
  idDoVisitante,
  lerConversas,
  salvarConversas,
  type Conversa,
  type MensagemGuardada,
} from "@/servicos/historico";
import { responder, SUGESTOES, type Resposta } from "@/servicos/responder";

import { Blocos } from "./Blocos";

// A amostra local é o fallback; a fonte remota consulta o backend (criada só no navegador).
const fonte: FonteDados = new FonteLocal();
let remota: FonteRemota | null = null;

function fonteRemota(): FonteRemota {
  remota ??= new FonteRemota(idDoVisitante());
  return remota;
}

const FAIXAS: Record<Modo, string> = {
  ao_vivo: "Plaid Sandbox ao vivo · Dados fictícios · Item de demonstração compartilhado por todos os visitantes",
  local: "Demonstração local · Dados fictícios · amostra de 14/12/2026",
};

const ATRASO_MS = 400;
const ERRO_AMOSTRA =
  "Não foi possível ler a amostra local de dados, então não mostro nenhum valor. Tente novamente.";
const AVISO_AMOSTRA =
  "Amostra local: 4 contas e 20 transações da Plaid Sandbox, de 16/09/2026 a 14/12/2026, extraídas de uma consulta com 14 contas e 48 transações.";

interface Item {
  id: string;
  pergunta: string;
  estado: "carregando" | "pronta" | "erro";
  resposta?: Resposta;
  modo?: Modo;
  aviso?: string;
  detalhe?: string;
}

function novoId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function calcular(pergunta: string): Promise<Atendimento | null> {
  try {
    return await atender(pergunta, fonte, fonteRemota());
  } catch {
    return null;
  }
}

/** Ao reabrir: resposta local é recalculada da amostra; resposta ao vivo volta só como texto guardado. */
async function reabrir(mensagem: MensagemGuardada): Promise<Atendimento | null> {
  if (mensagem.modo === "ao_vivo") {
    return {
      modo: "ao_vivo",
      resposta: { texto: mensagem.resposta, blocos: [], sugestoes: false },
      detalhe: mensagem.detalhe
        ? `${mensagem.detalhe} · Resposta guardada; pergunte de novo para consultar outra vez`
        : "Resposta guardada; pergunte de novo para consultar outra vez",
    };
  }
  try {
    return {
      modo: "local",
      resposta: await responder(mensagem.pergunta, fonte),
      ...(mensagem.aviso ? { aviso: mensagem.aviso } : {}),
    };
  } catch {
    return null;
  }
}

function comAtendimento(item: Item, a: Atendimento | null): Item {
  if (!a) return { id: item.id, pergunta: item.pergunta, estado: "erro" };
  return {
    id: item.id,
    pergunta: item.pergunta,
    estado: "pronta",
    resposta: a.resposta,
    modo: a.modo,
    ...(a.aviso ? { aviso: a.aviso } : {}),
    ...(a.detalhe ? { detalhe: a.detalhe } : {}),
  };
}

function Monograma() {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-sm font-semibold text-secondary-foreground"
    >
      AF
    </span>
  );
}

function Sugestoes({ aoEscolher, desativado }: { aoEscolher: (t: string) => void; desativado: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {SUGESTOES.map((sugestao) => (
        <button
          key={sugestao}
          type="button"
          disabled={desativado}
          onClick={() => aoEscolher(sugestao)}
          className="rounded-full border bg-card px-3 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:opacity-60"
        >
          {sugestao}
        </button>
      ))}
    </div>
  );
}

function BalaoAssistente({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full max-w-full rounded-2xl rounded-tl-sm border bg-card px-4 py-3 shadow-xs">
      {children}
    </div>
  );
}

function ListaHistorico({
  conversas,
  ativaId,
  aoAbrir,
  aoExcluir,
  aoNova,
}: {
  conversas: Conversa[];
  ativaId: string | null;
  aoAbrir: (id: string) => void;
  aoExcluir: (id: string) => void;
  aoNova: () => void;
}) {
  const [confirmando, setConfirmando] = useState<string | null>(null);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="p-3">
        <button
          type="button"
          onClick={aoNova}
          className="flex w-full items-center justify-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <Plus className="size-4" aria-hidden="true" />
          Nova conversa
        </button>
      </div>
      <h2 className="px-4 pb-2 text-xs font-medium text-muted-foreground">Histórico</h2>
      {conversas.length === 0 ? (
        <p className="px-4 text-sm leading-relaxed text-muted-foreground">
          Nenhuma conversa guardada ainda. As conversas ficam só neste navegador.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          {conversas.map((conversa) => (
            <li
              key={conversa.id}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-lg",
                conversa.id === ativaId ? "bg-accent" : "hover:bg-accent/60",
              )}
            >
              <button
                type="button"
                onClick={() => aoAbrir(conversa.id)}
                aria-current={conversa.id === ativaId ? "true" : undefined}
                className="min-w-0 truncate rounded-lg px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
              >
                {conversa.titulo}
              </button>
              {confirmando === conversa.id ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmando(null);
                    aoExcluir(conversa.id);
                  }}
                  onBlur={() => setConfirmando(null)}
                  className="mr-1 rounded-md px-2 py-1 text-xs font-medium text-divida hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  Confirmar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmando(conversa.id)}
                  aria-label={`Excluir conversa: ${conversa.titulo}`}
                  className="mr-1 rounded-md p-1.5 text-muted-foreground hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AssistenteFinanceiro() {
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [ativaId, setAtivaId] = useState<string | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [rascunho, setRascunho] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  // Começa em "Demonstração local" e só muda depois de uma resposta ao vivo bem-sucedida.
  const [modo, setModo] = useState<Modo>("local");

  const conversasRef = useRef<Conversa[]>([]);
  const ativaRef = useRef<string | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);

  const ocupado = itens.some((item) => item.estado === "carregando");

  useEffect(() => {
    const leitura = lerConversas();
    conversasRef.current = leitura.conversas;
    setConversas(leitura.conversas);
    if (leitura.problema === "corrompido") {
      setAviso(
        "O histórico guardado neste navegador estava ilegível e foi ignorado. As próximas conversas serão guardadas normalmente.",
      );
    } else if (leitura.problema === "indisponivel") {
      setAviso("Este navegador não permite guardar o histórico. As conversas valem só para esta visita.");
    }
  }, []);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [itens]);

  const guardar = useCallback((novas: Conversa[]) => {
    conversasRef.current = novas;
    setConversas(novas);
    if (!salvarConversas(novas)) {
      setAviso(
        "Não foi possível guardar o histórico neste navegador (armazenamento cheio ou bloqueado). A conversa continua, mas pode não aparecer depois.",
      );
    }
  }, []);

  const registrar = useCallback(
    (conversaId: string, pergunta: string, a: Atendimento | null) => {
      const mensagem: MensagemGuardada = a
        ? {
            pergunta,
            resposta: a.resposta.texto,
            modo: a.modo,
            ...(a.aviso ? { aviso: a.aviso } : {}),
            ...(a.detalhe ? { detalhe: a.detalhe } : {}),
          }
        : { pergunta, resposta: ERRO_AMOSTRA, modo: "local" };
      const existente = conversasRef.current.find((conversa) => conversa.id === conversaId);
      if (existente) {
        guardar(
          conversasRef.current.map((conversa) =>
            conversa.id === conversaId
              ? { ...conversa, mensagens: [...conversa.mensagens, mensagem] }
              : conversa,
          ),
        );
      } else {
        guardar([
          {
            id: conversaId,
            titulo: pergunta,
            criadaEm: new Date().toISOString(),
            mensagens: [mensagem],
          },
          ...conversasRef.current,
        ]);
      }
    },
    [guardar],
  );

  const enviar = useCallback(
    async (texto: string) => {
      const pergunta = texto.trim();
      if (!pergunta || ocupado) return;
      const conversaId = ativaRef.current ?? novoId();
      ativaRef.current = conversaId;
      setAtivaId(conversaId);
      const id = novoId();
      setItens((atuais) => [...atuais, { id, pergunta, estado: "carregando" }]);
      setRascunho("");

      // Atraso curto e fixo só para o indicador de carregamento aparecer.
      const [resposta] = await Promise.all([calcular(pergunta), esperar(ATRASO_MS)]);
      registrar(conversaId, pergunta, resposta);
      if (resposta) setModo(resposta.modo);
      if (ativaRef.current !== conversaId) return;
      setItens((atuais) => atuais.map((item) => (item.id !== id ? item : comAtendimento(item, resposta))));
    },
    [ocupado, registrar],
  );

  const tentarDeNovo = useCallback(async (id: string, pergunta: string) => {
    const conversaId = ativaRef.current;
    setItens((atuais) =>
      atuais.map((item) => (item.id === id ? { id, pergunta, estado: "carregando" } : item)),
    );
    const [resposta] = await Promise.all([calcular(pergunta), esperar(ATRASO_MS)]);
    if (resposta) setModo(resposta.modo);
    if (ativaRef.current !== conversaId) return;
    setItens((atuais) => atuais.map((item) => (item.id !== id ? item : comAtendimento(item, resposta))));
  }, []);

  const novaConversa = useCallback(() => {
    ativaRef.current = null;
    setAtivaId(null);
    setItens([]);
    setGavetaAberta(false);
    campoRef.current?.focus();
  }, []);

  // Só o texto fica guardado. Reabrir nunca dispara consulta ao vivo.
  const abrir = useCallback(async (id: string) => {
    const conversa = conversasRef.current.find((c) => c.id === id);
    if (!conversa) return;
    ativaRef.current = id;
    setAtivaId(id);
    setGavetaAberta(false);
    const base: Item[] = conversa.mensagens.map((mensagem, indice) => ({
      id: `${id}-${indice}`,
      pergunta: mensagem.pergunta,
      estado: "carregando",
    }));
    setItens(base);
    const respostas = await Promise.all(conversa.mensagens.map(reabrir));
    if (ativaRef.current !== id) return;
    setItens(base.map((item, indice) => comAtendimento(item, respostas[indice] ?? null)));
  }, []);

  const excluir = useCallback(
    (id: string) => {
      guardar(conversasRef.current.filter((conversa) => conversa.id !== id));
      if (ativaRef.current === id) {
        ativaRef.current = null;
        setAtivaId(null);
        setItens([]);
      }
    },
    [guardar],
  );

  function aoSubmeter(evento: FormEvent) {
    evento.preventDefault();
    void enviar(rascunho);
  }

  function aoTeclar(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key === "Enter" && !evento.shiftKey && !evento.nativeEvent.isComposing) {
      evento.preventDefault();
      void enviar(rascunho);
    }
  }

  const historico = (
    <ListaHistorico
      conversas={conversas}
      ativaId={ativaId}
      aoAbrir={(id) => void abrir(id)}
      aoExcluir={excluir}
      aoNova={novaConversa}
    />
  );

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <p className="shrink-0 bg-muted px-3 py-1.5 text-center text-xs text-foreground">
        {FAIXAS[modo]}
      </p>

      <header className="flex shrink-0 items-center gap-3 bg-primary px-3 py-3 text-primary-foreground sm:px-5">
        <Monograma />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold sm:text-lg">
          Assistente Financeiro
        </h1>
        <span
          data-testid="modo-atual"
          className="shrink-0 rounded-full border border-primary-foreground/30 px-2.5 py-1 text-xs"
        >
          {ROTULO_MODO[modo]}
        </span>
        <button
          type="button"
          onClick={() => setGavetaAberta(true)}
          className="flex items-center gap-2 rounded-lg border border-primary-foreground/30 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary-foreground focus-visible:outline-hidden md:hidden"
        >
          <History className="size-4" aria-hidden="true" />
          Histórico
        </button>
      </header>

      <Sheet open={gavetaAberta} onOpenChange={setGavetaAberta}>
        <SheetContent side="left" className="w-[85vw] max-w-sm gap-0 p-0">
          <SheetHeader className="border-b">
            <SheetTitle>Conversas</SheetTitle>
            <SheetDescription>Guardadas só neste navegador.</SheetDescription>
          </SheetHeader>
          {historico}
        </SheetContent>
      </Sheet>

      <div className="flex min-h-0 flex-1">
        <aside aria-label="Conversas" className="hidden w-72 shrink-0 border-r bg-card md:block">
          {historico}
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-3 py-5 sm:px-6">
              {aviso ? (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm"
                >
                  <p>{aviso}</p>
                  <button
                    type="button"
                    onClick={() => setAviso(null)}
                    className="shrink-0 text-xs font-medium underline underline-offset-2"
                  >
                    Fechar
                  </button>
                </div>
              ) : null}

              <BalaoAssistente>
                <p className="leading-relaxed">
                  Olá! Sou o Assistente Financeiro. O que você quer entender sobre suas finanças?
                </p>
              </BalaoAssistente>
              <p className="rounded-lg border border-dashed px-4 py-2.5 text-xs leading-relaxed text-muted-foreground">
                {AVISO_AMOSTRA}
              </p>
              {itens.length === 0 ? (
                <Sugestoes aoEscolher={(t) => void enviar(t)} desativado={ocupado} />
              ) : null}

              {itens.map((item) => (
                <div key={item.id} className="flex flex-col gap-3">
                  <div className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 whitespace-pre-wrap text-primary-foreground">
                    {item.pergunta}
                  </div>
                  <BalaoAssistente>
                    {item.estado === "carregando" ? (
                      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span className="flex gap-1" aria-hidden="true">
                          <span className="size-1.5 animate-pulse rounded-full bg-secondary" />
                          <span className="size-1.5 animate-pulse rounded-full bg-secondary [animation-delay:150ms]" />
                          <span className="size-1.5 animate-pulse rounded-full bg-secondary [animation-delay:300ms]" />
                        </span>
                        Consultando os dados
                      </p>
                    ) : item.estado === "erro" || !item.resposta ? (
                      <div role="alert" className="space-y-3">
                        <p className="leading-relaxed">{ERRO_AMOSTRA}</p>
                        <button
                          type="button"
                          onClick={() => void tentarDeNovo(item.id, item.pergunta)}
                          className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-accent"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {item.aviso ? (
                          <p className="rounded-lg border border-dashed px-3 py-2 text-sm leading-relaxed text-muted-foreground">
                            {item.aviso}
                          </p>
                        ) : null}
                        <p className="leading-relaxed whitespace-pre-line">{item.resposta.texto}</p>
                        {item.resposta.blocos.length > 0 ? (
                          <Blocos blocos={item.resposta.blocos} />
                        ) : null}
                        {item.resposta.sugestoes ? (
                          <Sugestoes aoEscolher={(t) => void enviar(t)} desativado={ocupado} />
                        ) : null}
                        <p data-testid="etiqueta-modo" className="text-xs text-muted-foreground">
                          {ROTULO_MODO[item.modo ?? "local"]}
                          {item.detalhe ? ` · ${item.detalhe}` : ""}
                        </p>
                      </div>
                    )}
                  </BalaoAssistente>
                </div>
              ))}
              <div ref={fimRef} />
            </div>
          </div>

          <div className="shrink-0 border-t bg-background">
            <form
              onSubmit={aoSubmeter}
              className="mx-auto flex w-full max-w-4xl items-end gap-2 px-3 pt-3 sm:px-6"
            >
              <label htmlFor="mensagem" className="sr-only">
                Mensagem
              </label>
              <textarea
                id="mensagem"
                ref={campoRef}
                rows={1}
                value={rascunho}
                onChange={(evento) => setRascunho(evento.target.value)}
                onKeyDown={aoTeclar}
                placeholder="Pergunte sobre contas, saldos ou transações"
                className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border bg-card px-4 py-2.5 text-base leading-relaxed placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden [field-sizing:content]"
              />
              <button
                type="submit"
                disabled={!rascunho.trim() || ocupado}
                className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:opacity-50"
              >
                <SendHorizontal className="size-4" aria-hidden="true" />
                Enviar
              </button>
            </form>
            <p className="mx-auto max-w-4xl px-3 py-2 text-center text-xs text-muted-foreground sm:px-6">
              Este assistente só lê dados fictícios. Nunca pede senha nem liga para você.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
