import type { CoinId, PortfolioState, Position, Trade } from './types'

export const STARTING_CASH = 10_000

export function createInitialState(): PortfolioState {
  return {
    cash: STARTING_CASH,
    positions: [],
    trades: [],
    equityHistory: [{ t: Date.now(), equity: STARTING_CASH }],
    settings: {
      coin: 'BTC',
      strategy: 'dca',
      tradePercent: 12,
      intervalSec: 15,
      running: false,
    },
    startedAt: null,
    markPrice: null,
    markCoin: null,
  }
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function getPosition(state: PortfolioState, coin: CoinId): Position | undefined {
  return state.positions.find((p) => p.coin === coin)
}

export function portfolioEquity(state: PortfolioState, prices: Partial<Record<CoinId, number>>): number {
  const holdings = state.positions.reduce((sum, p) => sum + p.amount * (prices[p.coin] ?? p.avgPrice), 0)
  return state.cash + holdings
}

export function executeBuy(
  state: PortfolioState,
  coin: CoinId,
  price: number,
  reason: string,
): PortfolioState {
  const budget = state.cash * (state.settings.tradePercent / 100)
  if (budget < 5 || price <= 0) return state
  const amount = budget / price
  const total = amount * price
  const existing = getPosition(state, coin)
  const positions = existing
    ? state.positions.map((p) =>
        p.coin === coin
          ? {
              coin,
              amount: p.amount + amount,
              avgPrice: (p.avgPrice * p.amount + total) / (p.amount + amount),
            }
          : p,
      )
    : [...state.positions, { coin, amount, avgPrice: price }]

  const trade: Trade = {
    id: uid(),
    coin,
    side: 'buy',
    price,
    amount,
    total,
    reason,
    at: Date.now(),
  }

  return {
    ...state,
    cash: state.cash - total,
    positions,
    trades: [trade, ...state.trades].slice(0, 80),
  }
}

export function executeSell(
  state: PortfolioState,
  coin: CoinId,
  price: number,
  reason: string,
): PortfolioState {
  const existing = getPosition(state, coin)
  if (!existing || existing.amount <= 0 || price <= 0) return state
  const fraction = state.settings.tradePercent / 100
  const amount = existing.amount * Math.min(1, fraction)
  if (amount * price < 5) return state
  const total = amount * price
  const remaining = existing.amount - amount
  const positions =
    remaining < 1e-10
      ? state.positions.filter((p) => p.coin !== coin)
      : state.positions.map((p) => (p.coin === coin ? { ...p, amount: remaining } : p))

  const trade: Trade = {
    id: uid(),
    coin,
    side: 'sell',
    price,
    amount,
    total,
    reason,
    at: Date.now(),
  }

  return {
    ...state,
    cash: state.cash + total,
    positions,
    trades: [trade, ...state.trades].slice(0, 80),
  }
}

export function recordEquity(state: PortfolioState, equity: number): PortfolioState {
  const point = { t: Date.now(), equity }
  const history = [...state.equityHistory, point].slice(-120)
  return { ...state, equityHistory: history }
}
