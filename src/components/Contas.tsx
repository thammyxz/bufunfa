import { Icon } from './ui'
import { useData } from '../lib/data'
import { money, shortDateTime } from '../lib/format'
import { BANK_COLOR, BANK_LABEL, type Bank } from '../lib/types'
import type { InvoiceGroup } from '../lib/plan'

const DAY_MONTH = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })

function startOfToday() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Dinheiro nas contas agora (saldo de cada banco + o que está guardado em cofrinhos). */
export function SaldoContas() {
  const { accounts } = useData()
  const contas = accounts.filter((a) => a.type === 'conta' && !a.archived && a.balance_updated_at)
  if (!contas.length) return null
  const updated = contas.map((a) => a.balance_updated_at!).sort().at(-1)!
  return (
    <div className="section">
      <div className="section-head">
        <h2>Saldo por banco</h2>
      </div>
      <div className="list">
        {contas.map((a) => (
          <div key={a.id} className="set-row">
            <span className="bank-tile" style={{ background: BANK_COLOR[a.bank] }} aria-hidden="true">
              <Icon name="wallet" size={20} />
            </span>
            <span className="grow">
              {a.bank === 'outro' ? a.name : BANK_LABEL[a.bank]}
              {(a.reserved ?? 0) > 0 && <div className="sub num">+ {money(a.reserved!)} guardado em cofrinhos</div>}
            </span>
            <span className="num" style={{ fontWeight: 650 }}>
              {money(a.balance ?? 0)}
            </span>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ margin: '8px 2px 0' }}>
        Direto dos bancos, atualizado em {shortDateTime(updated)}.
      </p>
    </div>
  )
}

/** Cartões lado a lado (rolam para o lado): fatura aberta, vencimento e limite usado. */
export function CartoesTiles({ groups, onOpen }: { groups: InvoiceGroup[]; onOpen: () => void }) {
  const today = startOfToday()
  return (
    <div className="tiles">
      {groups.map((g) => {
        const open = g.invoices[0]
        const used = g.creditLimit && g.availableLimit !== null ? Math.max(0, Math.min(100, ((g.creditLimit - g.availableLimit) / g.creditLimit) * 100)) : null
        const closed = g.lastBill && g.lastBill.due >= today && g.lastBill.total > 0.009 && g.lastBill.paid !== true ? g.lastBill : null
        const color = BANK_COLOR[g.id as Bank] ?? BANK_COLOR.outro
        return (
          <button type="button" key={g.id} className="tile" style={{ ['--b' as string]: color }} onClick={onOpen}>
            <span className="n">{g.name}</span>
            <span className="v num">{money(open.total)}</span>
            <span className="d">{g.configured ? `vence ${DAY_MONTH.format(open.due)}` : 'fatura aberta'}</span>
            {used !== null && (
              <>
                <span className="lim">
                  <i style={{ width: `${used}%` }} />
                </span>
                {g.availableLimit !== null && (
                  <span className="avail">
                    <b className="num">{money(g.availableLimit)}</b> disponível
                  </span>
                )}
                <span className="d">
                  {g.creditLimit ? <span className="num">de {money(g.creditLimit)}</span> : null}
                  {used < 0.5 ? ' · todo livre' : ` · ${Math.round(used)}% usado`}
                </span>
              </>
            )}
            {closed && (
              <span className="d" style={{ color: 'var(--warn)' }}>
                fechada: <span className="num">{money(closed.total)}</span>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** Uma linha por cartão: fatura aberta, quando fecha e vence, limite livre. */
export function FaturaLinhas({ groups, onOpen, expanded }: { groups: InvoiceGroup[]; onOpen?: (g: InvoiceGroup) => void; expanded?: (g: InvoiceGroup) => React.ReactNode }) {
  const today = startOfToday()
  return (
    <div className="list">
      {groups.map((g) => {
        const open = g.invoices[0]
        const closed = g.lastBill && g.lastBill.due >= today && g.lastBill.total > 0.009 ? g.lastBill : null
        return (
          <div key={g.id} className="fatura">
            <button type="button" className="fatura-main" onClick={() => onOpen?.(g)}>
              <span className="bank-tile" style={{ background: BANK_COLOR[g.id as Bank] ?? BANK_COLOR.outro }} aria-hidden="true">
                <Icon name="card" size={20} />
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="name">{g.name}</div>
                <div className="sub">
                  {g.configured ? `fecha ${DAY_MONTH.format(open.closing)}, vence ${DAY_MONTH.format(open.due)}` : 'dias da fatura ainda não conhecidos'}
                </div>
              </div>
              <div className="right">
                <div className="amount num">{money(open.total)}</div>
                {g.availableLimit !== null && <div className="sub num">{money(g.availableLimit)} de limite livre</div>}
              </div>
            </button>
            {closed && (
              <div className="fatura-closed">
                <span>
                  Fatura fechada de <b className="num">{money(closed.total)}</b>, vence {DAY_MONTH.format(closed.due)}
                </span>
                {closed.paid && <span className="badge ok">paga</span>}
              </div>
            )}
            {expanded?.(g)}
          </div>
        )
      })}
    </div>
  )
}
