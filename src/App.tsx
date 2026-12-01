import { useEffect, useRef, useState } from 'react'
import {
  createInitialState,
  executeBuy,
  executeSell,
  portfolioEquity,
  recordEquity,
  STARTING_CASH,
} from './lib/engine'
import { COINS, fetchMarket, type MarketSource } from './lib/market'
import { decide, STRATEGIES } from './lib/strategies'
import { loadState, saveState } from './lib/store'
import type { MarketSnapshot, PortfolioState, StrategyId } from './lib/types'

type Tab = 'home' | 'robot' | 'history' | 'more'

function formatMoney(n: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: n >= 1000 ? 0 : 2,
  }).format(n)
}

function formatTime(ts: number) {
  return new Intl.DateTimeFormat('uz-UZ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Tashkent',
  }).format(new Date(ts))
}

function EquityChart({ points }: { points: { t: number; equity: number }[] }) {
  if (points.length < 2) return <div className="chart" aria-hidden />
  const values = points.map((p) => p.equity)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 1)
  const coords = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 100
      const y = 100 - ((v - min) / span) * 86 - 7
      return `${x},${y}`
    })
    .join(' ')
  return (
    <svg className="chart" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <polyline points={coords} />
    </svg>
  )
}

function IconHome({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={active ? 'currentColor' : 'currentColor'} strokeWidth="1.8">
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z" />
    </svg>
  )
}

function IconRobot({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="5" y="8" width="14" height="11" rx="3" />
      <path d="M12 4v4M9 13h.01M15 13h.01M9 17h6" strokeLinecap="round" />
      {active ? null : null}
    </svg>
  )
}

function IconHistory() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 12a8 8 0 1 0 2.3-5.7M4 5v4h4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 8v5l3 2" strokeLinecap="round" />
    </svg>
  )
}

function IconMore() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="6" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="18" r="1.4" fill="currentColor" />
    </svg>
  )
}

