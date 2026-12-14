# agente-financeiro-mcp

Construa a aplicação descrita na especificação anexada (Objetivo e contexto. Crie uma aplicação web (pasted).md), seguindo-a exatamente, inclusive o conteúdo exato da amostra em src/data/amostra-plaid-sandbox.json, os valores esperados e a instrução final (somente a Etapa 1, sem backend, sem IA, sem credenciais; ao entregar, explicar o que funciona e o que falta para a Etapa 2).

Decisões acordadas com o usuário para resolver ambiguidades da especificação:

Interpretador
1. Comparar palavras inteiras (após normalizar), não trechos, aceitando plural e flexões simples ("conta/contas", "transacao/transacoes", "gasto/gastos"). Assim "paguei" não casa com "pague", "devolucao" não casa com "devo", "contar" não casa com "conta", "cafeteria" não casa com "cafe".
2. "Gastei/gasto/gastos" sem categoria: mostrar o consumo total do período por categoria (como no resumo).
3. Várias categorias na pergunta: responder sobre todas, uma linha por categoria.
4. Filtros de período e conta valem para lista, gastos, resumo e últimas 5; nos saldos só o filtro de conta; em "Disponível, dívidas e limites" nenhum filtro.
5. Testar "business/empresarial" antes de "cartao/credit card". O Business não tem transações na amostra: mostrar estado de conjunto vazio.
6. "Outro período" = meses de janeiro a agosto, anos, "ano passado", "ultimos N dias" com N > 90. N só em algarismos.
7. "Últimos N dias" inclui 14/12/2026 como dia 1 (ex.: 7 dias = 08/12 a 14/12; 90 dias = 16/09 a 14/12).
8. Lista sem filtro mostra os 20 registros.

Dados
9. Nunca calcular crédito não usado: Credit Card mostra "Não informado" nos saldos e em "dívidas e limites".
10. Gasto de categoria conta só saídas confirmadas (Viagens = US$ 500,00), com observação quando houver entrada na mesma categoria (houve entrada de US$ 500,00).
11. Seguir a regra de sinal da Plaid ao pé da letra (tx-012 é saída) e marcar LOAN_PAYMENTS como "não é consumo".
12. Rótulo de INCOME = "Renda"; categoria desconhecida mostra o código bruto.

Interface
13. Valores de transação em cor de texto normal, com rótulo "(entrada)"/"(saída)"; cor só para disponível, dívida e limite.
14. Botão enviar e monograma em #5E656C com texto branco.
15. Faixa de demonstração acima do cabeçalho grafite, ambos fixos.
16. Aviso da amostra como bloco discreto logo abaixo da saudação, repetido em cada nova conversa, com o texto "Amostra local: 4 contas e 20 transações da Plaid Sandbox, de 16/09/2026 a 14/12/2026, extraídas de uma consulta com 14 contas e 48 transações." (sem a palavra "reais").
17. Tabelas viram cartões empilhados no celular; incluir barras horizontais simples no resumo por categoria.

Histórico e estados
18. Armazenamento local guarda só as perguntas e respostas em texto; ao reabrir uma conversa, as respostas são recalculadas a partir da amostra. Nenhum dado bruto no armazenamento local.
19. Título da conversa = primeira pergunta; botão para excluir conversa; sem limite de quantidade.
20. Atraso curto fixo (~400 ms) para exibir o indicador de carregamento, sem simular dados ao vivo. Erros tratados: falha ao ler a amostra e armazenamento local cheio ou corrompido.

Arquitetura
21. FonteDados com obterContas e obterTransacoes retornando Promise, para a Etapa 2 trocar só a fonte.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://assistente-financeiro-mcp.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/888eea46-b704-4d44-aeb2-6f7e502e88c3).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
