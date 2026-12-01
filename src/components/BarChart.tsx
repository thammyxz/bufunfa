import { money } from '../lib/format'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function monthShort(key: string): string {
  const [y, m] = key.split('-').map(Number)
  const now = new Date()
  return m === 1 || y !== now.getFullYear() ? `${SHORT[m - 1]}/${String(y).slice(2)}` : SHORT[m - 1]
}

function compact(n: number): string {
  if (n >= 1000) return `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: n >= 10000 ? 0 : 1 })} mil`
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
}

export interface BarDatum {
  key: string
  a: number // gastos
  b?: number // ganhos
}

/** Barras por mês. `a` = gastos (claro), `b` = ganhos (verde), lado a lado. */
export function BarChart({
  data,
  selected,
  onSelect,
  color = 'var(--accent)',
  height = 170,
}: {
  data: BarDatum[]
  selected?: string | null
  onSelect?: (key: string) => void
  color?: string
  height?: number
}) {
  const W = 340
  const H = height
  const top = 18
  const bottom = 22
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b ?? 0]))
  const slot = W / data.length
  const pair = data.some((d) => d.b !== undefined)
  const bw = Math.min(pair ? 11 : 18, slot / (pair ? 3 : 2))
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }} role="img" aria-label="Gráfico por mês">
      {[0.5, 1].map((f) => (
        <g key={f}>
          <line x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" strokeDasharray="3 4" />
          <text x={0} y={y(max * f) - 4} textAnchor="start" fontSize={9} fill="var(--faint)">
            {compact(max * f)}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const cx = slot * i + slot / 2
        const isSel = selected === d.key
        const dim = 1
        return (
          <g key={d.key} onClick={() => onSelect?.(d.key)} style={{ cursor: onSelect ? 'pointer' : 'default' }} opacity={dim}>
            <rect x={slot * i} y={0} width={slot} height={H} fill="transparent" />
            <rect x={pair ? cx - bw - 1 : cx - bw / 2} y={y(d.a)} width={bw} height={Math.max(0, H - bottom - y(d.a))} rx={4} fill={color}>
              <title>{`Gastos ${money(d.a)}`}</title>
            </rect>
            {pair && (
              <rect x={cx + 1} y={y(d.b ?? 0)} width={bw} height={Math.max(0, H - bottom - y(d.b ?? 0))} rx={4} fill="var(--income-fill)">
                <title>{`Ganhos ${money(d.b ?? 0)}`}</title>
              </rect>
            )}
            <text x={cx} y={H - 6} textAnchor="middle" fontSize={10} fill={isSel ? 'var(--text)' : 'var(--muted)'} fontWeight={isSel ? 700 : 500}>
              {monthShort(d.key)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
