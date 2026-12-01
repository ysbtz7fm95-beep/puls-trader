import { createInitialState } from './engine'
import type { PortfolioState } from './types'

const KEY = 'puls-bot-v2'

export function loadState(): PortfolioState {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem('puls-bot-v1')
    if (!raw) return createInitialState()
    const parsed = JSON.parse(raw) as Partial<PortfolioState>
    const base = createInitialState()
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...parsed.settings, running: false },
      markPrice: parsed.markPrice ?? null,
      markCoin: parsed.markCoin ?? null,
    }
  } catch {
    return createInitialState()
  }
}

export function saveState(state: PortfolioState) {
  localStorage.setItem(KEY, JSON.stringify(state))
}
