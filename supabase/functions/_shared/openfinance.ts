// Converte transações da Pluggy (Open Finance) em lançamentos do app.
// Código puro, sem imports de rede, para testar e usar na Edge Function.

export type OFBank = 'inter' | 'nubank' | 'mercadopago' | 'outro'

export interface PluggyAccount {
  id: string
  type: 'BANK' | 'CREDIT' | string
  subtype?: string | null
  number?: string | null
  name?: string | null
  marketingName?: string | null
  balance?: number | null
  creditData?: { creditLimit?: number | null; availableCreditLimit?: number | null } | null
  bankData?: {
    reservedBalances?: Array<{ name?: string | null; identification?: string | null; availableAmounts?: Array<{ amount?: number | null; currencyCode?: string | null }> | null }> | null
  } | null
}

export interface PluggyBill {
  dueDate: string
  billClosingDate?: string | null
  totalAmount: number
  payments?: Array<{ amount?: number | null }> | null
}

/** Quanto está guardado em cofrinhos/reservas da conta. */
export function reservedTotal(acc: PluggyAccount): number {
  let s = 0
  for (const r of acc.bankData?.reservedBalances ?? []) for (const a of r.availableAmounts ?? []) if (!a.currencyCode || a.currencyCode === 'BRL') s += Number(a.amount ?? 0)
  return Math.round(s * 100) / 100
}

/** Cada cofrinho da conta, com nome e quanto tem guardado. */
export function reserveList(acc: PluggyAccount): Array<{ external_id: string; name: string; amount: number }> {
  return (acc.bankData?.reservedBalances ?? [])
    .map((r) => ({
      external_id: (r.identification || `${acc.id}:${r.name ?? ''}`).slice(0, 120),
      name: (r.name ?? '').trim() || 'Cofrinho',
      amount: Math.round((r.availableAmounts ?? []).reduce((s, a) => s + (!a.currencyCode || a.currencyCode === 'BRL' ? Number(a.amount ?? 0) : 0), 0) * 100) / 100,
    }))
}

/** Dados do cartão: limite e a fatura fechada mais recente (com os dias de fechamento e vencimento). */
export function cardInfo(acc: PluggyAccount, bills: PluggyBill[]) {
  const last = [...bills].filter((b) => b.dueDate).sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0] ?? null
  const paid = last ? (last.payments ?? []).reduce((s, p) => s + Number(p.amount ?? 0), 0) : 0
  const r2 = (n: number) => Math.round(n * 100) / 100
  return {
    credit_limit: acc.creditData?.creditLimit ?? null,
    available_limit: acc.creditData?.availableCreditLimit ?? null,
    bill_total: last ? r2(Number(last.totalAmount)) : null,
    bill_due: last ? last.dueDate.slice(0, 10) : null,
    bill_closing: last?.billClosingDate ? last.billClosingDate.slice(0, 10) : null,
    bill_paid: last ? Number(last.totalAmount) <= 0.009 || paid >= Number(last.totalAmount) - 0.01 : null,
    closing_day: last?.billClosingDate ? Number(last.billClosingDate.slice(8, 10)) : null,
    due_day: last ? Number(last.dueDate.slice(8, 10)) : null,
  }
}

export interface PluggyTx {
  id: string
  description: string
  descriptionRaw?: string | null
  amount: number
  date: string
  type: 'DEBIT' | 'CREDIT' | string
  status?: 'PENDING' | 'POSTED' | string
  currencyCode?: string
  operationType?: string | null
  /** Categoria da própria Pluggy (em inglês), ex.: "Same person transfer", "Credit card payment" */
  category?: string | null
  creditCardMetadata?: {
    installmentNumber?: number | null
    totalInstallments?: number | null
    cardNumber?: string | null
    purchaseDate?: string | null
  } | null
  paymentData?: {
    payer?: { name?: string | null; documentNumber?: { value?: string | null } | null } | null
    receiver?: { name?: string | null; documentNumber?: { value?: string | null } | null } | null
    paymentMethod?: string | null
  } | null
}

export interface MappedTx {
  kind: 'expense' | 'income'
  /** Despesa positiva; estorno de cartão vem negativo. Ganho sempre positivo. */
  amount: number
  merchantRaw: string
  method: 'credito' | 'debito' | 'pix' | 'transferencia' | 'boleto' | 'outro'
  /** Data local (yyyy-mm-dd) */
  day: string
  installmentNumber: number | null
  installmentTotal: number | null
  cardLast4: string | null
  /** Categoria sugerida pelo tipo da operação (nome), antes das regras de loja */
  hintCategory: string | null
}

