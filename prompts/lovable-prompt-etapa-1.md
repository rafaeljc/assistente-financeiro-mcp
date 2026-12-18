# Prompt para o Lovable: Etapa 1 (frontend demonstrável)

> Cole tudo abaixo da linha no Lovable.

---

**Objetivo e contexto.** Crie uma aplicação web chamada **Assistente Financeiro**, com um chat para consultar contas, saldos e transações e entender gastos em linguagem simples. É uma demonstração educacional de IA, MCP e APIs financeiras.
- **Dados:** todos os registros bancários são fictícios e vêm da Plaid Sandbox.
- **Marca:** "Assistente Financeiro" é só o nome da interface; a origem dos dados continua identificada como Plaid Sandbox.
- **O que já foi feito:** no Claude Code consultamos a documentação da Pluggy, configuramos o MCP da Plaid, criamos um Item de Sandbox com `transactions` e consultamos 14 contas e 48 transações entre 16/09/2026 e 14/12/2026. A Pluggy foi a fonte de documentação; a Plaid forneceu os dados de teste.
- **Conexão:** os MCPs locais não estão conectados a esta aplicação. Nesta etapa não há backend, credencial nem IA generativa.

**Identidade e experiência.**
- **Nome e idioma:** "Assistente Financeiro", sem persona, em português brasileiro, sem emojis.
- **Formato:** aplicativo com foco em conversa, não uma landing page, utilizável em desktop e celular.
- **Monograma:** "AF".
- **Paleta "Grafite e pedra":** sóbria, quase monocromática.

  | Uso | Cor |
  |---|---|
  | Principal (cabeçalho, balão do usuário) | `#2B2F33` |
  | Destaque (botão enviar, monograma, texto branco) | `#5E656C` |
  | Fundo | `#F3F2EF` |
  | Superfície (balões do assistente, cartões) | `#FFFFFF` |
  | Faixa de demonstração | `#E6E4DF` |
  | Texto | `#202326` |
  | Texto secundário | `#6A6E72` |
  | Bordas | `#DEDCD6` |
  | Número de disponível | `#2F6B4F` |
  | Número de dívida | `#9A5B13` |
  | Número de limite | `#6A6E72` |

  Nunca use vermelho. A cor aparece só nos números.
- **Legibilidade:** boa leitura e espaçamento confortável.
- **Faixa fixa no topo:** "Demonstração · Dados fictícios · Plaid Sandbox · referência 14/12/2026". Logo abaixo da saudação, informe: "Amostra local: 4 contas e 20 transações reais da Plaid Sandbox, de 16/09/2026 a 14/12/2026, extraídas de uma consulta com 14 contas e 48 transações."
- **Rodapé:** "Este assistente só lê dados fictícios. Nunca pede senha nem liga para você."
- **Layout:** no desktop, o histórico fica numa coluna lateral; no celular, abre por um botão no cabeçalho. Tabelas viram cartões empilhados ou têm rolagem horizontal própria.

**Saudação inicial:** "Olá! Sou o Assistente Financeiro. O que você quer entender sobre suas finanças?"
- **Sugestões clicáveis:** Mostrar minhas contas; Consultar meus saldos; Ver minhas últimas transações; Quanto gastei com alimentação?; Resumir minhas movimentações. Elas enviam o próprio texto como mensagem de verdade.
- **Campo de mensagem:** fixo, com botão de envio. Enter envia e Shift+Enter quebra a linha. Mensagens vazias ficam bloqueadas.
- **Estados:** indicador de carregamento, erros compreensíveis e histórico.
- **Formato das respostas:** texto curto, com cartões e tabelas simples dentro da conversa. Barras horizontais simples são opcionais no resumo por categoria.

**Funcionalidades.**
1. Listar contas, tipos e moedas.
2. Mostrar saldo atual e disponível por conta.
3. Separar dinheiro disponível, dívidas e limites.
4. Listar transações por período e conta.
5. Mostrar as cinco transações mais recentes.
6. Resumir movimentações por categoria.
7. Responder só com base nos dados disponíveis.
8. Iniciar nova conversa e consultar o histórico, guardado no armazenamento local, só com as mensagens.

Não inclua pagamentos, transferências, contratação de crédito nem operações de escrita.

