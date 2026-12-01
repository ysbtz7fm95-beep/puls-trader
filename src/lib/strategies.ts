import type { Side, StrategyId } from './types'

export const STRATEGIES: {
  id: StrategyId
  title: string
  blurb: string
}[] = [
  {
    id: 'ma_cross',
    title: 'MA kesishuvi',
    blurb: 'Qisqa MA uzun MAni kesib o‘tsa sotib oladi, aksincha sotadi.',
  },
  {
    id: 'rsi',
    title: 'RSI impulsi',
    blurb: 'RSI 30 dan past — sotib olish, 70 dan yuqori — sotish.',
  },
  {
    id: 'dca',
    title: 'DCA reja',
    blurb: 'Har bir tsiklda kichik bo‘lak bilan muntazam sotib oladi.',
  },
]

function sma(values: number[], period: number): number | null {
  if (values.length < period) return null
  const slice = values.slice(-period)
  return slice.reduce((a, b) => a + b, 0) / period
}

function rsi(values: number[], period = 14): number | null {
  if (values.length < period + 1) return null
  let gains = 0
  let losses = 0
  for (let i = values.length - period; i < values.length; i++) {
    const diff = values[i] - values[i - 1]
    if (diff >= 0) gains += diff
    else losses -= diff
  }
  if (losses === 0) return 100
  const rs = gains / losses
  return 100 - 100 / (1 + rs)
}

export function decide(
  strategy: StrategyId,
  closes: number[],
  tick: number,
): { side: Side | null; reason: string } {
  if (closes.length < 20) return { side: null, reason: 'Ma’lumot yig‘ilmoqda…' }

  if (strategy === 'dca') {
    // Buy every other tick to keep cash longer in demo
    if (tick % 2 === 0) {
      return { side: 'buy', reason: 'DCA: rejadagi xaridi' }
    }
    return { side: null, reason: 'DCA: navbat kutilyapti' }
  }

  if (strategy === 'ma_cross') {
    const fast = sma(closes, 7)
    const slow = sma(closes, 21)
    const prevFast = sma(closes.slice(0, -1), 7)
    const prevSlow = sma(closes.slice(0, -1), 21)
    if (fast == null || slow == null || prevFast == null || prevSlow == null) {
      return { side: null, reason: 'MA hisoblanmoqda…' }
    }
    if (prevFast <= prevSlow && fast > slow) {
      return { side: 'buy', reason: `MA↑ 7 kesib o‘tdi 21 (${fast.toFixed(2)} > ${slow.toFixed(2)})` }
    }
    if (prevFast >= prevSlow && fast < slow) {
      return { side: 'sell', reason: `MA↓ 7 pastga tushdi (${fast.toFixed(2)} < ${slow.toFixed(2)})` }
    }
    return { side: null, reason: `Kutish: MA7 ${fast.toFixed(2)} / MA21 ${slow.toFixed(2)}` }
  }

  // RSI
  const value = rsi(closes, 14)
  if (value == null) return { side: null, reason: 'RSI hisoblanmoqda…' }
  if (value < 30) return { side: 'buy', reason: `RSI past (${value.toFixed(1)}) — sotib olish` }
  if (value > 70) return { side: 'sell', reason: `RSI yuqori (${value.toFixed(1)}) — sotish` }
  return { side: null, reason: `RSI neytral (${value.toFixed(1)})` }
}
