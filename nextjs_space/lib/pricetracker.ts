// PokemonPriceTracker API v2: preços reais de cartas graduadas (PSA), a partir de vendas no eBay.
const PPT_API = 'https://www.pokemonpricetracker.com/api/v2';

// ponytail: custo e taxa fixos via env; mover para Settings se precisarem ser editados na tela.
const PSA_GRADING_COST_USD = Number(process.env.PSA_GRADING_COST_USD ?? 25);
const EBAY_FEE = 0.13;

export function getPriceTrackerApiKey(): string | null {
  return process.env.PRICETRACKER_API_KEY || null;
}

// O link de preços da pokemontcg.io redireciona para o produto no TCGplayer: o ID do produto identifica a carta exata
// (edição e número), sem gastar créditos da PriceTracker.
export async function tcgPlayerProductId(cardId: string): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://prices.pokemontcg.io/tcgplayer/${encodeURIComponent(cardId)}`, { redirect: 'manual' });
    const match = (res.headers.get('location') ?? '').match(/product\/(\d+)/);
    if (match) return match[1];
    if (res.status < 500) return null;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

export type PsaSale = { grade: number; price: number; count: number };

// 2 créditos por carta (consulta + includeEbay). Plano gratuito: 100 créditos/dia.
export async function fetchPsaSales(tcgPlayerId: string, apiKey: string): Promise<PsaSale[]> {
  const res = await fetch(`${PPT_API}/cards?tcgPlayerId=${tcgPlayerId}&includeEbay=true`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`PriceTracker HTTP ${res.status}`);
  const body = await res.json();
  const card = Array.isArray(body?.data) ? body.data[0] : body?.data;
  const byGrade: Record<string, { medianPrice?: number; count?: number }> = card?.ebay?.salesByGrade ?? {};
  return Object.entries(byGrade).flatMap(([key, v]) => {
    const m = key.match(/^psa(\d+)$/);
    return m && (v?.medianPrice ?? 0) > 0 ? [{ grade: Number(m[1]), price: v.medianPrice!, count: v.count ?? 0 }] : [];
  });
}

export type PsaOpportunity = { grade: number; buyPrice: number; sellPrice: number; profit: number; roi: number };

// Arbitragem de graduação: comprar a carta sem graduação, graduar na PSA e vender graduada no eBay.
// Supõe que a carta recebe a nota indicada. Sem preço real de venda graduada, não há oportunidade.
export function calcPsaOpportunities(
  psaSnapshots: Array<{ psaGrade: number | null; priceMarket: number | null }>,
  rawPriceUsd: number,
  settings: { tcgplayerFee: number; shippingCost: number },
): PsaOpportunity[] {
  if (rawPriceUsd <= 0) return [];
  return psaSnapshots
    .filter((s) => s.psaGrade && (s.priceMarket ?? 0) > 0)
    .map((s) => {
      const cost = rawPriceUsd * (1 + settings.tcgplayerFee) + PSA_GRADING_COST_USD + settings.shippingCost;
      const profit = s.priceMarket! * (1 - EBAY_FEE) - cost;
      return { grade: s.psaGrade!, buyPrice: rawPriceUsd, sellPrice: s.priceMarket!, profit, roi: (profit / cost) * 100 };
    })
    .sort((a, b) => b.roi - a.roi);
}
