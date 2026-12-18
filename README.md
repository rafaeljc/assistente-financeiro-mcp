# Assistente Financeiro

Assistente em formato de chat para acompanhar as finanças pessoais. Responde sobre contas, saldos e transações, no computador ou no celular, sempre que for preciso conferir o saldo, ver quanto foi gasto no mês ou checar as últimas movimentações.

**Demo:** https://assistente-financeiro-mcp.lovable.app

> Todos os dados são fictícios e vêm da Plaid Sandbox.

## Como funciona

Faça uma pergunta, por exemplo "quanto gastei com alimentação?", ou selecione uma das sugestões da tela inicial. O assistente entende o pedido, faz as contas e responde em linguagem simples, com tabelas e cartões que organizam os valores. Toda resposta informa o período analisado e quantos registros foram considerados, para deixar claro de onde vem cada número.

| Pergunta | Endpoint da Plaid | Campos |
|---|---|---|
| Contas | `/accounts/get` | `name`, `type`, `subtype`, `iso_currency_code` |
| Saldos, dívidas e limites | `/accounts/get` | `balances.current`, `balances.available`, `balances.limit` |
| Transações | `/transactions/get` | `date`, `merchant_name` ou `name`, `amount`, `pending` |
| Gastos por categoria | `/transactions/get` | `amount`, `personal_finance_category`, `pending` |

Os valores aparecem em USD, como a Plaid devolve. Pela convenção da Plaid, valor positivo é saída e negativo é entrada.

## Origem dos dados

Com o MCP da Plaid, foi criado um Item de Sandbox, e a consulta à API retornou 14 contas e 48 transações. Dessa consulta saiu uma amostra de 4 contas e 20 transações, sem token e sem identificadores da conexão: [`src/data/amostra-plaid-sandbox.json`](src/data/amostra-plaid-sandbox.json).

O MCP da Pluggy foi usado para consultar a documentação da Pluggy sobre Open Finance.

### Configuração dos MCPs

```bash
# Pluggy (documentação, sem chave)
claude mcp add --transport http --scope user pluggy https://mcp.pluggy.ai/mcp

# Plaid (requer uv; chaves de Sandbox em Developers > Keys)
claude mcp add --scope user plaid \
  -e PLAID_CLIENT_ID=<SEU_CLIENT_ID> \
  -e PLAID_SECRET=<SEU_SECRET_DE_SANDBOX> \
  -- "$(command -v uvx)" mcp-server-plaid
```

O escopo `user` mantém as chaves fora da pasta do projeto. Para verificar, rode `/mcp` numa sessão nova.

## Construção

A especificação foi escrita com o Claude Code no formato OpenSpec. Os prompts enviados ao Lovable estão em [`prompts/`](prompts/).

Os prompts foram enviados primeiro no modo chat, com os pontos ambíguos resolvidos antes da implementação.

**Stack:** TanStack Start, React, TypeScript, Tailwind CSS e Vitest.

## Execução local

```bash
npm install
npm run dev     # servidor de desenvolvimento
npm test        # testes
```