export type MapResult = { skip: string } | { tx: MappedTx }

const BANK_WORDS: Array<[RegExp, OFBank]> = [
  [/nubank|\bnu pagamentos\b|\bnu\b/i, 'nubank'],
  [/\binter\b|banco inter/i, 'inter'],
  [/mercado ?pago|mercadopago/i, 'mercadopago'],
]

export function detectBank(...texts: Array<string | null | undefined>): OFBank {
  const t = texts.filter(Boolean).join(' ')
  for (const [re, bank] of BANK_WORDS) if (re.test(t)) return bank
  return 'outro'
}

/** Tira "Parcela 2/6", "PARC 02/06" etc. do fim da descrição. */
export function stripInstallment(desc: string): string {
  return desc
    .replace(/\s*[-–]?\s*(?:parc(?:ela)?\.?\s*)?\d{1,2}\s*(?:\/|de)\s*\d{1,2}\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function digits(s: string | null | undefined): string {
  return (s ?? '').replace(/\D/g, '')
}

/** Data da Pluggy (UTC meia-noite) → dia local, sem escorregar para o dia anterior. */
export function toDay(iso: string): string {
  return iso.slice(0, 10)
}

const INVEST = /\b(aplica[cç][aã]o|resgate|rdb|cdb|lci|lca|tesouro|caixinha|cofrinho|porquinho|guardad[oa]|investimento|poupan[cç]a)\b/i
const RESERVE = /^dinheiro (reservado|retirado)\b|\bcaixinha\b|\bcofrinho\b/i
const PAY_ONLINE = /^pagamento on ?line$|^pagamento recebido$/i
const BILL = /\b(pagamento (de |da )?fatura|pagto\.? fatura|pag fatura|fatura (do )?cart[aã]o|pagamento recebido|pagamento de cart[aã]o)\b/i

export function mapPluggyTx(tx: PluggyTx, account: PluggyAccount): MapResult {
  if (tx.currencyCode && tx.currencyCode !== 'BRL') {
    // Compra internacional: a Pluggy manda o valor já convertido em amountInAccountCurrency; sem ele, pula.
    return { skip: 'moeda estrangeira' }
  }
  const desc = (tx.description || tx.descriptionRaw || '').trim()
  const op = (tx.operationType ?? '').toUpperCase()
  const isCredit = account.type === 'CREDIT' || account.subtype === 'CREDIT_CARD'
  const day = toDay(tx.date)

  const payer = tx.paymentData?.payer
  const receiver = tx.paymentData?.receiver
  const payerDoc = digits(payer?.documentNumber?.value)
  const receiverDoc = digits(receiver?.documentNumber?.value)
  if (payerDoc && receiverDoc && payerDoc === receiverDoc) return { skip: 'transferência entre suas contas' }
  const cat = (tx.category ?? '').toLowerCase()
  if (cat === 'credit card payment') return { skip: 'pagamento da fatura' }
  if (cat.startsWith('same person transfer') || cat === 'transfer - internal') return { skip: 'transferência entre suas contas' }

  if (isCredit) {
    if (op === 'PAGAMENTO_FATURA' || (tx.amount < 0 && (BILL.test(desc) || PAY_ONLINE.test(desc)))) return { skip: 'pagamento da fatura' }
    const cc = tx.creditCardMetadata
    const total = cc?.totalInstallments && cc.totalInstallments > 1 ? cc.totalInstallments : null
    if (tx.amount < 0) {
      // Crédito no cartão que não é pagamento: estorno ou cashback.
      return {
        tx: {
          kind: 'expense',
          amount: tx.amount, // negativo: abate o gasto
          merchantRaw: stripInstallment(desc) || 'Estorno',
          method: 'credito',
          day,
          installmentNumber: null,
          installmentTotal: null,
          cardLast4: digits(cc?.cardNumber).slice(-4) || null,
          hintCategory: null,
        },
      }
    }
    // Parcela futura (pendente) que o banco manda com a data da compra: vai para o mês em que é cobrada
    const n = total ? (cc?.installmentNumber ?? null) : null
    const purchaseDay = cc?.purchaseDate ? toDay(cc.purchaseDate) : null
    const chargeDay = n && n > 1 && tx.status === 'PENDING' && purchaseDay === day ? shiftDay(day, n - 1) : day
    return {
      tx: {
        kind: 'expense',
        amount: Math.abs(tx.amount),
        merchantRaw: stripInstallment(desc) || desc,
        method: 'credito',
        day: chargeDay,
        installmentNumber: n,
        installmentTotal: total,
        cardLast4: digits(cc?.cardNumber).slice(-4) || digits(account.number).slice(-4) || null,
        hintCategory: null,
      },
    }
  }

  // Conta corrente / poupança
  if (tx.status === 'PENDING') return { skip: 'agendado ou pendente' }
  // Cofrinhos / reservas (Mercado Pago "Dinheiro reservado/retirado", caixinhas): dinheiro seu mudando de lugar.
  if (op === 'TRANSFERENCIA_SALDO_RESERVADO' || RESERVE.test(desc) || (cat === 'investments' && op !== 'RENDIMENTO_APLIC_FINANCEIRA')) return { skip: 'cofrinho ou reserva' }
  if (op === 'RESGATE_APLIC_FINANCEIRA' || (op !== 'RENDIMENTO_APLIC_FINANCEIRA' && INVEST.test(desc))) return { skip: 'aplicação ou resgate' }
  const outflow = tx.type === 'DEBIT' || (tx.type !== 'CREDIT' && tx.amount < 0)
  if (outflow && (BILL.test(desc) || /\bfatura\b/i.test(desc))) return { skip: 'pagamento da fatura' }

  const pm = (tx.paymentData?.paymentMethod ?? '').toUpperCase()
  const method: MappedTx['method'] =
    op === 'PIX' || pm === 'PIX' || /\bpix\b/i.test(desc)
      ? 'pix'
      : op === 'BOLETO' || pm === 'BOLETO' || /boleto/i.test(desc)
        ? 'boleto'
        : op === 'CARTAO' || /d[eé]bito|compra/i.test(desc)
          ? 'debito'
          : ['TED', 'DOC', 'TRANSFERENCIA_MESMA_INSTITUICAO'].includes(op) || pm === 'TED' || pm === 'DOC' || /transf/i.test(desc)
            ? 'transferencia'
            : 'outro'

  const counterpart = outflow ? receiver?.name : payer?.name
  const merchantRaw = (counterpart && counterpart.trim()) || desc

  let hint: string | null = null
  if (!outflow) {
    if (op === 'FOLHA_PAGAMENTO' || op === 'PORTABILIDADE_SALARIO' || /sal[aá]rio|folha de pag|pagto sal/i.test(desc)) hint = 'Salário'
    else if (op === 'RENDIMENTO_APLIC_FINANCEIRA' || /rendimento/i.test(desc)) hint = 'Rendimentos'
    else if (/estorno|reembolso|devolu/i.test(desc)) hint = 'Reembolsos'
    else if (method === 'pix' || method === 'transferencia') hint = 'Pix e transferências'
  } else if (op === 'TARIFA_SERVICOS_AVULSOS' || op === 'PACOTE_TARIFA_SERVICOS' || /tarifa/i.test(desc)) {
    hint = 'Outros'
  }

  return {
    tx: {
      kind: outflow ? 'expense' : 'income',
      amount: Math.abs(tx.amount),
      merchantRaw,
      method,
      day,
      installmentNumber: null,
      installmentTotal: null,
      cardLast4: null,
      hintCategory: hint,
    },
  }
}

/** Soma meses a um yyyy-mm-dd mantendo o dia (31/jan + 1 mês = último dia de fevereiro). */
export function shiftDay(day: string, months: number): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number)
  const idx = y * 12 + (m - 1) + months
  const ny = Math.floor(idx / 12)
  const nm = idx - ny * 12
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/**
 * Alguns bancos (o Inter) mandam todas as parcelas de uma compra com a data da compra.
 * Cada parcela vai para o seu mês: a parcela n fica n-1 meses depois da compra.
 * Só mexe quando chegam duas ou mais parcelas da mesma compra no mesmo dia; quem já manda
 * cada parcela na data dela (Nubank) fica como está.
 */
export function spreadInstallments(list: MappedTx[]): void {
  const groups = new Map<string, MappedTx[]>()
  for (const tx of list) {
    if (!tx.installmentTotal || !tx.installmentNumber || tx.amount <= 0) continue
    const key = `${tx.cardLast4 ?? ''}|${tx.merchantRaw}|${tx.installmentTotal}|${tx.day}`
    const g = groups.get(key)
    if (g) g.push(tx)
    else groups.set(key, [tx])
  }
  for (const g of groups.values()) {
    if (new Set(g.map((t) => t.installmentNumber)).size < 2) continue
    for (const tx of g) tx.day = shiftDay(tx.day, tx.installmentNumber! - 1)
  }
}

/** Diferença em dias entre dois yyyy-mm-dd (ou ISO). */
export function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86_400_000
}