export default function App() {
  const [tab, setTab] = useState<Tab>('home')
  const [showSplash, setShowSplash] = useState(true)
  const [state, setState] = useState<PortfolioState>(() => loadState())
  const [market, setMarket] = useState<MarketSnapshot | null>(null)
  const [source, setSource] = useState<MarketSource>('coingecko')
  const [status, setStatus] = useState('Narxlar yuklanmoqda…')
  const [tick, setTick] = useState(0)
  const marketRef = useRef<MarketSnapshot | null>(null)
  const tickRef = useRef(0)
  const stateRef = useRef(state)
  const liveSourceRef = useRef<MarketSource | null>(null)

  useEffect(() => {
    const t = window.setTimeout(() => setShowSplash(false), 1600)
    return () => window.clearTimeout(t)
  }, [])

  useEffect(() => {
    stateRef.current = state
    saveState(state)
  }, [state])

  useEffect(() => {
    marketRef.current = market
  }, [market])

  useEffect(() => {
    tickRef.current = tick
  }, [tick])

  useEffect(() => {
    let cancelled = false
    liveSourceRef.current = null

    async function refresh() {
      const current = stateRef.current
      const seed =
        marketRef.current ??
        (current.markPrice != null && current.markCoin === current.settings.coin
          ? {
              coin: current.settings.coin,
              price: current.markPrice,
              change24h: 0,
              closes: Array.from({ length: 60 }, (_, i) => current.markPrice! * (1 + Math.sin(i / 9) * 0.004)),
            }
          : undefined)
      const result = await fetchMarket(current.settings.coin, seed, liveSourceRef.current)
      if (cancelled) return
      if (result.source === 'coingecko' || result.source === 'binance') {
        liveSourceRef.current = result.source
      }
      setMarket(result.snapshot)
      setSource(result.source)
      const equity = portfolioEquity(current, { [result.snapshot.coin]: result.snapshot.price })
      setState((s) =>
        recordEquity(
          {
            ...s,
            markPrice: result.snapshot.price,
            markCoin: result.snapshot.coin,
          },
          equity,
        ),
      )
    }

    refresh()
    const id = window.setInterval(refresh, 12_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [state.settings.coin])

  useEffect(() => {
    if (!state.settings.running) return

    const id = window.setInterval(() => {
      const current = stateRef.current
      const snap = marketRef.current
      if (!snap || snap.coin !== current.settings.coin) {
        setStatus('Narx kutilmoqda…')
        return
      }

      const nextTick = tickRef.current + 1
      tickRef.current = nextTick
      setTick(nextTick)

      const decision = decide(current.settings.strategy, snap.closes, nextTick)
      setStatus(decision.reason)

      if (decision.side === 'buy') {
        setState((s) => executeBuy(s, snap.coin, snap.price, decision.reason))
      } else if (decision.side === 'sell') {
        setState((s) => executeSell(s, snap.coin, snap.price, decision.reason))
      }
    }, Math.max(8, state.settings.intervalSec) * 1000)

    return () => window.clearInterval(id)
  }, [state.settings.running, state.settings.intervalSec, state.settings.strategy, state.settings.coin])

  const priceMap = market ? { [market.coin]: market.price } : {}
  const equity = portfolioEquity(state, priceMap)
  const pnl = equity - STARTING_CASH
  const pnlPct = (pnl / STARTING_CASH) * 100
  const strategy = STRATEGIES.find((s) => s.id === state.settings.strategy)!
  const position = state.positions.find((p) => p.coin === state.settings.coin)

  function toggleBot() {
    setState((s) => ({
      ...s,
      settings: { ...s.settings, running: !s.settings.running },
      startedAt: !s.settings.running ? Date.now() : s.startedAt,
    }))
    setStatus(
      state.settings.running ? 'Robot to‘xtatildi' : 'Robot ishga tushdi — bozor kuzatilmoqda',
    )
  }

  function resetAll() {
    const fresh = createInitialState()
    fresh.settings = {
      ...fresh.settings,
      coin: state.settings.coin,
      strategy: state.settings.strategy,
      tradePercent: state.settings.tradePercent,
      intervalSec: state.settings.intervalSec,
    }
    setState(fresh)
    setTick(0)
    tickRef.current = 0
    setStatus('Hisob qayta boshlandi ($10,000 paper)')
  }

  return (
    <>
      {showSplash && (
        <div className="splash" aria-hidden>
          <div className="splash-mark">
            <h1>PULS</h1>
            <p>Avto savdo ilovasi</p>
          </div>
        </div>
      )}

      <div className="app-shell">
        <main className="screen">
          {tab === 'home' && (
            <div className="stack">
              <div className="topbar">
                <h1 className="brand">PULS</h1>
                <div className="live-pill">
                  <span className={`live-dot ${state.settings.running ? '' : 'off'}`} />
                  {state.settings.running ? 'Ishlayapti' : 'Kutish'}
                </div>
              </div>

              <p className="hero-copy">Avtomatik kripto savdo roboti — iPhone ilovasi.</p>

              <div className="equity-block">
                <div className="equity-label">Portfel</div>
                <p className="equity-value">{formatMoney(equity)}</p>
                <div className="equity-meta">
                  <span>
                    Naqd: <strong>{formatMoney(state.cash)}</strong>
                  </span>
                  <span className={pnl >= 0 ? 'up' : 'down'}>
                    {pnl >= 0 ? '+' : ''}
                    {formatMoney(pnl)} ({pnlPct >= 0 ? '+' : ''}
                    {pnlPct.toFixed(2)}%)
                  </span>
                </div>
              </div>

              <EquityChart points={state.equityHistory} />

              <div className="stat-grid">
                <div className="stat">
                  <span>{state.settings.coin}</span>
                  <strong>{market ? formatMoney(market.price) : '—'}</strong>
                </div>
                <div className="stat">
                  <span>24 soat</span>
                  <strong className={market && market.change24h >= 0 ? 'up' : 'down'}>
                    {market ? `${market.change24h >= 0 ? '+' : ''}${market.change24h.toFixed(2)}%` : '—'}
                  </strong>
                </div>
              </div>

              <p className="status-line">{status}</p>

              <button
                type="button"
                className={`btn btn-primary btn-full ${state.settings.running ? 'running' : ''}`}
                onClick={() => {
                  if (!state.settings.running) setTab('robot')
                  toggleBot()
                }}
              >
                {state.settings.running ? 'Robotni to‘xtatish' : 'Robotni ishga tushirish'}
              </button>

              {position && (
                <section className="section">
                  <h2>Pozitsiya</h2>
                  <div className="list">
                    <div className="row">
                      <span className="badge buy">{position.coin}</span>
                      <div className="meta">
                        <strong>{position.amount.toFixed(6)}</strong>
                        <span>O‘rtacha {formatMoney(position.avgPrice)}</span>
                      </div>
                      <div className="amt">
                        <strong>
                          {formatMoney(position.amount * (market?.price ?? position.avgPrice))}
                        </strong>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}

          {tab === 'robot' && (
            <div className="stack">
              <h1 className="page-title">Robot</h1>
              <p className="status-line">{status}</p>

              <section className="section controls">
                <div className="field">
                  <label htmlFor="coin">Kriptovalyuta</label>
                  <select
                    id="coin"
                    value={state.settings.coin}
                    disabled={state.settings.running}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        settings: {
                          ...s.settings,
                          coin: e.target.value as PortfolioState['settings']['coin'],
                        },
                      }))
                    }
                  >
                    {COINS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="strategy">Strategiya</label>
                  <select
                    id="strategy"
                    value={state.settings.strategy}
                    disabled={state.settings.running}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        settings: { ...s.settings, strategy: e.target.value as StrategyId },
                      }))
                    }
                  >
                    {STRATEGIES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <p className="strategy-blurb">{strategy.blurb}</p>
                </div>

                <div className="field">
                  <div className="range-row">
                    <label htmlFor="percent">Har savdoda ulush</label>
                    <strong>{state.settings.tradePercent}%</strong>
                  </div>
                  <input
                    id="percent"
                    type="range"
                    min={5}
                    max={40}
                    step={1}
                    value={state.settings.tradePercent}
                    disabled={state.settings.running}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        settings: { ...s.settings, tradePercent: Number(e.target.value) },
                      }))
                    }
                  />
                </div>

                <div className="field">
                  <div className="range-row">
                    <label htmlFor="interval">Tekshiruv oralig‘i</label>
                    <strong>{state.settings.intervalSec}s</strong>
                  </div>
                  <input
                    id="interval"
                    type="range"
                    min={10}
                    max={60}
                    step={5}
                    value={state.settings.intervalSec}
                    disabled={state.settings.running}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        settings: { ...s.settings, intervalSec: Number(e.target.value) },
                      }))
                    }
                  />
                </div>

                <div className="cta-row">
                  <button
                    type="button"
                    className={`btn btn-primary ${state.settings.running ? 'running' : ''}`}
                    onClick={toggleBot}
                  >
                    {state.settings.running ? 'To‘xtatish' : 'Ishga tushirish'}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={resetAll}>
                    Reset
                  </button>
                </div>
              </section>

              <p className="source-tag">
                Narx manbasi: {source === 'sample' ? 'namuna (offline)' : source}
              </p>
            </div>
          )}

          {tab === 'history' && (
            <div className="stack">
              <h1 className="page-title">Tarix</h1>
              {state.trades.length === 0 ? (
                <p className="empty">Hali savdo yo‘q. Robotni ishga tushiring.</p>
              ) : (
                <div className="list">
                  {state.trades.slice(0, 30).map((t) => (
                    <div className="row" key={t.id}>
                      <span className={`badge ${t.side}`}>{t.side === 'buy' ? 'OLISH' : 'SOTISH'}</span>
                      <div className="meta">
                        <strong>
                          {t.coin} · {formatMoney(t.price)}
                        </strong>
                        <span>
                          {formatTime(t.at)} · {t.reason}
                        </span>
                      </div>
                      <div className="amt">
                        <strong>{formatMoney(t.total)}</strong>
                        <span>{t.amount.toFixed(6)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'more' && (
            <div className="stack">
              <h1 className="page-title">Ilova</h1>

              <div className="install">
                <strong>iPhone’ga o‘rnatish</strong>
                <p>Safari’da ochib Home Screen’ga qo‘shing — oddiy ilova kabi ochiladi.</p>
                <ol className="install-steps">
                  <li>Safari’da Ulashish (□↑) tugmasini bosing</li>
                  <li>«Home Screen’ga qo‘shish» ni tanlang</li>
                  <li>«Qo‘shish» — PULS ikonkasi paydo bo‘ladi</li>
                </ol>
              </div>

              <section className="section">
                <h2>Hisob</h2>
                <div className="stat-grid">
                  <div className="stat">
                    <span>Virtual balans</span>
                    <strong>{formatMoney(STARTING_CASH)}</strong>
                  </div>
                  <div className="stat">
                    <span>Savdolar</span>
                    <strong>{state.trades.length}</strong>
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-full" onClick={resetAll}>
                  Hisobni noldan boshlash
                </button>
              </section>

              <p className="disclaimer">
                Paper-trading: haqiqiy pul ishlatilmaydi. Moliyaviy maslahat emas.
              </p>
            </div>
          )}
        </main>

        <nav className="tabbar" aria-label="Asosiy menyu">
          <button
            type="button"
            className={`tab ${tab === 'home' ? 'active' : ''}`}
            onClick={() => setTab('home')}
          >
            <IconHome active={tab === 'home'} />
            Asosiy
          </button>
          <button
            type="button"
            className={`tab ${tab === 'robot' ? 'active' : ''}`}
            onClick={() => setTab('robot')}
          >
            <IconRobot active={tab === 'robot'} />
            Robot
          </button>
          <button
            type="button"
            className={`tab ${tab === 'history' ? 'active' : ''}`}
            onClick={() => setTab('history')}
          >
            <IconHistory />
            Tarix
          </button>
          <button
            type="button"
            className={`tab ${tab === 'more' ? 'active' : ''}`}
            onClick={() => setTab('more')}
          >
            <IconMore />
            Ilova
          </button>
        </nav>
      </div>
    </>
  )
}
