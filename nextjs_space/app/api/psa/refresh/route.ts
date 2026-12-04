import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { fetchPsaSales, getPriceTrackerApiKey, tcgPlayerProductId } from '@/lib/pricetracker';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const UM_DIA_MS = 24 * 60 * 60 * 1000;

// Rota pública gastaria a cota da chave: exige o segredo PSA_REFRESH_SECRET no cabeçalho x-refresh-secret.
function autorizado(request: Request): boolean {
  const secret = process.env.PSA_REFRESH_SECRET;
  const enviado = request.headers.get('x-refresh-secret') ?? '';
  if (!secret || enviado.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(enviado), Buffer.from(secret));
}

// Busca preços PSA reais só para as melhores oportunidades, para caber no plano gratuito (100 créditos/dia, 2 por carta).
export async function POST(request: Request) {
  if (!autorizado(request)) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  }
  const apiKey = getPriceTrackerApiKey();
  if (!apiKey) {
    return NextResponse.json({ error: 'PRICETRACKER_API_KEY não configurada' }, { status: 400 });
  }

  const topN = Number(process.env.PSA_TOP_N ?? 20);
  const top = await prisma.opportunityCache.findMany({
    orderBy: { opportunityScore: 'desc' },
    take: topN,
    select: { cardId: true },
  });

  let cards = 0;
  let prices = 0;
  const errors: string[] = [];
  for (const { cardId } of top) {
    try {
      const recente = await prisma.priceSnapshot.findFirst({
        where: { cardId, source: 'pricetracker', timestamp: { gte: new Date(Date.now() - UM_DIA_MS) } },
        select: { id: true },
      });
      if (recente) continue; // já atualizada nas últimas 24 h: não gasta crédito de novo
      const productId = await tcgPlayerProductId(cardId);
      if (!productId) {
        errors.push(`${cardId}: sem ID do TCGplayer`);
        continue;
      }
      const sales = await fetchPsaSales(productId, apiKey);
      await prisma.priceSnapshot.deleteMany({ where: { cardId, source: 'pricetracker' } });
      if (sales.length > 0) {
        await prisma.priceSnapshot.createMany({
          data: sales.map((s) => ({ cardId, source: 'pricetracker', currency: 'USD', priceMarket: s.price, psaGrade: s.grade })),
        });
      }
      cards++;
      prices += sales.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${cardId}: ${msg}`);
      if (msg.includes('429')) break; // limite de créditos/minuto atingido
    }
  }

  return NextResponse.json({ success: true, cardsChecked: cards, psaPrices: prices, errors });
}
