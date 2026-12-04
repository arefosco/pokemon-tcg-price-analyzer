# Pokémon TCG Price Analyzer: arbitragem de preços entre mercados

🇧🇷 Português · [🇺🇸 English](README.en.md)

![Dashboard rodando localmente](docs/img/dashboard.png)
<sub>App rodando localmente em 02/12/2026, com dados reais da pokemontcg.io e cotação PTAX do dia.</sub>

## Problema de negócio

A mesma carta colecionável tem preços diferentes nos EUA (TCGplayer, em USD), na Europa (Cardmarket, em EUR) e no Brasil (em BRL). **Onde comprar e onde vender para ter lucro, depois de câmbio, taxas e frete?** O app cruza esses mercados e ranqueia as oportunidades de arbitragem por lucro líquido, ROI, liquidez e tendência de preço.

## Dados e licença

| Fonte | Uso | Acesso |
|---|---|---|
| [Pokémon TCG API](https://pokemontcg.io) | Cartas, sets e preços de TCGplayer e Cardmarket | Pública |
| [PTAX, Banco Central do Brasil](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/) | Cotações oficiais USD/BRL, EUR/BRL e JPY/BRL | Pública |
| [PokemonPriceTracker](https://www.pokemonpricetracker.com) | Preços de cartas graduadas (PSA) | Opcional, exige chave (`PRICETRACKER_API_KEY`) |

O código está sob [licença MIT](LICENSE). Os dados de preços pertencem às respectivas fontes.

## Abordagem

1. **Carga** (`/api/seed`): importa sets e cartas em lotes de 25 sets e grava os preços por fonte (PostgreSQL + Prisma).
2. **Câmbio:** cotação PTAX do dia e média de 7 dias.
3. **Cálculo da oportunidade:** compra no mercado mais barato e venda no mais caro, descontando as taxas configuráveis (TCGplayer 10%, Cardmarket 5%, marketplace 12%), o frete (US$ 5) e o câmbio (EUR→USD 1,08).
4. **Controle de qualidade:** pares em que um mercado custa mais de 3× o outro são descartados. Na prática, isso indica que a fonte associou produtos diferentes (outra versão ou condição da carta), e não uma arbitragem real.
5. **Ranqueamento:** por score (ROI, lucro, momentum e spread), ROI, liquidez e lucro.
6. **Arbitragem de graduação (PSA):** para as melhores oportunidades, busca na PokemonPriceTracker (API v2) a mediana real de vendas no eBay por nota PSA e calcula se vale comprar a carta sem graduação, pagar a graduação (US$ 25) e vender graduada (taxa de 13%).
7. **Uso:** filtros, watchlist, alertas, exportação CSV e um chatbot com LLM (Abacus AI) para perguntas sobre as cartas.

**Stack:** Next.js 14, TypeScript, Prisma, PostgreSQL, Tailwind, Recharts.

## Resultado em números (execução local em 02/12/2026, 1º lote da carga)

| Métrica | Valor |
|---|---|
| Cartas no banco | **3.309** (1º lote: 25 de 177 sets) |
| Oportunidades calculadas | 100 em cache; as 20 melhores aparecem no dashboard |
| ROI das 20 melhores | Mínimo de 23,3%, **média de 66%**, máximo de 112,8% |
| Lucro potencial somado das 20 melhores | **US$ 1.081,89** |
| Oportunidades com score alto (≥ 70) | 7 |
| Exemplo | Team Rocket's Nidoking ex: compra US$ 73,59 no TCGplayer, venda € 174,19 no Cardmarket, lucro líquido US$ 79,60 (ROI 92,6%) |
| Graduação PSA (5 melhores cartas, vendas reais no eBay) | 4 de 5 com dados; **só PSA 10 dá lucro**. Ex.: Maushold comprada a US$ 86,48 e vendida em PSA 10 a US$ 950: lucro de US$ 701 (ROI 560%). Em PSA 9, todas dão prejuízo |

![Arbitragem de graduação PSA com vendas reais](docs/img/psa-graduacao.png)

## Como rodar (passos testados em 02/12/2026, Node 26, PostgreSQL 16)

```bash
cd nextjs_space
npm install                              # o .npmrc já ativa legacy-peer-deps
npx prisma generate
export DATABASE_URL="postgresql://USUARIO@localhost:5432/poke"
npx prisma db push
npx next build && npx next start -p 3456
# outro terminal: carrega o 1º lote (cerca de 5 min) e calcula as oportunidades
curl -X POST http://localhost:3456/api/seed -H 'Content-Type: application/json' -d '{}'
curl -X POST http://localhost:3456/api/opportunities/recalculate
# opcional: preços PSA reais (exige PRICETRACKER_API_KEY no .env; 2 créditos por carta, plano gratuito = 100/dia)
curl -X POST -H "x-refresh-secret: $PSA_REFRESH_SECRET" http://localhost:3456/api/psa/refresh
```

`PSA_REFRESH_SECRET` (obrigatória para `/api/psa/refresh`: protege a cota da chave contra chamadas de terceiros; cartas atualizadas nas últimas 24 h são puladas). Variáveis opcionais: `PSA_TOP_N` (cartas consultadas, padrão 20) e `PSA_GRADING_COST_USD` (custo da graduação, padrão 25).

## Correções feitas nesta revisão (02/12/2026)

- `prisma/schema.prisma`: removido o `output` fixo em `/home/ubuntu/...`, que impedia o `prisma generate` e o build fora da máquina onde o app foi gerado.
- `nextjs_space/.npmrc`: `legacy-peer-deps=true`. Os plugins de ESLint pedem eslint 8, mas o projeto usa o 9; antes, `npm install` falhava com `ERESOLVE`.
- **Nota PSA:** a carga sorteava uma nota PSA por raridade (`Math.random()`) e a exibia como se fosse dado real. Agora a coluna fica vazia até haver preço graduado real (PokemonPriceTracker).
- **Filtro de pareamento suspeito** (diferença > 3× entre mercados): elimina "oportunidades" de até 1.764% de ROI que eram produtos diferentes, como um Charmander comum a US$ 0,70 comparado a € 113.
- `tsconfig.tsbuildinfo` (cache de build) saiu do repositório, e foi criado um `.gitignore`.
- **PSA com dados reais:** a integração usava a API v1 da PokemonPriceTracker (fora do ar), buscava pelo nome e pegava a primeira carta, e, sem dado, inventava os preços PSA com multiplicadores fixos. Agora: API v2, carta identificada pelo ID do produto no TCGplayer, consulta só das melhores oportunidades (`/api/psa/refresh`) e cálculo de arbitragem de graduação; sem venda real, a tela mostra "sem dados".

## Limitações

- O filtro de 3× é uma heurística: pode descartar uma arbitragem real e grande, e não substitui o pareamento por variante e condição.
- A carga de dados é lenta e depende da disponibilidade da pokemontcg.io. No teste, a API ficou fora do ar por alguns minutos (erros 500 e 502), e 6 dos 25 sets do lote falharam (`Failed to fetch cards for set ...`).
- O câmbio EUR→USD usado no cálculo é um valor fixo (1,08) nas configurações, e não a PTAX.
- A arbitragem PSA supõe que a carta receba a nota indicada; na prática, a nota é incerta e o PSA 10 é raro. O ideal é ponderar pela taxa de PSA 10 (dados de população da PSA).
- O plano gratuito da PriceTracker (100 créditos/dia) cobre cerca de 50 cartas por dia.
- O chatbot (LLM via Abacus AI) foi testado na demo publicada; o envio de alertas por e-mail não foi testado.
- `app/layout.tsx` carrega um script da plataforma Abacus AI, onde o app foi gerado.

O README anterior, com a lista de features e a referência da API, está em [`docs/README-original.md`](docs/README-original.md).

## Próximos passos

- Parear cartas por variante e condição antes de calcular o ROI, no lugar do filtro de 3×.
- Usar a PTAX também na conversão EUR→USD.
- Atualizar o ESLint e os plugins para versões compatíveis e remover o `legacy-peer-deps`.
- Adicionar o mercado brasileiro (BRL) como terceira ponta e um backtest das oportunidades.
