// Limite de requisições: a tabela guarda só o hash SHA-256 do IP; o IP puro é descartado aqui.

export async function hashDoIp(ip: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function ipDoPedido(cabecalhos: Headers): string {
  const direto = cabecalhos.get("cf-connecting-ip")?.trim();
  if (direto) return direto;
  const encaminhado = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim();
  return encaminhado || "desconhecido";
}

export type Decisao = { permitido: true } | { permitido: false; tentarDepoisEm: string };

/** 5 por minuto e 30 por dia por visitante; 300 por dia no total. Contado no banco, de forma atômica. */
export async function registrarRequisicao(cabecalhos: Headers): Promise<Decisao> {
  const chave = await hashDoIp(ipDoPedido(cabecalhos));
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("registrar_requisicao", { p_chave: chave });
  if (error) throw new Error("LIMITE_INDISPONIVEL");
  const dados = typeof data === "object" && data !== null && !Array.isArray(data) ? data : {};
  if (dados["permitido"] === true) return { permitido: true };
  const quando = dados["tentar_depois_em"];
  if (typeof quando !== "string") throw new Error("LIMITE_INDISPONIVEL");
  return { permitido: false, tentarDepoisEm: new Date(quando).toISOString() };
}
