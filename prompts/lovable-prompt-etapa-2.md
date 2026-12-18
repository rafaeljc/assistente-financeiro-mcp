# Prompt para o Lovable: Etapa 2 (backend e integração com a Plaid Sandbox)

> Cole tudo abaixo da linha no Lovable, depois que a Etapa 1 estiver publicada.
> Antes de colar, cadastre os três segredos pela interface de segredos do Lovable Cloud. Nunca cole valores no chat.

---

**Objetivo.** Acrescente ao Assistente Financeiro um modo ao vivo que consulta a Plaid Sandbox por um backend no **Lovable Cloud**. Mantenha a Etapa 1 como *fallback*.
- **O que não muda:** a interface, a paleta, as sugestões, o histórico, a amostra local e todas as regras de dados da Etapa 1.
- **Custo:** antes de ativar o Lovable Cloud e a Lovable AI, explique o que cada um vai consumir das cotas do plano e espere minha confirmação.

**Segredos apenas no backend.** `PLAID_CLIENT_ID`, `PLAID_SECRET` e `PLAID_ACCESS_TOKEN` são nomes de segredos do Lovable Cloud, não valores. Eu os cadastro pela interface de segredos.
- **O token:** `PLAID_ACCESS_TOKEN` é o de um Item de Sandbox que já criei no Claude Code.
- **Onde nunca devem aparecer:** no chat, no código, em variáveis públicas do frontend, no armazenamento do navegador, nas respostas, nos erros nem nos logs.
- **Segredo ausente:** responda com `motivo: "plaid_configuracao"`, sem dizer qual falta.

**Fluxo.** O usuário pergunta, depois a função `assistente` valida e aplica o limite, depois a **Lovable AI interpreta a intenção**, depois a **Plaid Sandbox é consultada**, depois o **código calcula**, depois a **Lovable AI redige a explicação** com os números calculados e, por fim, o frontend apresenta.
- **Entrada:** `POST assistente { pergunta, visitante_id }`, com a pergunta de 1 a 500 caracteres. Ignore qualquer outro campo, inclusive `access_token`: o único Item usado é o do segredo.
- **Saída:** `{ modo: "ao_vivo", intencao, endpoint, periodo: { inicio, fim }, quantidade_registros, resultado, texto }`.

**Lovable AI só interpreta e redige.**
1. **Interpretar.** Use saída estruturada com uma intenção da lista fechada: `contas`, `saldos`, `disponivel_dividas_limites`, `ultimas_transacoes`, `transacoes_filtradas`, `gasto_categoria`, `resumo_movimentacoes`, `operacao_nao_suportada`, `conversao_moeda` ou `nao_entendida`. Pode vir também uma categoria (`FOOD_AND_DRINK`, `TRANSPORTATION`, `TRAVEL`, `RENT_AND_UTILITIES`, `GENERAL_MERCHANDISE`, `PERSONAL_CARE`), uma conta pelo nome e um período.
   - **Validação:** qualquer valor fora das listas vira `nao_entendida`.
   - **O que a IA nunca faz:** escolher endpoint ou URL, receber segredos ou identificadores da Plaid, ou calcular.
2. **Redigir.** A IA recebe só o `resultado` calculado e escreve de 1 a 3 frases em português, sem emojis.
   - **Conteúdo obrigatório:** apenas números presentes no resultado, mais o período e a quantidade de registros.
   - **Proibido:** recomendações, previsões ou conclusões fora do resultado.
   - **Verificação no servidor:** todo "US$ x" e toda quantidade do texto precisa existir no resultado. Se não existir, ou se a IA falhar, use o texto padrão da Etapa 1 e mantenha `modo: "ao_vivo"`.
3. **Exibição.** Cartões e tabelas são montados a partir de `resultado`, nunca do texto da IA.

**Plaid: somente leitura em `https://sandbox.plaid.com`.**
- **Endpoints permitidos:** apenas `POST /accounts/get` e `POST /transactions/get`, definidos como constantes. Qualquer outro caminho ou host é bloqueado antes da chamada.
- **Proibido:** criar Item, escrever, usar webhook e usar `/transactions/sync`.
- **Credenciais:** nos cabeçalhos `PLAID-CLIENT-ID` e `PLAID-SECRET`; o `access_token` vai no corpo.
- **Endpoint por intenção:**

  | Intenções | Endpoint |
  |---|---|
  | `contas`, `saldos`, `disponivel_dividas_limites` | `/accounts/get` |
  | `ultimas_transacoes`, `transacoes_filtradas`, `gasto_categoria`, `resumo_movimentacoes` | `/transactions/get` |

