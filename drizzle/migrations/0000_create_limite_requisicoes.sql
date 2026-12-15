CREATE TABLE public.limite_requisicoes (
  chave text NOT NULL,
  janela text NOT NULL,
  inicio timestamptz NOT NULL,
  quantidade integer NOT NULL DEFAULT 0,
  PRIMARY KEY (chave, janela)
);

CREATE INDEX limite_requisicoes_inicio_idx ON public.limite_requisicoes (inicio);

GRANT ALL ON public.limite_requisicoes TO service_role;

ALTER TABLE public.limite_requisicoes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.registrar_requisicao(p_chave text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  agora timestamptz := now();
  inicio_minuto timestamptz := date_trunc('minute', agora);
  inicio_dia timestamptz := date_trunc('day', agora AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  q_minuto integer;
  q_dia integer;
  q_global integer;
BEGIN
  IF p_chave IS NULL OR p_chave !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'chave invalida';
  END IF;

  DELETE FROM public.limite_requisicoes WHERE inicio < agora - interval '2 days';

  INSERT INTO public.limite_requisicoes AS l (chave, janela, inicio, quantidade)
  VALUES
    (p_chave, 'minuto', inicio_minuto, 0),
    (p_chave, 'dia', inicio_dia, 0),
    ('global', 'dia', inicio_dia, 0)
  ON CONFLICT (chave, janela) DO UPDATE
    SET quantidade = CASE WHEN l.inicio < EXCLUDED.inicio THEN 0 ELSE l.quantidade END,
        inicio = GREATEST(l.inicio, EXCLUDED.inicio);

  SELECT quantidade INTO q_minuto FROM public.limite_requisicoes WHERE chave = p_chave AND janela = 'minuto';
  SELECT quantidade INTO q_dia FROM public.limite_requisicoes WHERE chave = p_chave AND janela = 'dia';
  SELECT quantidade INTO q_global FROM public.limite_requisicoes WHERE chave = 'global' AND janela = 'dia';

  IF q_dia >= 30 OR q_global >= 300 THEN
    RETURN jsonb_build_object('permitido', false, 'tentar_depois_em', inicio_dia + interval '1 day');
  END IF;
  IF q_minuto >= 5 THEN
    RETURN jsonb_build_object('permitido', false, 'tentar_depois_em', inicio_minuto + interval '1 minute');
  END IF;

  UPDATE public.limite_requisicoes
    SET quantidade = quantidade + 1
    WHERE (chave = p_chave AND janela IN ('minuto', 'dia')) OR (chave = 'global' AND janela = 'dia');

  RETURN jsonb_build_object('permitido', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_requisicao(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_requisicao(text) TO service_role;