**Regras dos dados e das respostas.**
- **Moeda:** preserve o USD no formato "US$ 1.234,56" e não converta para reais.
- **Datas:** formato dd/mm/aaaa.
- **Dívida:** saldo devedor não é dinheiro disponível. Disponível, dívidas e limites nunca se somam.
- **Campos ausentes:** exiba "Não informado".
- **Sinal:** na Plaid, valor positivo é saída e negativo é entrada. Mostre "US$ 12,00 (saída)" ou "US$ 500,00 (entrada)" e explique isso nas listas.
- **Pendentes:** ficam separadas das confirmadas nos totais.
- **Consumo:** `LOAN_PAYMENTS`, `TRANSFER_IN`, `TRANSFER_OUT` e `INCOME` não são consumo.
- **Contexto:** informe o período e a quantidade de registros analisados.
- **Nada inventado:** não invente transações, categorias, recorrências, previsões nem conclusões; datas e descrições vêm dos registros. Não simule atualização em tempo real.
- **Perguntas sem suporte:** recebem uma explicação da limitação e as sugestões.

**Arquitetura (para a Etapa 2 trocar só a fonte).**
- Coloque a amostra abaixo, com o conteúdo exato, em `src/data/amostra-plaid-sandbox.json`. Ela é a única fonte de dados.
- Crie uma camada de serviços separada da interface: `FonteDados` (com `obterContas` e `obterTransacoes`) implementada por `FonteLocal`, mais `calculos.ts`, `interpretador.ts` e `formatacao.ts`. Os componentes usam só essa camada.
- Calcule em centavos inteiros.
- Ordene por data decrescente; no empate, mantenha a ordem do arquivo.
- O campo `resumo` do JSON serve só para conferir os cálculos e nunca é exibido como fonte.

**Interpretação sem IA (palavras-chave).** Normalize a pergunta (minúsculas, sem acentos) e avalie nesta ordem:

| Ordem | Palavras na pergunta | Intenção |
|---|---|---|
| 1 | pix, transferir, transfira, pagar, pague, boleto, contratar, investir, sacar | operação não suportada |
| 2 | reais, em real, converter, cotacao | conversão de moeda: explica que fica em USD e mostra os saldos |
| 3 | divida, devo, limite, separar | disponível, dívidas e limites |
| 4 | saldo | saldos |
| 5 | ultimas, recentes | últimas 5 |
| 6 | gastei, gasto, gastos + categoria | gasto da categoria |
| 7 | resumo, resumir, movimentacoes, categorias | resumo |
| 8 | transacoes, extrato, lancamentos | lista filtrada |
| 9 | conta, contas | contas |
| 10 | qualquer outra coisa | não entendida |

**Categorias** (rótulo exibido entre parênteses):

| Palavras | Categoria |
|---|---|
| alimentacao, comida, restaurante, lanche, cafe | `FOOD_AND_DRINK` (Alimentação) |
| transporte, uber, corrida, taxi | `TRANSPORTATION` (Transporte) |
| viagem, passagem, voo | `TRAVEL` (Viagens) |
| moradia, internet, casa, servicos | `RENT_AND_UTILITIES` (Moradia e serviços) |
| compras, loja, presentes | `GENERAL_MERCHANDISE` (Compras em geral) |
| academia, cuidados, saude | `PERSONAL_CARE` (Cuidados pessoais) |

Rótulos das demais categorias: `LOAN_PAYMENTS` = "Pagamento de cartão e empréstimos"; `TRANSFER_IN` = "Transferência recebida"; `TRANSFER_OUT` = "Transferência enviada".

**Período**, sempre relativo a 14/12/2026:

| Palavras | Intervalo |
|---|---|
| ultimos N dias (até 90) | os N dias até 14/12/2026 |
| este mes, dezembro | 01/12 a 14/12/2026 |
| mes passado, novembro | 01/11 a 30/11/2026 |
| outubro | 01/10 a 31/10/2026 |
| setembro | 16/09 a 30/09/2026 |
| nada | 16/09/2026 a 14/12/2026 |
| outro período | informa o período disponível, sem números |

**Conta:**

| Palavras | Conta |
|---|---|
| business, empresarial | Business Credit Card |
| cartao, credit card | Credit Card |
| corrente, checking | Checking |
| poupanca, saving | Saving |
| nada | todas |

**Valores esperados com esta amostra (use para testar):**

| Pergunta | Resultado esperado |
|---|---|
| Saldos | Checking US$ 110,00 / US$ 100,00; Saving US$ 210,00 / US$ 200,00; Credit Card US$ 410,00 de dívida / Não informado; Business Credit Card US$ 5.020,00 de dívida / US$ 4.980,00 de crédito não usado |
| Disponível, dívidas e limites | Disponível US$ 300,00; Dívidas US$ 5.430,00; Limites US$ 12.000,00; crédito não usado por conta, fora do disponível |
| Últimas transações | tx-001 a tx-005, nesta ordem; tx-004 é "US$ 500,00 (entrada)" |
| Quanto gastei com alimentação? | US$ 516,33 em 3 transações confirmadas, de 16/09/2026 a 14/12/2026 |
| Resumir minhas movimentações | 20 registros, 0 pendentes; saídas US$ 4.660,26 (17); entradas US$ 508,44 (3); consumo US$ 2.531,76 (14); pagamentos de cartão e empréstimos US$ 2.128,50 (3), marcados como "não é consumo" |
| Transações do cartão em novembro | 5 registros: tx-009, tx-011, tx-012, tx-013 e tx-015 |

