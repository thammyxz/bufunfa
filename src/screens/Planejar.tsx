import { useEffect, useMemo, useState } from 'react'
import { BigMoney, CatIcon, Icon, Sheet, Spinner, useToast, type IconName } from '../components/ui'
import { BarChart, monthShort } from '../components/BarChart'
import { fetchRange, useData } from '../lib/data'
import { amountToInput, money, parseAmount, type Month } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Account, Goal, Transaction } from '../lib/types'
import {
  budgetLevel,
  buildInstallmentPlans,
  buildInvoices,
  buildRecurringList,
  buildSubscriptions,
  monthKey,
  monthlyNeeded,
  monthlyTotals,
  perDayLeft,
  type InvoiceGroup,
  type RecurringItem,
  type RecurringRow,
} from '../lib/plan'
import { merchantKey } from '../../supabase/functions/_shared/categorize'
import { PossoComprar } from '../components/PossoComprar'
import { FuturosSection } from '../components/Futuros'
import { FaturaLinhas } from '../components/Contas'
import { ProgressRing } from '../components/Charts'
import { vivid } from '../lib/colors'

export type PlanSection = 'orcamento' | 'faturas' | 'fixos' | 'metas' | 'evolucao'

const SECTIONS: Array<[PlanSection, string, IconName, string]> = [
  ['orcamento', 'Orçamento', 'gauge', '#5b47d6'],
  ['faturas', 'Faturas', 'card', '#e5573a'],
  ['fixos', 'Fixos', 'repeat', '#14a3a0'],
  ['metas', 'Metas', 'piggy', '#e8559a'],
  ['evolucao', 'Evolução', 'chart', '#3d82f0'],
]

const LONG_MONTH = new Intl.DateTimeFormat('pt-BR', { month: 'long' })

export function Planejar({ section, setSection, openMonth }: { section: PlanSection; setSection: (s: PlanSection) => void; openMonth: (m: Month) => void }) {
  const { version } = useData()
  const [txs, setTxs] = useState<Transaction[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const now = new Date()
    const from = new Date(now.getFullYear(), now.getMonth() - 11, 1).toISOString()
    const to = new Date(now.getFullYear(), now.getMonth() + 8, 1).toISOString()
    fetchRange(from, to)
      .then((d) => alive && setTxs(d))
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [version])

  return (
    <>
      <div className="screen-title">
        <h1>Planejar</h1>
      </div>
      <nav className="plan-nav" aria-label="Partes do planejamento">
        {SECTIONS.map(([id, label, icon, color]) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)} style={{ ['--c' as string]: color }}>
            <i>
              <Icon name={icon} size={22} />
            </i>
            {label}
          </button>
        ))}
      </nav>
      {error && <div className="error">{error}</div>}
      {!txs ? (
        <Spinner />
      ) : (
        <div className={`plan-body plan-${section}`}>
          {section === 'orcamento' && <Orcamento txs={txs} />}
          {section === 'faturas' && <Faturas txs={txs} />}
          {section === 'fixos' && <Fixos txs={txs} />}
          {section === 'metas' && <Metas />}
          {section === 'evolucao' && <Evolucao txs={txs} openMonth={openMonth} />}
        </div>
      )}
    </>
  )
}

const LEVEL_COLOR = { ok: 'var(--income)', atencao: 'var(--warn)', estourou: 'var(--danger)' }

// ------------------------------------------------------------------ Orçamento

