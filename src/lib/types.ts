export type CoinId = 'BTC' | 'ETH' | 'SOL' | 'BNB' | 'XRP'

export type StrategyId = 'ma_cross' | 'rsi' | 'dca'

export type Side = 'buy' | 'sell'

export interface Trade {
  id: string
  coin: CoinId
  side: Side
  price: number
  amount: number
  total: number
  reason: string
  at: number
}

export interface Position {
  coin: CoinId
  amount: number
  avgPrice: number
}

export interface BotSettings {
  coin: CoinId
  strategy: StrategyId
  tradePercent: number
  intervalSec: number
  running: boolean
}

export interface PortfolioState {
  cash: number
  positions: Position[]
  trades: Trade[]
  equityHistory: { t: number; equity: number }[]
  settings: BotSettings
  startedAt: number | null
  /** Last mark used for equity — keeps paper PnL stable across reloads. */
  markPrice: number | null
  markCoin: CoinId | null
}

export interface MarketSnapshot {
  coin: CoinId
  price: number
  change24h: number
  closes: number[]
}