**Consumo por categoria no resumo:**

| Categoria | Registros | Total |
|---|---|---|
| Alimentação | 3 | US$ 516,33 |
| Compras em geral | 3 | US$ 268,20 |
| Cuidados pessoais | 3 | US$ 235,50 |
| Moradia e serviços | 2 | US$ 1.000,00 |
| Transporte | 2 | US$ 11,73 |
| Viagens | 1 | US$ 500,00 |

**Entradas no resumo:** Viagens US$ 500,00 (1) e Transferência recebida US$ 8,44 (2).

**Critério de honestidade do produto:** esta entrega funciona só em modo demonstrativo. Não exiba "Conectado", "Online" nem "ao vivo" e não faça nenhuma chamada a API financeira. Não apresente a amostra como se fosse a base completa de 14 contas e 48 transações.

**Critérios de aceite:**
- marca e chat como foco;
- desktop e celular utilizáveis;
- envio por botão e por Enter funcionando;
- sugestões clicáveis e mensagens vazias bloqueadas;
- contas, saldos e transações claros;
- totais iguais aos valores esperados acima;
- perguntas sem resposta tratadas sem inventar números;
- carregamento, erro e conjunto vazio previstos;
- nova conversa e histórico funcionando;
- modo de demonstração claramente identificado;
- nenhuma credencial pedida ou exposta;
- nenhuma operação bancária de escrita.

**Instrução final:** construa somente a Etapa 1. Não peça credenciais e não ative backend nem IA. Ao entregar a prévia, explique objetivamente o que já funciona e o que falta para ativar a Etapa 2 (backend com a Plaid Sandbox).

**Amostra (conteúdo exato de `src/data/amostra-plaid-sandbox.json`, dados fictícios):**