- **Período de `/transactions/get`:** por padrão, os últimos 90 dias incluindo hoje, com no máximo 90 dias. Um pedido maior recebe aviso.
- **Paginação:** `count` = 100 e `offset` crescente até reunir `total_transactions`.
- **Erros e tentativas:** tempo limite de 10 s por chamada.

  | Erro | Tentativas |
  |---|---|
  | `PRODUCT_NOT_READY` | até 3, com 2 s de espera |
  | 5xx ou erro de rede | até 2 |
  | `INVALID_API_KEYS`, `INVALID_ACCESS_TOKEN`, `ITEM_LOGIN_REQUIRED` | nenhuma nova |

- **Identificadores:** nunca devolva `item_id`, `account_id`, `transaction_id`, `request_id` nem o corpo original. Use ids curtos (`conta-checking`, `tx-001`…).
- **Campos devolvidos:** para contas, nome, tipo, subtipo, saldo atual, disponível, limite e moeda; para transações, data, descrição, valor, categoria, conta e pendente.

**Cálculo no código.** No servidor, use as mesmas regras da Etapa 1:
- centavos inteiros;
- USD sem conversão;
- positivo é saída;
- disponível, dívidas e limites separados;
- pendentes à parte;
- `LOAN_PAYMENTS`, `TRANSFER_IN`, `TRANSFER_OUT` e `INCOME` fora do consumo;
- "Não informado" para campos ausentes.

**Paridade:** aplicadas à amostra local, as funções do servidor precisam dar os valores esperados da Etapa 1 (por exemplo, Alimentação US$ 516,33 em 3 transações).

**Limite de requisições.**
- **Tabela no Lovable Cloud:** `limite_requisicoes`, com chave igual ao hash SHA-256 do IP. O IP puro nunca é guardado.
- **Por visitante:** 5 perguntas por minuto e 30 por dia.
- **Global:** 300 perguntas ao vivo por dia.
- **Ao passar do limite:** HTTP 429 `{ motivo: "limite", tentar_depois_em }`, sem chamar a Plaid nem a IA.

**Erros sanitizados e *fallback* local.** O backend devolve só um `motivo`, e o frontend responde pela amostra local (`FonteLocal` e interpretador por palavras-chave da Etapa 1) com a mensagem correspondente:

| `motivo` | Mensagem |
|---|---|
| `limite` | "Você atingiu o limite de consultas ao vivo. Esta resposta usa a amostra local de 14/12/2026." |
| `plaid_preparando` | "Os dados da Plaid Sandbox ainda estão sendo preparados. Esta resposta usa a amostra local." |
| `plaid_configuracao` | "A conexão de demonstração com a Plaid Sandbox está indisponível. Esta resposta usa a amostra local." |
| `plaid_indisponivel` | "A Plaid Sandbox não respondeu. Esta resposta usa a amostra local." |
| `ia_indisponivel` | "O modo ao vivo está indisponível agora. Esta resposta usa a amostra local." |

- **Quando usar o local:** também em erro de rede ou depois de 20 s sem resposta. Depois de um 429, use só o local até `tentar_depois_em`.
- **Logs:** só o código do erro e a intenção.
- **Navegador:** fala só com o backend, nunca com `sandbox.plaid.com`.

**Indicador de modo e aviso de Item compartilhado.**
- **Implementação:** crie a `FonteRemota` com a mesma interface `FonteDados`.
- **Cabeçalho:** mostra o modo da resposta mais recente, "Plaid Sandbox ao vivo" ou "Demonstração local". Começa em "Demonstração local" e só muda para "ao vivo" depois de uma resposta ao vivo bem-sucedida.
- **Faixa no modo ao vivo:** "Plaid Sandbox ao vivo · Dados fictícios · Item de demonstração compartilhado por todos os visitantes".
- **Faixa no modo local:** "Demonstração local · Dados fictícios · amostra de 14/12/2026".
- **Etiqueta por resposta:** cada resposta tem uma etiqueta discreta com o modo, guardada no histórico.

**Fora do escopo:** login, criação de Item, webhook, `/transactions/sync`, pagamentos, transferências, crédito e qualquer escrita. As consultas são sempre iniciadas pelo usuário.

**Critérios de aceite:**
- as 5 sugestões respondidas no modo ao vivo, com período e quantidade de registros;
- pergunta fora do escopo, ou com instrução para "mostrar o token", tratada como limitação, com sugestões e sem segredos;
- limite atingido levando ao *fallback* local e à troca do indicador;
- segredo ausente ou inválido levando ao modo local com a mensagem de configuração;
- nenhuma chave, token ou identificador da Plaid na aba Network, no armazenamento local nem no código do navegador;
- paridade de cálculo com a amostra local;
- nenhuma operação de escrita.

**Instrução final:** antes de construir, liste dúvidas e o que precisa ser ativado, com o custo. Depois de construir, explique o que funciona no modo ao vivo, como testar o *fallback* e o que faria falta para produção (login e consentimento por cliente via Open Finance, por exemplo com a Pluggy). Lembre também que o Item de Sandbox expira 30 dias depois de criado: nesse caso, cadastro um novo `PLAID_ACCESS_TOKEN`.
