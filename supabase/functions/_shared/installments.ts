// Parcelas: cada uma no seu mês, nunca o valor cheio.

/** Divide o total em `count` parcelas; os centavos que sobram vão na primeira. */
export function splitInstallments(total: number, count: number): number[] {
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / count)
  const rest = cents - base * count
  return Array.from({ length: count }, (_, i) => (base + (i === 0 ? rest : 0)) / 100)
}

/** Soma meses mantendo o dia (31/jan + 1 mês = 28 ou 29/fev). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime())
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + months)
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, lastDay))
  return d
}

export interface InstallmentRow {
  number: number
  total: number
  amount: number
  date: Date
}

/**
 * @param amount valor informado
 * @param amountIs se o valor informado é o total da compra ou o valor de cada parcela
 */
export function buildInstallments(
  amount: number,
  count: number,
  firstDate: Date,
  amountIs: 'total' | 'parcela',
): InstallmentRow[] {
  const values = amountIs === 'parcela' ? Array<number>(count).fill(Math.round(amount * 100) / 100) : splitInstallments(amount, count)
  return values.map((v, i) => ({ number: i + 1, total: count, amount: v, date: addMonths(firstDate, i) }))
}