```json
{
  "meta": {
    "fonte": "Plaid Sandbox",
    "endpoints": [
      "POST https://sandbox.plaid.com/accounts/get",
      "POST https://sandbox.plaid.com/transactions/get"
    ],
    "periodo_consultado": {
      "inicio": "2026-09-16",
      "fim": "2026-12-14"
    },
    "data_referencia": "2026-12-14",
    "moeda": "USD",
    "aviso": "dados fictícios",
    "convencao_sinal": "Na Plaid, valor positivo é saída de dinheiro da conta e negativo é entrada."
  },
  "contas": [
    {
      "id": "conta-checking",
      "nome": "Plaid Checking",
      "tipo": "depository",
      "subtipo": "checking",
      "saldo_atual": 110,
      "disponivel": 100,
      "limite": null,
      "moeda": "USD"
    },
    {
      "id": "conta-saving",
      "nome": "Plaid Saving",
      "tipo": "depository",
      "subtipo": "savings",
      "saldo_atual": 210,
      "disponivel": 200,
      "limite": null,
      "moeda": "USD"
    },
    {
      "id": "conta-credit-card",
      "nome": "Plaid Credit Card",
      "tipo": "credit",
      "subtipo": "credit card",
      "saldo_atual": 410,
      "disponivel": null,
      "limite": 2000,
      "moeda": "USD"
    },
    {
      "id": "conta-business-credit-card",
      "nome": "Plaid Business Credit Card",
      "tipo": "credit",
      "subtipo": "credit card",
      "saldo_atual": 5020,
      "disponivel": 4980,
      "limite": 10000,
      "moeda": "USD"
    }
  ],
  "transacoes": [
    {
      "id": "tx-001",
      "data": "2026-12-10",
      "descricao": "CREDIT CARD 3333 PAYMENT *//",
      "valor": 25,
      "categoria": "LOAN_PAYMENTS",
      "conta": "conta-saving",
      "pending": false
    },
    {
      "id": "tx-002",
      "data": "2026-12-10",
      "descricao": "Uber",
      "valor": 5.4,
      "categoria": "TRANSPORTATION",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-003",
      "data": "2026-12-08",
      "descricao": "Touchstone Climbing",
      "valor": 78.5,
      "categoria": "PERSONAL_CARE",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-004",
      "data": "2026-12-08",
      "descricao": "United Airlines",
      "valor": -500,
      "categoria": "TRAVEL",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-005",
      "data": "2026-12-07",
      "descricao": "McDonald's",
      "valor": 12,
      "categoria": "FOOD_AND_DRINK",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-006",
      "data": "2026-12-07",
      "descricao": "Starbucks",
      "valor": 4.33,
      "categoria": "FOOD_AND_DRINK",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-007",
      "data": "2026-12-06",
      "descricao": "FUN",
      "valor": 89.4,
      "categoria": "GENERAL_MERCHANDISE",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-008",
      "data": "2026-12-05",
      "descricao": "INTRST PYMNT",
      "valor": -4.22,
      "categoria": "TRANSFER_IN",
      "conta": "conta-saving",
      "pending": false
    },
    {
      "id": "tx-009",
      "data": "2026-11-25",
      "descricao": "United Airlines",
      "valor": 500,
      "categoria": "TRAVEL",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-010",
      "data": "2026-11-23",
      "descricao": "Uber",
      "valor": 6.33,
      "categoria": "TRANSPORTATION",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-011",
      "data": "2026-11-20",
      "descricao": "Tectra Inc",
      "valor": 500,
      "categoria": "RENT_AND_UTILITIES",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-012",
      "data": "2026-11-19",
      "descricao": "AUTOMATIC PAYMENT - THANK",
      "valor": 2078.5,
      "categoria": "LOAN_PAYMENTS",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-013",
      "data": "2026-11-19",
      "descricao": "KFC",
      "valor": 500,
      "categoria": "FOOD_AND_DRINK",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-014",
      "data": "2026-11-10",
      "descricao": "CREDIT CARD 3333 PAYMENT *//",
      "valor": 25,
      "categoria": "LOAN_PAYMENTS",
      "conta": "conta-saving",
      "pending": false
    },
    {
      "id": "tx-015",
      "data": "2026-11-08",
      "descricao": "Touchstone Climbing",
      "valor": 78.5,
      "categoria": "PERSONAL_CARE",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-016",
      "data": "2026-11-06",
      "descricao": "FUN",
      "valor": 89.4,
      "categoria": "GENERAL_MERCHANDISE",
      "conta": "conta-checking",
      "pending": false
    },
    {
      "id": "tx-017",
      "data": "2026-11-05",
      "descricao": "INTRST PYMNT",
      "valor": -4.22,
      "categoria": "TRANSFER_IN",
      "conta": "conta-saving",
      "pending": false
    },
    {
      "id": "tx-018",
      "data": "2026-10-21",
      "descricao": "Tectra Inc",
      "valor": 500,
      "categoria": "RENT_AND_UTILITIES",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-019",
      "data": "2026-10-09",
      "descricao": "Touchstone Climbing",
      "valor": 78.5,
      "categoria": "PERSONAL_CARE",
      "conta": "conta-credit-card",
      "pending": false
    },
    {
      "id": "tx-020",
      "data": "2026-10-07",
      "descricao": "FUN",
      "valor": 89.4,
      "categoria": "GENERAL_MERCHANDISE",
      "conta": "conta-checking",
      "pending": false
    }
  ],
  "resumo": {
    "quantidade_transacoes": 20,
    "quantidade_pendentes": 0,
    "total_saidas": 4660.26,
    "total_entradas": 508.44,
    "soma_valores_sinal_original": 4151.82,
    "por_categoria": {
      "FOOD_AND_DRINK": {
        "registros": 3,
        "soma_valores": 516.33
      },
      "GENERAL_MERCHANDISE": {
        "registros": 3,
        "soma_valores": 268.2
      },
      "LOAN_PAYMENTS": {
        "registros": 3,
        "soma_valores": 2128.5
      },
      "PERSONAL_CARE": {
        "registros": 3,
        "soma_valores": 235.5
      },
      "RENT_AND_UTILITIES": {
        "registros": 2,
        "soma_valores": 1000.0
      },
      "TRANSFER_IN": {
        "registros": 2,
        "soma_valores": -8.44
      },
      "TRANSPORTATION": {
        "registros": 2,
        "soma_valores": 11.73
      },
      "TRAVEL": {
        "registros": 2,
        "soma_valores": 0.0
      }
    },
    "por_conta": {
      "conta-checking": {
        "registros": 8,
        "soma_valores": -203.74
      },
      "conta-credit-card": {
        "registros": 8,
        "soma_valores": 4314.0
      },
      "conta-saving": {
        "registros": 4,
        "soma_valores": 41.56
      }
    }
  }
}
```