function Orcamento({ txs }: { txs: Transaction[] }) {
  const { settings, catById } = useData()
  const [editing, setEditing] = useState(false)
  const today = new Date()
  const current = monthKey(today)

  const monthTx = useMemo(() => txs.filter((t) => t.kind === 'expense' && monthKey(new Date(t.occurred_at)) === current), [txs, current])
  const spent = monthTx.reduce((s, t) => s + t.amount, 0)
  const top = useMemo(() => {
    const m = new Map<string | null, number>()
    for (const t of monthTx) m.set(t.category_id, (m.get(t.category_id) ?? 0) + t.amount)
    return [...m.entries()].filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 5)
  }, [monthTx])
  const limit = settings.monthly_limit

  return (
    <>
      {!limit ? (
        <div className="card">
          <b>Defina quanto quer gastar por mês, no total.</b>
          <p className="muted small">O app mostra quanto já foi, quanto ainda dá para gastar por dia, e avisa no Resumo quando passar de 80%.</p>
          <p className="small" style={{ marginBottom: 12 }}>
            Este mês você já gastou <b className="num">{money(spent)}</b>.
          </p>
          <button type="button" className="btn primary" onClick={() => setEditing(true)}>
            Definir limite do mês
          </button>
        </div>
      ) : (
        <button type="button" className="hero" style={{ width: '100%', textAlign: 'left', display: 'block' }} onClick={() => setEditing(true)}>
          <div className="label">Ainda dá para gastar em {LONG_MONTH.format(today)}</div>
          <div className={`balance num ${spent > limit ? 'neg' : ''}`} style={{ marginBottom: 4 }}>
            <BigMoney value={limit - spent} />
          </div>
          <div className="small muted">
            {money(spent)} de {money(limit)} · toque para mudar o limite
          </div>
          <div style={{ height: 8, borderRadius: 4, background: 'var(--surface-3)', marginTop: 12, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${Math.min(100, (spent / limit) * 100)}%`, background: LEVEL_COLOR[budgetLevel(spent, limit)] }} />
          </div>
          {spent < limit && (
            <div className="compare">
              Uns <b className="num">{money(perDayLeft(spent, limit, today))}</b> por dia até o fim do mês
            </div>
          )}
        </button>
      )}

      {top.length > 0 && (
        <div className="section">
          <div className="section-head">
            <h2>Para onde está indo</h2>
          </div>
          <div className="list">
            {top.map(([id, v]) => {
              const c = id ? catById.get(id) : null
              return (
                <div key={id ?? 'none'} className="cat-row">
                  <CatIcon cat={c} />
                  <div>
                    <div className="name">{c?.name ?? 'A categorizar'}</div>
                    <div className="bar">
                      <span style={{ width: `${Math.max(2, (v / spent) * 100)}%`, background: c ? vivid(c.color) : 'var(--faint)' }} />
                    </div>
                  </div>
                  <div className="right num" style={{ fontWeight: 600 }}>
                    {money(v)}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {editing && <LimitEditor onClose={() => setEditing(false)} />}
    </>
  )
}

function LimitEditor({ onClose }: { onClose: () => void }) {
  const { settings, bump } = useData()
  const [value, setValue] = useState(settings.monthly_limit ? amountToInput(settings.monthly_limit) : '')
  const [error, setError] = useState<string | null>(null)

  async function save(remove = false) {
    const amount = remove ? null : parseAmount(value)
    if (!remove && (!amount || amount <= 0)) return setError('Informe um valor maior que zero.')
    const { error: e } = await supabase.from('user_settings').upsert({ monthly_limit: amount, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  return (
    <Sheet title="Limite do mês" onClose={onClose} action={{ label: 'Salvar', onClick: () => save() }}>
      <label className="amount-input">
        <span>R$</span>
        <input inputMode="decimal" placeholder="0,00" value={value} autoFocus onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ''))} style={{ width: `${Math.max(4, value.length) * 0.62 + 0.3}em` }} aria-label="Limite por mês" />
      </label>
      <p className="small muted" style={{ textAlign: 'center', marginTop: 0 }}>
        de gastos por mês, somando tudo
      </p>
      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 16 }} onClick={() => save()}>
        Salvar
      </button>
      {settings.monthly_limit && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={() => save(true)}>
          Tirar o limite
        </button>
      )}
    </Sheet>
  )
}

// ------------------------------------------------------------------ Faturas

function Faturas({ txs }: { txs: Transaction[] }) {
  const { accounts, catById } = useData()
  const [config, setConfig] = useState<InvoiceGroup | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const groups = useMemo(() => buildInvoices(accounts.filter((a) => !a.archived), txs, new Date(), 6), [accounts, txs])

  if (groups.length === 0) {
    return (
      <div className="empty">
        <span className="big">💳</span>
        Nenhum cartão de crédito ainda. Eles aparecem sozinhos com a primeira notificação ou com o Open Finance, ou você adiciona em Ajustes.
      </div>
    )
  }

  const totalOpen = groups.reduce((s, g) => s + g.invoices[0].total, 0)
  const plans = buildInstallmentPlans(txs, new Date())
  const perMonth = plans.reduce((s, p) => s + p.amount, 0)

  return (
    <>
      <div className="hero">
        <div className="label">Faturas abertas, somando {groups.length === 1 ? 'o cartão' : `os ${groups.length} cartões`}</div>
        <div className="balance num" style={{ marginBottom: 6 }}>
          <BigMoney value={totalOpen} />
        </div>
        <div className="small muted">Cada fatura ainda recebe compras até o dia em que fecha. Toque num cartão para ver os próximos meses.</div>
      </div>

      <div className="section">
        <FaturaLinhas
          groups={groups}
          onOpen={(g) => setOpenId(openId === g.id ? null : g.id)}
          expanded={(g) => {
            if (openId !== g.id) return null
            const [open, ...next] = g.invoices
            const committed = next.reduce((s, i) => s + i.total, 0)
            const max = Math.max(1, ...next.map((i) => i.total))
            return (
              <div className="fatura-more">
                <div className="small muted">
                  {open.count} {open.count === 1 ? 'compra' : 'compras'} na fatura aberta
                  {open.installments > 0 && `, ${money(open.installments)} delas em parcelas`}
                  {g.creditLimit !== null && `. Limite total de ${money(g.creditLimit)}`}.
                </div>
                {committed > 0 ? (
                  <>
                    <div className="small" style={{ margin: '12px 0 6px' }}>
                      Já comprometido nas próximas faturas: <b className="num">{money(committed)}</b>
                    </div>
                    {next
                      .filter((i) => i.total > 0.004)
                      .map((i) => (
                        <div key={i.dueMonth} className="row" style={{ gap: 10, margin: '6px 0' }}>
                          <span className="small muted" style={{ width: 52 }}>
                            {monthShort(i.dueMonth)}
                          </span>
                          <div style={{ flex: 1, height: 5, background: 'var(--surface-2)' }}>
                            <span style={{ display: 'block', height: '100%', width: `${(i.total / max) * 100}%`, background: 'var(--info)' }} />
                          </div>
                          <span className="small num" style={{ width: 92, textAlign: 'right' }}>
                            {money(i.total)}
                          </span>
                        </div>
                      ))}
                  </>
                ) : (
                  <div className="small muted" style={{ marginTop: 8 }}>
                    Nada comprometido nas próximas faturas.
                  </div>
                )}
                <button type="button" className="btn small" style={{ marginTop: 12 }} onClick={() => setConfig(g)}>
                  {g.configured ? `Fecha dia ${g.closingDay}, vence dia ${g.dueDay}: mudar` : 'Informar os dias da fatura'}
                </button>
              </div>
            )
          }}
        />
      </div>
      {plans.length > 0 && (
        <div className="section">
          <div className="section-head">
            <h2>Parcelas em andamento</h2>
            <span className="aside">
              <span className="num">{money(perMonth)}</span> por mês
            </span>
          </div>
          <div className="list">
            {plans.map((p) => (
              <div key={p.key} className="plan-row">
                <CatIcon cat={p.categoryId ? catById.get(p.categoryId) : null} size={36} />
                <div className="plan-body-row">
                <div className="top">
                  <span className="name">{p.name}</span>
                  <span className="num">{money(p.amount)}</span>
                </div>
                <div className="prog">
                  <i style={{ width: `${(p.current / p.total) * 100}%` }} />
                </div>
                <div className="small muted">
                  {p.current} de {p.total} · falta <span className="num">{money(p.remainingAmount)}</span> · última em {monthShort(p.endMonth)}
                </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {config && <InvoiceConfig group={config} accounts={accounts} onClose={() => setConfig(null)} />}
    </>
  )
}

function InvoiceConfig({ group, accounts, onClose }: { group: InvoiceGroup; accounts: Account[]; onClose: () => void }) {
  const { bump } = useData()
  const [closing, setClosing] = useState(group.closingDay ? String(group.closingDay) : '')
  const [due, setDue] = useState(group.dueDay ? String(group.dueDay) : '')
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const c = Number(closing)
    const d = Number(due)
    if (!(c >= 1 && c <= 31 && d >= 1 && d <= 31)) return setError('Use dias de 1 a 31.')
    const ids = accounts.filter((a) => a.type === 'credito' && (a.bank === group.id || a.id === group.id)).map((a) => a.id)
    const { error: e } = await supabase.from('accounts').update({ closing_day: c, due_day: d }).in('id', ids)
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  return (
    <Sheet title={`Fatura ${group.name}`} onClose={onClose} action={{ label: 'Salvar', onClick: save }}>
      <p className="small muted" style={{ marginTop: 0 }}>
        Veja no app do banco, na tela da fatura: o dia em que ela fecha e o dia em que vence.
      </p>
      <div className="btn-row">
        <label className="field" style={{ marginTop: 0 }}>
          <span className="label">Fecha no dia</span>
          <input className="input num" inputMode="numeric" maxLength={2} value={closing} onChange={(e) => setClosing(e.target.value.replace(/\D/g, ''))} placeholder="3" />
        </label>
        <label className="field" style={{ marginTop: 0 }}>
          <span className="label">Vence no dia</span>
          <input className="input num" inputMode="numeric" maxLength={2} value={due} onChange={(e) => setDue(e.target.value.replace(/\D/g, ''))} placeholder="10" />
        </label>
      </div>
      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 20 }} onClick={save}>
        Salvar
      </button>
    </Sheet>
  )
}

// ------------------------------------------------------------------ Fixos

function Fixos({ txs }: { txs: Transaction[] }) {
  const { version, bump, catById, categories } = useData()
  const toast = useToast()
  const [rows, setRows] = useState<RecurringRow[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<RecurringItem | null>(null)

  useEffect(() => {
    supabase
      .from('recurring')
      .select('*')
      .then(({ data }) => setRows(((data ?? []) as RecurringRow[]).map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) }))))
  }, [version])

  const items = useMemo(() => (rows ? buildRecurringList(txs, rows, new Date(), merchantKey) : []), [txs, rows])
  const subs = useMemo(() => {
    const ids = new Set(categories.filter((c) => c.kind === 'expense' && /assinatura|streaming/i.test(c.name)).map((c) => c.id))
    return buildSubscriptions(txs, new Date(), ids)
  }, [txs, categories])
  if (!rows) return <Spinner />

  const expenses = items.filter((i) => i.kind === 'expense')
  const incomes = items.filter((i) => i.kind === 'income')
  const total = expenses.reduce((s, i) => s + i.amount, 0)
  const paid = expenses.filter((i) => i.paidThisMonth).reduce((s, i) => s + (i.paidAmount ?? i.amount), 0)
  const pending = expenses.filter((i) => !i.paidThisMonth).reduce((s, i) => s + i.amount, 0)
  const incomeTotal = incomes.reduce((s, i) => s + i.amount, 0)
  const today = new Date().getDate()

  async function decide(item: RecurringItem, status: 'confirmado' | 'ignorado') {
    const { error } = await supabase
      .from('recurring')
      .upsert({ merchant_key: item.merchantKey, name: item.name, amount: item.amount, day: item.day, category_id: item.categoryId, kind: item.kind, account_id: item.accountId, status }, { onConflict: 'user_id,merchant_key' })
    if (error) return toast(error.message)
    toast(status === 'confirmado' ? 'Marcado como fixo' : 'Não aparece mais aqui')
    bump()
  }

  return (
    <>
      <div className="hero">
        <div className="label">Gastos fixos por mês</div>
        <div className="balance num" style={{ marginBottom: 14 }}>
          <BigMoney value={total} />
        </div>
        <div className="hero-stats">
          <div className="hero-stat">
            <div className="k">Já caiu este mês</div>
            <div className="v num">{money(paid)}</div>
          </div>
          <div className="hero-stat">
            <div className="k">Ainda vai cair</div>
            <div className="v num" style={{ color: pending ? 'var(--warn)' : undefined }}>
              {money(pending)}
            </div>
          </div>
        </div>
        {incomeTotal > 0 && (
          <div className="compare">
            Ganhos fixos: <b className="num" style={{ color: 'var(--income)' }}>{money(incomeTotal)}</b> por mês
          </div>
        )}
      </div>

      {subs.items.length > 0 && (
        <div className="section">
          <div className="section-head">
            <h2>Assinaturas</h2>
            <span className="aside">
              <span className="num">{money(subs.monthly)}</span> por mês
            </span>
          </div>
          <p className="small muted" style={{ margin: '0 4px 10px' }}>
            Uns <b className="num" style={{ color: 'var(--text)' }}>{money(subs.yearly)}</b> por ano, no ritmo do último mês.
          </p>
          <div className="list">
            {subs.items.map((s) => (
              <div key={s.key} className="tx" style={{ cursor: 'default' }}>
                <CatIcon cat={s.categoryId ? catById.get(s.categoryId) : null} />
                <div style={{ minWidth: 0 }}>
                  <div className="title">{s.name}</div>
                  <div className="sub">
                    {s.charges > 1 && <span className="badge warn">{s.charges} cobranças no mês</span>}{' '}
                    {s.increased && <span className="badge warn">ficou mais cara</span>}{' '}
                    {s.isNew && s.charges === 1 && <span className="badge info">nova</span>}{' '}
                    {s.charges > 1 ? 'vale conferir se não ficou em dobro' : `cobra por volta do dia ${s.day}`}
                  </div>
                </div>
                <div className="amount num">{money(s.monthly)}</div>
              </div>
            ))}
          </div>
          {subs.iof > 0 && (
            <p className="small muted" style={{ margin: '8px 4px 0' }}>
              E mais <b className="num">{money(subs.iof)}</b> de IOF de compra internacional.
            </p>
          )}
        </div>
      )}

      <div className="section">
        <div className="section-head">
          <h2>Contas, assinaturas e salário</h2>
          <button type="button" className="aside" style={{ color: 'var(--accent-fg)' }} onClick={() => setAdding(true)}>
            Adicionar
          </button>
        </div>
        {items.length === 0 ? (
          <div className="list">
            <div className="empty small">
              Nada detectado ainda. O app reconhece sozinho o que se repete todo mês (precisa de uns 2 meses de histórico). Contas pagas por Pix, como aluguel, você adiciona em “Adicionar”.
            </div>
          </div>
        ) : (
          <div className="list">
            {items.map((i) => (
              <div key={i.key}>
                <button type="button" className="tx" onClick={() => setOpen(i)}>
                  <CatIcon cat={i.categoryId ? catById.get(i.categoryId) : null} />
                  <div style={{ minWidth: 0 }}>
                    <div className="title">{i.name}</div>
                    <div className="sub">
                      {i.paidThisMonth ? (
                        <span className="badge ok">pago</span>
                      ) : i.day < today ? (
                        <span className="badge warn">dia {i.day} · {i.kind === 'income' ? 'ainda não caiu?' : 'atrasado?'}</span>
                      ) : (
                        <span className="badge">dia {i.day}</span>
                      )}{' '}
                      {i.source === 'detectado' ? 'detectado' : i.source === 'manual' ? 'adicionado' : 'confirmado'}
                    </div>
                  </div>
                  <div className={`amount num ${i.kind === 'income' ? 'income' : ''}`}>
                    {i.kind === 'income' ? '+' : ''}
                    {money(i.amount)}
                  </div>
                </button>
                {i.source === 'detectado' && (
                  <div className="row" style={{ padding: '0 14px 12px 66px', gap: 8 }}>
                    <button type="button" className="btn small" onClick={() => decide(i, 'confirmado')}>
                      {i.kind === 'income' ? 'Cai todo mês' : 'É fixo'}
                    </button>
                    <button type="button" className="btn small muted" onClick={() => decide(i, 'ignorado')}>
                      Não é
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {adding && <RecurringEditor onClose={() => setAdding(false)} />}
      {open && <RecurringEditor item={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function RecurringEditor({ item, onClose }: { item?: RecurringItem; onClose: () => void }) {
  const { categories, accounts, bump } = useData()
  const [kind, setKind] = useState<'expense' | 'income'>(item?.kind ?? 'expense')
  const [accountId, setAccountId] = useState<string | null>(item?.accountId ?? null)
  const [name, setName] = useState(item?.name ?? '')
  const [value, setValue] = useState(item ? amountToInput(item.amount) : '')
  const [day, setDay] = useState(item ? String(item.day) : '')
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? null)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const amount = parseAmount(value)
    const d = Number(day)
    if (!name.trim()) return setError('Dê um nome.')
    if (!amount || amount <= 0) return setError('Informe o valor.')
    if (!(d >= 1 && d <= 31)) return setError('Dia de 1 a 31.')
    const row = { name: name.trim(), amount, day: d, category_id: categoryId, kind, account_id: accountId, status: 'confirmado' as const }
    const { error: e } = item?.recurringId
      ? await supabase.from('recurring').update(row).eq('id', item.recurringId)
      : item?.merchantKey
        ? await supabase.from('recurring').upsert({ ...row, merchant_key: item.merchantKey }, { onConflict: 'user_id,merchant_key' })
        : await supabase.from('recurring').insert(row)
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  async function remove() {
    if (!item) return
    if (item.recurringId && !item.merchantKey) await supabase.from('recurring').delete().eq('id', item.recurringId)
    else
      await supabase
        .from('recurring')
        .upsert({ merchant_key: item.merchantKey, name: item.name, status: 'ignorado' }, { onConflict: 'user_id,merchant_key' })
    bump()
    onClose()
  }

  return (
    <Sheet title={item ? (kind === 'income' ? 'Ganho fixo' : 'Gasto fixo') : 'Novo fixo'} onClose={onClose} action={{ label: 'Salvar', onClick: save }}>
      {!item?.merchantKey && (
        <div className="segmented" style={{ marginBottom: 14 }}>
          <button type="button" aria-pressed={kind === 'expense'} onClick={() => { setKind('expense'); setCategoryId(null) }}>
            Gasto
          </button>
          <button type="button" aria-pressed={kind === 'income'} onClick={() => { setKind('income'); setCategoryId(null) }}>
            Ganho
          </button>
        </div>
      )}
      <label className="field" style={{ marginTop: 0 }}>
        <span className="label">Nome</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Aluguel" />
      </label>
      <div className="btn-row">
        <label className="field">
          <span className="label">Valor</span>
          <input className="input num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,00" />
        </label>
        <label className="field">
          <span className="label">Dia do mês</span>
          <input className="input num" inputMode="numeric" maxLength={2} value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, ''))} placeholder="5" />
        </label>
      </div>
      <div className="field">
        <span className="label">Categoria</span>
        <div className="chips" style={{ marginTop: 0 }}>
          {categories
            .filter((c) => c.kind === kind)
            .map((c) => (
              <button type="button" key={c.id} className="chip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                {c.icon} {c.name}
              </button>
            ))}
        </div>
      </div>
      <div className="field">
        <span className="label">Onde cai</span>
        <div className="chips" style={{ marginTop: 0 }}>
          {accounts
            .filter((a) => !a.archived)
            .map((a) => (
              <button type="button" key={a.id} className="chip" aria-pressed={accountId === a.id} onClick={() => setAccountId(accountId === a.id ? null : a.id)}>
                {a.name}
              </button>
            ))}
        </div>
        <p className="small muted" style={{ margin: '6px 4px 0' }}>Se for no cartão de crédito, a previsão não conta de novo: já está na fatura.</p>
      </div>
      {!item?.merchantKey && (
        <p className="small muted">O app marca como pago quando aparecer um lançamento neste mês com o mesmo nome.</p>
      )}
      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 20 }} onClick={save}>
        Salvar
      </button>
      {item && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={remove}>
          Não é gasto fixo
        </button>
      )}
    </Sheet>
  )
}

// ------------------------------------------------------------------ Metas

interface GoalWithSaved extends Goal {
  saved: number
}

interface Reserve {
  id: string
  name: string
  amount: number
  updated_at: string
}

const LONG_MY = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

/** Em que mês chega na meta guardando um valor por mês. */
function reachMonth(left: number, perMonth: number, today: Date): string | null {
  if (left <= 0 || perMonth <= 0) return null
  const months = Math.ceil(left / perMonth)
  return LONG_MY.format(new Date(today.getFullYear(), today.getMonth() + months, 1))
}

function Metas() {
  const { version, bump } = useData()
  const toast = useToast()
  const [goals, setGoals] = useState<GoalWithSaved[] | null>(null)
  const [reserves, setReserves] = useState<Reserve[]>([])
  const [edit, setEdit] = useState<{ goal: GoalWithSaved | null; preset?: { name: string; reserveId: string } } | null>(null)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    Promise.all([
      supabase.from('goals').select('*').eq('archived', false).order('created_at'),
      supabase.from('goal_entries').select('goal_id, amount'),
      supabase.from('reserves').select('id, name, amount, updated_at').order('amount', { ascending: false }),
    ]).then(([g, e, r]) => {
      const res = ((r.data ?? []) as Reserve[]).map((x) => ({ ...x, amount: Number(x.amount) }))
      const byId = new Map(res.map((x) => [x.id, x]))
      const sums = new Map<string, number>()
      for (const x of e.data ?? []) sums.set(x.goal_id, (sums.get(x.goal_id) ?? 0) + Number(x.amount))
      setReserves(res)
      setGoals(
        ((g.data ?? []) as Goal[]).map((x) => ({
          ...x,
          target: Number(x.target),
          // Meta ligada a cofrinho: o guardado é o saldo do cofrinho, direto do banco
          saved: x.reserve_id && byId.has(x.reserve_id) ? byId.get(x.reserve_id)!.amount : (sums.get(x.id) ?? 0),
        })),
      )
    })
  }, [version])

  async function deposit(g: GoalWithSaved, sign: 1 | -1) {
    const v = window.prompt(sign === 1 ? `Quanto você guardou para "${g.name}"?` : `Quanto você tirou de "${g.name}"?`, '')
    const amount = v ? parseAmount(v) : null
    if (!amount || amount <= 0) return
    const { error } = await supabase.from('goal_entries').insert({ goal_id: g.id, amount: sign * amount })
    if (error) return toast(error.message)
    const after = g.saved + sign * amount
    toast(after >= g.target ? '🎉 Meta alcançada!' : `${money(after)} de ${money(g.target)}`)
    bump()
  }

  if (!goals) return <Spinner />
  const today = new Date()
  const linked = new Map(goals.filter((g) => g.reserve_id).map((g) => [g.reserve_id!, g]))
  const others = goals.filter((g) => !g.reserve_id || !reserves.some((r) => r.id === g.reserve_id))

  return (
    <>
      <button type="button" className="hero" style={{ width: '100%', textAlign: 'left', display: 'block', marginBottom: 16 }} onClick={() => setAsking(true)}>
        <div className="row" style={{ fontSize: 20, fontWeight: 800, gap: 8 }}>
          <Icon name="sparkles" size={22} /> Posso comprar?
        </div>
        <div className="small muted" style={{ marginTop: 4 }}>
          Diga o que quer e o preço. A IA calcula quanto pagar à vista e em quantas parcelas sem você ficar sem dinheiro.
        </div>
      </button>
      {asking && <PossoComprar onClose={() => setAsking(false)} />}

      <FuturosSection reserves={reserves} />

      {reserves.length > 0 && (
        <div className="section" style={{ marginTop: 8 }}>
          <div className="section-head">
            <h2>Seus cofrinhos</h2>
            <span className="aside">atualizam sozinhos</span>
          </div>
          <div className="list">
            {reserves.map((r) => {
              const g = linked.get(r.id)
              const pct = g ? (r.amount / g.target) * 100 : 0
              const need = g ? monthlyNeeded(g.target, r.amount, g.deadline, today) : null
              const left = g ? g.target - r.amount : 0
              return (
                <button
                  type="button"
                  key={r.id}
                  className="goal-row"
                  onClick={() => setEdit(g ? { goal: g } : { goal: null, preset: { name: r.name, reserveId: r.id } })}
                >
                  <ProgressRing pct={pct} color={pct >= 100 ? 'var(--income-fill)' : 'var(--accent)'} />
                  <span style={{ minWidth: 0 }}>
                    <b>{g ? `${g.icon} ${g.name}` : r.name}</b>
                    <span className="line num">
                      {money(r.amount)}
                      {g && <span className="muted"> de {money(g.target)}</span>}
                    </span>
                    <span className="small muted">
                      {!g
                        ? 'Toque para definir uma meta'
                        : left <= 0
                          ? '🎉 Meta alcançada'
                          : need !== null
                            ? `Guarde ${money(need)} por mês para chegar até ${LONG_MY.format(new Date(`${g.deadline}T12:00`))}`
                            : `Faltam ${money(left)}. Guardando ${money(Math.max(100, Math.round(left / 6 / 50) * 50))} por mês, chega em ${reachMonth(left, Math.max(100, Math.round(left / 6 / 50) * 50), today)}`}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {others.length === 0 && reserves.length === 0 && (
        <div className="card">
          <b>Crie uma meta para juntar dinheiro.</b>
          <p className="muted small" style={{ marginBottom: 0 }}>
            Ex.: “Viagem — R$ 5.000 até junho”. O app mostra quanto guardar por mês e você registra cada vez que guardar.
          </p>
        </div>
      )}

      {others.length > 0 && (
        <div className="section-head" style={{ marginTop: reserves.length ? 24 : 0 }}>
          <h2>{reserves.length ? 'Outras metas' : 'Metas'}</h2>
        </div>
      )}
      {others.map((g) => {
        const pct = Math.min(100, (g.saved / g.target) * 100)
        const need = monthlyNeeded(g.target, g.saved, g.deadline, today)
        const done = g.saved >= g.target
        return (
          <div className="card" key={g.id} style={{ marginBottom: 12 }}>
            <button type="button" className="row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setEdit({ goal: g })}>
              <ProgressRing pct={pct} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 16 }}>
                  {g.icon} {g.name}
                </b>
                <div className="small muted">{g.deadline ? `até ${LONG_MY.format(new Date(`${g.deadline}T12:00`))}` : 'sem prazo'}</div>
              </span>
            </button>
            <div className="row small" style={{ justifyContent: 'space-between', marginTop: 10 }}>
              <span className="num">
                <b>{money(g.saved)}</b> <span className="muted">de {money(g.target)}</span>
              </span>
              {done ? <span className="badge ok">alcançada</span> : need !== null && <span className="muted num">guardar {money(need)}/mês</span>}
            </div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn small primary" onClick={() => deposit(g, 1)}>
                Guardei
              </button>
              <button type="button" className="btn small" onClick={() => deposit(g, -1)}>
                Tirei
              </button>
            </div>
          </div>
        )
      })}
      <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => setEdit({ goal: null })}>
        <Icon name="plus" size={18} /> Nova meta
      </button>
      {edit && <GoalEditor goal={edit.goal} preset={edit.preset} reserves={reserves} onClose={() => setEdit(null)} />}
    </>
  )
}

function GoalEditor({
  goal,
  preset,
  reserves,
  onClose,
}: {
  goal: GoalWithSaved | null
  preset?: { name: string; reserveId: string }
  reserves: Reserve[]
  onClose: () => void
}) {
  const { bump } = useData()
  const [name, setName] = useState(goal?.name ?? preset?.name ?? '')
  const [icon, setIcon] = useState(goal?.icon ?? '🎯')
  const [target, setTarget] = useState(goal ? amountToInput(goal.target) : '')
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [reserveId, setReserveId] = useState<string | null>(goal?.reserve_id ?? preset?.reserveId ?? null)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const t = parseAmount(target)
    if (!name.trim()) return setError('Dê um nome.')
    if (!t || t <= 0) return setError('Informe quanto quer juntar.')
    const row = { name: name.trim(), icon: icon.trim() || '🎯', target: t, deadline: deadline || null, reserve_id: reserveId }
    const { error: e } = goal ? await supabase.from('goals').update(row).eq('id', goal.id) : await supabase.from('goals').insert(row)
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  async function remove() {
    if (!goal || !window.confirm(`Apagar a meta "${goal.name}"?`)) return
    await supabase.from('goals').delete().eq('id', goal.id)
    bump()
    onClose()
  }

  return (
    <Sheet title={goal ? 'Meta' : 'Nova meta'} onClose={onClose} action={{ label: 'Salvar', onClick: save }}>
      <div className="row" style={{ gap: 10 }}>
        <label className="field" style={{ marginTop: 0, width: 76 }}>
          <span className="label">Emoji</span>
          <input className="input" style={{ textAlign: 'center' }} value={icon} onChange={(e) => setIcon([...e.target.value].slice(-2).join(''))} />
        </label>
        <label className="field" style={{ marginTop: 0, flex: 1 }}>
          <span className="label">Nome</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Viagem" />
        </label>
      </div>
      <label className="field">
        <span className="label">Quanto quer juntar</span>
        <input className="input num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="5.000,00" autoFocus={Boolean(preset)} />
      </label>
      <label className="field">
        <span className="label">Até quando (opcional)</span>
        <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </label>
      {reserves.length > 0 && (
        <div className="field">
          <span className="label">Ligar a um cofrinho</span>
          <div className="chips" style={{ marginTop: 0 }}>
            <button type="button" className="chip" aria-pressed={reserveId === null} onClick={() => setReserveId(null)}>
              Nenhum
            </button>
            {reserves.map((r) => (
              <button type="button" key={r.id} className="chip" aria-pressed={reserveId === r.id} onClick={() => setReserveId(r.id)}>
                {r.name}
              </button>
            ))}
          </div>
          <p className="small muted" style={{ margin: '6px 4px 0' }}>
            Ligada a um cofrinho, a meta acompanha o saldo dele sozinha.
          </p>
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 20 }} onClick={save}>
        Salvar
      </button>
      {goal && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={remove}>
          Apagar meta
        </button>
      )}
    </Sheet>
  )
}

// ------------------------------------------------------------------ Evolução

function Evolucao({ txs, openMonth }: { txs: Transaction[]; openMonth: (m: Month) => void }) {
  const { categories, catById } = useData()
  const [range, setRange] = useState<6 | 12>(6)
  const [cat, setCat] = useState<string | null>(null)
  const current = monthKey(new Date())
  const data = useMemo(() => monthlyTotals(txs, current, range, cat), [txs, current, range, cat])
  const past = data.slice(0, -1).filter((d) => d.expense > 0 || d.income > 0)
  const avgExpense = past.length ? past.reduce((s, d) => s + d.expense, 0) / past.length : 0
  const avgIncome = past.length ? past.reduce((s, d) => s + d.income, 0) / past.length : 0
  const worst = [...past].sort((a, b) => b.expense - a.expense)[0]
  const catObj = cat ? catById.get(cat) : null

  const open = (key: string) => {
    const [y, m] = key.split('-').map(Number)
    openMonth({ year: y, month: m - 1 })
  }

  return (
    <>
      <div className="segmented" style={{ marginBottom: 12 }}>
        <button type="button" aria-pressed={range === 6} onClick={() => setRange(6)}>
          6 meses
        </button>
        <button type="button" aria-pressed={range === 12} onClick={() => setRange(12)}>
          12 meses
        </button>
      </div>
      <div className="card">
        <div className="row small muted" style={{ gap: 14, marginBottom: 10 }}>
          <span>
            <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: catObj ? vivid(catObj.color) : 'var(--accent)', marginRight: 5 }} />
            {catObj ? catObj.name : 'Gastos'}
          </span>
          {!cat && (
            <span>
              <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: 'var(--income-fill)', marginRight: 5 }} />
              Ganhos
            </span>
          )}
        </div>
        <BarChart
          data={data.map((d) => (cat ? { key: d.month, a: d.expense } : { key: d.month, a: d.expense, b: d.income }))}
          color={catObj ? vivid(catObj.color) : undefined}
          onSelect={open}
          selected={current}
        />
        <p className="small muted" style={{ margin: '8px 0 0' }}>
          Toque num mês para abrir o resumo dele.
        </p>
      </div>

      <div className="hero-stats" style={{ marginTop: 12 }}>
        <div className="hero-stat" style={{ background: 'var(--surface)' }}>
          <div className="k">Média de {catObj ? catObj.name.toLowerCase() : 'gastos'}</div>
          <div className="v num">{money(avgExpense)}</div>
        </div>
        {!cat ? (
          <div className="hero-stat" style={{ background: 'var(--surface)' }}>
            <div className="k">Média de ganhos</div>
            <div className="v num income">{money(avgIncome)}</div>
          </div>
        ) : (
          <div className="hero-stat" style={{ background: 'var(--surface)' }}>
            <div className="k">Este mês</div>
            <div className="v num">{money(data[data.length - 1].expense)}</div>
          </div>
        )}
      </div>
      {worst && worst.expense > 0 && (
        <p className="small muted" style={{ margin: '10px 4px 0' }}>
          Mês com mais gastos: <b style={{ color: 'var(--text)' }}>{monthShort(worst.month)}</b> ({money(worst.expense)})
        </p>
      )}

      <div className="section">
        <div className="section-head">
          <h2>Por categoria</h2>
        </div>
        <div className="chips" style={{ marginTop: 0 }}>
          <button type="button" className="chip" aria-pressed={cat === null} onClick={() => setCat(null)}>
            Tudo
          </button>
          {categories
            .filter((c) => c.kind === 'expense')
            .map((c) => (
              <button type="button" key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                {c.icon} {c.name}
              </button>
            ))}
        </div>
      </div>
    </>
  )
}
