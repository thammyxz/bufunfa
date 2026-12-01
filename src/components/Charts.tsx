// Gráficos do Resumo, desenhados em SVG (sem bibliotecas).
import { money } from '../lib/format'
import type { Forecast } from '../lib/forecast'

// Cores do tema (mudam sozinhas no modo noturno)
const INK = 'var(--text)'
const MUTED = 'var(--muted)'
const FAINT = 'var(--faint)'
const RED = 'var(--danger-fill)'
const GREEN = 'var(--income-fill)'
const VIOLET = 'var(--accent-fg)'
const TRACK = 'var(--surface-3)'
const DOT_RING = 'var(--surface)'
const DM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })

/** Saldo livre previsto, em degraus, com a parte negativa em vermelho. */
export function ForecastChart({ forecast }: { forecast: Forecast }) {
  const W = 320
  const H = 92
  const pts = forecast.points
  if (pts.length < 2) return null
  const lo = Math.min(0, forecast.min.balance)
  const base = Math.max(forecast.start, 0)
  const hi = base + Math.max(150, (base - lo) * 0.45)
  const x = (i: number) => 6 + (i / (pts.length - 1)) * (W - 12)
  const y = (v: number) => 8 + ((hi - Math.min(v, hi)) / (hi - lo || 1)) * (H - 24)
  const z = y(0)

  let line = `M${x(0)} ${y(pts[0].balance)}`
  let area = `M${x(0)} ${z} L${x(0)} ${y(Math.min(0, pts[0].balance))}`
  let up = `M${x(0)} ${z} L${x(0)} ${y(Math.max(0, pts[0].balance))}`
  for (let i = 1; i < pts.length; i++) {
    line += ` H${x(i)} V${y(pts[i].balance)}`
    area += ` H${x(i)} V${y(Math.min(0, pts[i].balance))}`
    up += ` H${x(i)} V${y(Math.max(0, pts[i].balance))}`
  }
  area += ` V${z} Z`
  up += ` V${z} Z`

  const marks = forecast.events
    .map((e) => {
      const i = pts.findIndex((p) => p.date.getTime() === new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate()).getTime())
      return i < 0 ? null : { i, e, b: pts[i].balance }
    })
    .filter(Boolean) as Array<{ i: number; e: Forecast['events'][number]; b: number }>

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', marginTop: 8 }} role="img" aria-label="Saldo livre previsto">
      <defs>
        <linearGradient id="fc-up" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={VIOLET} stopOpacity={0.28} />
          <stop offset="1" stopColor={VIOLET} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={up} fill="url(#fc-up)" />
      <path d={area} fill={RED} opacity={0.25} />
      <line x1={4} x2={W - 4} y1={z} y2={z} stroke={FAINT} strokeDasharray="3 3" />
      <text x={6} y={z - 4} fontSize={9} fill={FAINT}>
        R$ 0
      </text>
      <path d={line} fill="none" stroke={VIOLET} strokeWidth={2.2} strokeLinejoin="round" />
      {marks.map(({ i, e, b }, k) => (
        <circle key={k} cx={x(i)} cy={y(b)} r={4} fill={e.amount > 0 ? GREEN : b < 0 ? RED : VIOLET} stroke={DOT_RING} strokeWidth={1.5} />
      ))}
      <text x={6} y={H - 2} fontSize={9} fill={FAINT}>
        hoje
      </text>
      <text x={W - 6} y={H - 2} fontSize={9} fill={FAINT} textAnchor="end">
        {DM.format(pts[pts.length - 1].date)}
      </text>
    </svg>
  )
}

export interface RingItem {
  id: string
  name: string
  color: string
  value: number
}

/** Anel de gastos por categoria, com o total no meio. */
export function CategoryRing({ items, total }: { items: RingItem[]; total: number }) {
  const r = 44
  const C = 2 * Math.PI * r
  let off = 0
  const gap = items.length > 1 ? 1.6 : 0
  return (
    <div className="ring">
      <svg viewBox="0 0 120 120" width={124} height={124} aria-hidden="true">
        <circle cx={60} cy={60} r={r} fill="none" stroke={TRACK} strokeWidth={15} />
        {items.map((it) => {
          const len = total > 0 ? (it.value / total) * C : 0
          const el = (
            <circle
              key={it.id}
              cx={60}
              cy={60}
              r={r}
              fill="none"
              stroke={it.color}
              strokeWidth={15}
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`}
              strokeDashoffset={-off}
              transform="rotate(-90 60 60)"
            />
          )
          off += len
          return el
        })}
      </svg>
      <div className="ring-center">
        <b className="num">{money(total).replace(/,\d\d$/, '')}</b>
        <span>de gastos</span>
      </div>
    </div>
  )
}

/** Gasto acumulado do mês, comparado com o mês anterior. */
export function PaceChart({ current, previous, upToDay, prevLabel }: { current: number[]; previous: number[]; upToDay: number; prevLabel: string }) {
  const W = 320
  const H = 78
  const max = Math.max(1, ...current.slice(0, upToDay), ...previous)
  const n = Math.max(current.length, previous.length)
  const x = (i: number) => 4 + (i / (n - 1)) * (W - 8)
  const y = (v: number) => H - 14 - (v / max) * (H - 24)
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const cur = current.slice(0, upToDay)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }} role="img" aria-label="Ritmo de gastos do mês">
      <path d={path(previous)} fill="none" stroke={FAINT} strokeWidth={1.5} strokeDasharray="3 3" />
      {cur.length > 1 && <path d={path(cur)} fill="none" stroke={VIOLET} strokeWidth={2.4} strokeLinejoin="round" />}
      {cur.length > 0 && <circle cx={x(cur.length - 1)} cy={y(cur[cur.length - 1])} r={4} fill={VIOLET} stroke={DOT_RING} strokeWidth={1.5} />}
      <text x={W - 4} y={Math.max(10, y(previous[previous.length - 1] ?? 0) - 4)} fontSize={9} fill={MUTED} textAnchor="end">
        {prevLabel}
      </text>
      <text x={4} y={H - 2} fontSize={9} fill={FAINT}>
        dia 1
      </text>
      <text x={W - 4} y={H - 2} fontSize={9} fill={FAINT} textAnchor="end">
        dia {n}
      </text>
    </svg>
  )
}

/** Anel de progresso pequeno (metas e cofrinhos). */
export function ProgressRing({ pct, color = GREEN, size = 46 }: { pct: number; color?: string; size?: number }) {
  const r = 19
  const C = 2 * Math.PI * r
  const p = Math.max(0, Math.min(100, pct))
  return (
    <svg viewBox="0 0 46 46" width={size} height={size} style={{ flex: 'none' }} aria-hidden="true">
      <circle cx={23} cy={23} r={r} fill="none" stroke={TRACK} strokeWidth={5} />
      {p > 0 && <circle cx={23} cy={23} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(p / 100) * C} ${C}`} transform="rotate(-90 23 23)" />}
      <text x={23} y={26.5} textAnchor="middle" fontSize={10} fontWeight={700} fill={INK}>
        {Math.round(p)}%
      </text>
    </svg>
  )
}
