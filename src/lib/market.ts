import type { CoinId, MarketSnapshot } from './types'

const SYMBOLS: Record<CoinId, string> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
  BNB: 'BNBUSDT',
  XRP: 'XRPUSDT',
}

const COINGECKO_IDS: Record<CoinId, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  XRP: 'ripple',
}

export type MarketSource = 'binance' | 'coingecko' | 'sample'

async function fetchBinance(coin: CoinId): Promise<MarketSnapshot> {
  const symbol = SYMBOLS[coin]
  const [tickerRes, klineRes] = await Promise.all([
    fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`),
    fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=5m&limit=60`),
  ])
  if (!tickerRes.ok || !klineRes.ok) throw new Error('Binance javob bermadi')
  const ticker = await tickerRes.json()
  const klines = await klineRes.json()
  const closes = (klines as [number, string, string, string, string][]).map((k) => Number(k[4]))
  return {
    coin,
    price: Number(ticker.lastPrice),
    change24h: Number(ticker.priceChangePercent),
    closes,
  }
}

async function fetchCoinGecko(coin: CoinId): Promise<MarketSnapshot> {
  const id = COINGECKO_IDS[coin]
  const [priceRes, chartRes] = await Promise.all([
    fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd&include_24hr_change=true`,
    ),
    fetch(`https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=1`),
  ])
  if (!priceRes.ok || !chartRes.ok) throw new Error('CoinGecko javob bermadi')
  const priceJson = await priceRes.json()
  const chartJson = await chartRes.json()
  const prices = (chartJson.prices as [number, number][]).map((p) => p[1])
  const step = Math.max(1, Math.floor(prices.length / 60))
  const closes = prices.filter((_, i) => i % step === 0).slice(-60)
  return {
    coin,
    price: priceJson[id].usd as number,
    change24h: priceJson[id].usd_24h_change as number,
    closes,
  }
}

function syntheticSnapshot(coin: CoinId, previous?: MarketSnapshot): MarketSnapshot {
  const bases: Record<CoinId, number> = {
    BTC: 97000,
    ETH: 3500,
    SOL: 180,
    BNB: 650,
    XRP: 2.2,
  }
  const base = previous?.price ?? bases[coin]
  const closes = previous?.closes?.length
    ? [...previous.closes]
    : Array.from({ length: 60 }, (_, i) => base * (1 + Math.sin(i / 8) * 0.01))
  const drift = 1 + (Math.random() - 0.5) * 0.004
  const price = Number((base * drift).toFixed(coin === 'XRP' ? 4 : 2))
  closes.push(price)
  if (closes.length > 60) closes.shift()
  const first = closes[0] || price
  return {
    coin,
    price,
    change24h: previous?.change24h ?? ((price - first) / first) * 100,
    closes,
  }
}

function tooFar(a: number, b: number) {
  return Math.abs(a / b - 1) > 0.1
}

export async function fetchMarket(
  coin: CoinId,
  previous?: MarketSnapshot,
  preferred?: MarketSource | null,
): Promise<{ snapshot: MarketSnapshot; source: MarketSource }> {
  const tryLive = async (source: 'coingecko' | 'binance') => {
    const snapshot = source === 'coingecko' ? await fetchCoinGecko(coin) : await fetchBinance(coin)
    if (previous && tooFar(snapshot.price, previous.price)) {
      return { snapshot: syntheticSnapshot(coin, previous), source: 'sample' as const }
    }
    return { snapshot, source }
  }

  if (preferred === 'coingecko' || preferred === 'binance') {
    try {
      return await tryLive(preferred)
    } catch {
      return { snapshot: syntheticSnapshot(coin, previous), source: 'sample' }
    }
  }

  // CoinGecko first: Binance public API is often blocked by CORS/geo in browsers.
  try {
    return await tryLive('coingecko')
  } catch {
    try {
      return await tryLive('binance')
    } catch {
      return { snapshot: syntheticSnapshot(coin, previous), source: 'sample' }
    }
  }
}

export const COINS: { id: CoinId; label: string }[] = [
  { id: 'BTC', label: 'Bitcoin' },
  { id: 'ETH', label: 'Ethereum' },
  { id: 'SOL', label: 'Solana' },
  { id: 'BNB', label: 'BNB' },
  { id: 'XRP', label: 'XRP' },
]
