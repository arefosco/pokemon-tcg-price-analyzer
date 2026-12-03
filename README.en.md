# Pokémon TCG Price Analyzer: cross-market price arbitrage

[🇧🇷 Português](README.md) · 🇺🇸 English

![Dashboard running locally](docs/img/dashboard.png)
<sub>App running locally on 2026-12-02, with real data from pokemontcg.io and that day's PTAX exchange rate.</sub>

## Business problem

The same collectible card sells at different prices in the US (TCGplayer, USD), Europe (Cardmarket, EUR) and Brazil (BRL). **Where should you buy and where should you sell to make a profit after exchange rates, fees and shipping?** The app cross-references these markets and ranks arbitrage opportunities by net profit, ROI, liquidity and price momentum.

## Data and license

| Source | Used for | Access |
|---|---|---|
| [Pokémon TCG API](https://pokemontcg.io) | Cards, sets, and TCGplayer and Cardmarket prices | Public |
| [PTAX, Central Bank of Brazil](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/) | Official USD/BRL, EUR/BRL and JPY/BRL rates | Public |
| [PokemonPriceTracker](https://www.pokemonpricetracker.com) | Graded card (PSA) prices | Optional, requires a key (`PRICETRACKER_API_KEY`) |

The code is under the [MIT license](LICENSE). Price data belongs to the respective sources.

## Approach

1. **Data load** (`/api/seed`): imports sets and cards in batches of 25 sets and stores prices per source (PostgreSQL + Prisma).
2. **Exchange rates:** that day's PTAX rate and its 7-day average.
3. **Opportunity calculation:** buy in the cheaper market and sell in the more expensive one, net of configurable fees (TCGplayer 10%, Cardmarket 5%, marketplace 12%), shipping (US$5) and FX (EUR→USD 1.08).
4. **Quality control:** pairs where one market costs more than 3× the other are dropped. In practice this means the source matched different products (another version or condition of the card), not real arbitrage.
5. **Ranking:** by score (ROI, profit, momentum and spread), ROI, liquidity and profit.
6. **Usage:** filters, watchlist, alerts, CSV export, and an LLM chatbot (Abacus AI) for questions about cards.

**Stack:** Next.js 14, TypeScript, Prisma, PostgreSQL, Tailwind, Recharts.

## Results (local run on 2026-12-02, first data batch)

| Metric | Value |
|---|---|
| Cards in the database | **3,309** (first batch: 25 of 177 sets) |
| Opportunities computed | 100 cached; the top 20 are shown on the dashboard |
| ROI of the top 20 | Minimum 23.3%, **average 66%**, maximum 112.8% |
| Combined potential profit of the top 20 | **US$1,081.89** |
| High-score opportunities (≥ 70) | 7 |
| Example | Team Rocket's Nidoking ex: buy at US$73.59 on TCGplayer, sell at €174.19 on Cardmarket, net profit US$79.60 (ROI 92.6%) |

## How to run (steps tested on 2026-12-02, Node 26, PostgreSQL 16)

```bash
cd nextjs_space
npm install                              # .npmrc already enables legacy-peer-deps
npx prisma generate
export DATABASE_URL="postgresql://USER@localhost:5432/poke"
npx prisma db push
npx next build && npx next start -p 3456
# in another terminal: load the first batch (about 5 min) and compute opportunities
curl -X POST http://localhost:3456/api/seed -H 'Content-Type: application/json' -d '{}'
curl -X POST http://localhost:3456/api/opportunities/recalculate
```

## Fixes made in this review (2026-12-02)

- `prisma/schema.prisma`: removed the hard-coded `output` path in `/home/ubuntu/...`, which broke `prisma generate` and the build outside the machine the app was generated on.
- `nextjs_space/.npmrc`: `legacy-peer-deps=true`. The ESLint plugins require eslint 8, but the project uses 9; `npm install` used to fail with `ERESOLVE`.
- **PSA grade:** the data load assigned a random PSA grade by rarity (`Math.random()`) and displayed it as if it were real data. The column now stays empty until real graded prices exist (PokemonPriceTracker).
- **Suspicious-match filter** (more than 3× difference between markets): removes "opportunities" with ROIs of up to 1,764% that were different products, such as a common Charmander at US$0.70 compared with €113.
- `tsconfig.tsbuildinfo` (build cache) was removed from the repository, and a `.gitignore` was added.

## Limitations

- The 3× filter is a heuristic: it can drop a real, large arbitrage, and it does not replace matching by variant and condition.
- Data loading is slow and depends on pokemontcg.io being available. During the test the API was down for a few minutes (500 and 502 errors), and 6 of the batch's 25 sets failed (`Failed to fetch cards for set ...`).
- The EUR→USD rate used in the calculation is a fixed value (1.08) in settings, not PTAX.
- Not tested: the chatbot (requires `ABACUSAI_API_KEY`), PSA prices (require `PRICETRACKER_API_KEY`) and email alerts.
- `app/layout.tsx` loads a script from Abacus AI, the platform the app was generated on.

The previous README, with the feature list and API reference, is in [`docs/README-original.md`](docs/README-original.md) (in Portuguese).

## Next steps

- Match cards by variant and condition before computing ROI, replacing the 3× filter.
- Use PTAX for the EUR→USD conversion too.
- Upgrade ESLint and its plugins to compatible versions and drop `legacy-peer-deps`.
- Add the Brazilian market (BRL) as a third leg and backtest the opportunities.
