const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function money(n: number): string {
  return BRL.format(n)
}

/** "1.234,56" ou "12,5" → número. Aceita ponto como decimal também. */
export function parseAmount(input: string): number | null {
  let s = input.trim().replace(/[R$\s]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 100) / 100
}

export function amountToInput(n: number): string {
  return n.toFixed(2).replace('.', ',')
}

export interface Month {
  year: number
  month: number // 0-11
}

export function currentMonth(): Month {
  const d = new Date()
  return { year: d.getFullYear(), month: d.getMonth() }
}

export function shiftMonth(m: Month, delta: number): Month {
  const d = new Date(m.year, m.month + delta, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export function monthRange(m: Month): { from: string; to: string } {
  return {
    from: new Date(m.year, m.month, 1).toISOString(),
    to: new Date(m.year, m.month + 1, 1).toISOString(),
  }
}

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

export function monthLabel(m: Month): string {
  const now = currentMonth()
  return m.year === now.year ? MONTHS[m.month] : `${MONTHS[m.month]} ${m.year}`
}

export function sameMonth(a: Month, b: Month): boolean {
  return a.year === b.year && a.month === b.month
}

const DAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
const TIME = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const SHORT = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function dayKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function dayLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (dayKey(date.toISOString()) === dayKey(today.toISOString())) return 'Hoje'
  if (dayKey(date.toISOString()) === dayKey(yesterday.toISOString())) return 'Ontem'
  const s = DAY.format(date)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function timeLabel(iso: string): string {
  return TIME.format(new Date(iso))
}

export function shortDateTime(iso: string): string {
  return SHORT.format(new Date(iso))
}

/** Valor para <input type="date"> no fuso local. */
export function toDateInput(iso: string): string {
  return dayKey(iso)
}

/** Data do input + hora original (ou agora) → ISO. */
export function fromDateInput(value: string, keepTimeFrom?: string): string {
  const [y, m, d] = value.split('-').map(Number)
  const base = keepTimeFrom ? new Date(keepTimeFrom) : new Date()
  return new Date(y, m - 1, d, base.getHours(), base.getMinutes(), base.getSeconds()).toISOString()
}
