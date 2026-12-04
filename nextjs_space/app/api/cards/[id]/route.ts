import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { calcPsaOpportunities } from '@/lib/pricetracker';

export const dynamic = 'force-dynamic';

async function getSettings() {
  let settings = await prisma.settings.findFirst({ where: { id: 1 } });
  if (!settings) {
    settings = await prisma.settings.create({
      data: { id: 1, baseCurrency: 'USD', fxRateEurUsd: 1.08, minRoiThreshold: 10, tcgplayerFee: 0.1, cardmarketFee: 0.05, shippingCost: 5 },
    });
  }
  return settings;
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const cardId = params?.id;
    if (!cardId) {
      return NextResponse.json({ error: 'Card ID required' }, { status: 400 });
    }

    const card = await prisma.card.findUnique({
      where: { id: cardId },
      include: {
        set: true,
        priceSnapshots: {
          orderBy: { timestamp: 'desc' },
        },
      },
    });

    if (!card) {
      return NextResponse.json({ error: 'Card not found' }, { status: 404 });
    }

    const settings = await getSettings();
    
    // Oportunidades PSA só com vendas graduadas reais (PokemonPriceTracker); sem dado real, lista vazia.
    const psaSnapshots = card.priceSnapshots.filter(s => s.source === 'pricetracker' && s.psaGrade);
    const tcgPrice = card.priceSnapshots.find(s => s.source === 'tcgplayer')?.priceMarket ?? 0;
    const psaOpportunities = calcPsaOpportunities(psaSnapshots, tcgPrice, settings);

    return NextResponse.json({ card, psaOpportunities: psaOpportunities.slice(0, 5) });
  } catch (error) {
    console.error('Error fetching card:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
