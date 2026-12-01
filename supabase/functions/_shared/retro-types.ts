// Tipos da retrospectiva (usados pelo app e pelo servidor).

export interface RetroStats {
  month: string
  label: string
  income: number
  expense: number
  saved: number
  prevExpense: number | null
  prevLabel: string
  categories: Array<{ name: string; amount: number; pct: number }>
  biggest: { description: string; amount: number; day: number } | null
  merchants: Array<{ name: string; count: number; total: number }>
  subscriptions: { monthly: number; yearly: number }
  noSpendDays: number
  days: number
}

export interface RetroAi {
  titulo: string
  curiosidades: string[]
  dica: string
}
