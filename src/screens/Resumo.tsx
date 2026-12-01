import { useEffect, useMemo, useState } from 'react'
import { BigMoney, CatIcon, EyeToggle, Icon, MonthSwitch, Spinner } from '../components/ui'
import { fetchMonth, fetchRange, useData } from '../lib/data'
import { buildInvoices, buildRecurringList, type RecurringRow } from '../lib/plan'
import { buildForecast } from '../lib/forecast'
import { CartoesTiles, SaldoContas } from '../components/Contas'
import { CategoryRing, PaceChart } from '../components/Charts'
import { Previsao } from '../components/Previsao'
import { AskSheet, RetroViewer } from '../components/IA'
import { PossoComprar } from '../components/PossoComprar'
import { AReceber } from '../components/Dividir'
import { pendingSplits } from '../lib/dividir'
import { vivid } from '../lib/colors'
import { currentMonth, money, monthLabel, sameMonth, shiftMonth, type Month } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { Transaction } from '../lib/types'
import { merchantKey } from '../../supabase/functions/_shared/categorize'
import { futurosLine, normalizeItems, type FuturosLine, type Planned } from '../../supabase/functions/_shared/futuros'

export interface ReviewCounts {
  uncategorized: number
  unrecognized: number
  toConfirm: number
}

function totals(txs: Transaction[]) {
  let income = 0
  let expense = 0
  for (const t of txs) {
    if (t.kind === 'income') income += t.amount
    else expense += t.amount // estorno já vem negativo
  }
  return { income, expense, balance: income - expense }
}

/** Seu nome na saudação: VITE_NOME no .env.local (ou APP_NOME na publicação). */
const NOME = ((import.meta.env.VITE_NOME as string | undefined) ?? '').trim()

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

/** Gasto acumulado dia a dia no mês. */
function cumulative(txs: Transaction[], month: Month): number[] {
  const days = new Date(month.year, month.month + 1, 0).getDate()
  const perDay = new Array(days).fill(0)
  for (const t of txs) if (t.kind === 'expense') perDay[new Date(t.occurred_at).getDate() - 1] += t.amount
  let acc = 0
  return perDay.map((v) => (acc += v))
}

const MONTH_LONG = new Intl.DateTimeFormat('pt-BR', { month: 'long' })
/** "março", ou "março de 2028" quando não é este ano nem o próximo começo de ano */
function futMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const name = MONTH_LONG.format(new Date(y, m - 1, 15))
  const now = new Date()
  const monthsAway = (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth())
  return monthsAway < 12 ? name : `${name} de ${y}`
}

export function Resumo({
  month,
  setMonth,
  counts,
  openCategory,
  openReview,
  openBudget,
  openInvoices,
  openFixos,
  openMetas,
  openNew,
}: {
  month: Month
  setMonth: (m: Month) => void
  counts: ReviewCounts
  openCategory: (id: string | null) => void
  openReview: () => void
  openBudget: () => void
  openInvoices: () => void
  openFixos: () => void
  openMetas: () => void
  openNew: () => void
}) {
  const { version, categories, catById, settings, accounts } = useData()
  const [rangeTxs, setRangeTxs] = useState<Transaction[] | null>(null)
  const [recRows, setRecRows] = useState<RecurringRow[] | null>(null)
  const [txs, setTxs] = useState<Transaction[] | null>(null)
  const [prev, setPrev] = useState<Transaction[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [allCats, setAllCats] = useState(false)
  const [asking, setAsking] = useState(false)
  const [buying, setBuying] = useState(false)
  const [owed, setOwed] = useState(0)
  const [owedOpen, setOwedOpen] = useState(false)
  // Só no modo de demonstração: #resumo/mais abre "Mais do mês" (para conferir a tela)
  const [demoOpen] = useState(() => import.meta.env.VITE_DEMO === '1' && location.hash.endsWith('/mais'))
  // #retro (vindo do aviso do dia 1) abre a retrospectiva do mês que acabou
  const [retro, setRetro] = useState<string | null>(() => {
    if (location.hash !== '#retro') return null
    const p = shiftMonth(currentMonth(), -1)
    return `${p.year}-${String(p.month + 1).padStart(2, '0')}`
  })

  // Faturas, fixos e previsão: 3 meses para trás e parcelas à frente
  useEffect(() => {
    const now = new Date()
    fetchRange(new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString(), new Date(now.getFullYear(), now.getMonth() + 3, 1).toISOString())
      .then(setRangeTxs)
      .catch(() => {})
    supabase
      .from('recurring')
      .select('*')
      .then(({ data }) => setRecRows(((data ?? []) as RecurringRow[]).map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) }))))
  }, [version])

  // Gastos futuros: o próximo plano e quanto guardar este mês
  const [fut, setFut] = useState<FuturosLine | null>(null)
  useEffect(() => {
    Promise.all([supabase.from('planned_expenses').select('name, month, items, done, reserve_id').eq('done', false), supabase.from('reserves').select('id, amount')])
      .then(([p, r]) => {
        const res = new Map(((r.data ?? []) as Array<{ id: string; amount: number }>).map((x) => [x.id, Number(x.amount)]))
        const plans = ((p.data ?? []) as Planned[]).map((x) => ({ ...x, items: normalizeItems(x.items) }))
        setFut(futurosLine(plans, (id) => (id ? (res.get(id) ?? null) : null), new Date()))
      })
      .catch(() => setFut(null))
  }, [version])

  // Quanto os outros te devem (gastos divididos ainda não pagos)
  useEffect(() => {
    pendingSplits()
      .then((l) => setOwed(l.reduce((s, t) => s + Math.abs(t.amount), 0)))
      .catch(() => {})
  }, [version])

  useEffect(() => {
    let alive = true
    Promise.all([fetchMonth(month), fetchMonth(shiftMonth(month, -1))])
      .then(([a, b]) => {
        if (!alive) return
        setTxs(a)
        setPrev(b)
        setError(null)
      })
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [month, version])

  const active = useMemo(() => accounts.filter((a) => !a.archived), [accounts])
  const invoices = useMemo(() => (rangeTxs ? buildInvoices(active, rangeTxs, new Date(), 2) : []), [active, rangeTxs])
  const recurring = useMemo(() => (rangeTxs && recRows ? buildRecurringList(rangeTxs, recRows, new Date(), merchantKey) : []), [rangeTxs, recRows])

  // Saldo real dos bancos (Open Finance): livre nas contas + guardado em cofrinhos
  const bank = useMemo(() => {
    const contas = active.filter((a) => a.type === 'conta' && a.balance_updated_at)
    if (!contas.length) return null
    const free = contas.reduce((s, a) => s + (a.balance ?? 0), 0)
    const saved = contas.reduce((s, a) => s + (a.reserved ?? 0), 0)
    return { free, saved, total: free + saved }
  }, [active])

  const forecast = useMemo(
    () => (bank && rangeTxs && recRows ? buildForecast({ today: new Date(), free: bank.free, invoices, recurring, accounts: active, txs: rangeTxs }) : null),
    [bank, rangeTxs, recRows, invoices, recurring, active],
  )

  const t = useMemo(() => (txs ? totals(txs) : null), [txs])
  const p = useMemo(() => (prev ? totals(prev) : null), [prev])

  const byCategory = useMemo(() => {
    if (!txs) return []
    const map = new Map<string | null, number>()
    for (const tx of txs) if (tx.kind === 'expense') map.set(tx.category_id, (map.get(tx.category_id) ?? 0) + tx.amount)
    return [...map.entries()].filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1])
  }, [txs])

  const incomeByCategory = useMemo(() => {
    if (!txs) return []
    const map = new Map<string | null, number>()
    for (const tx of txs) if (tx.kind === 'income') map.set(tx.category_id, (map.get(tx.category_id) ?? 0) + tx.amount)
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [txs])

  const isCurrent = sameMonth(month, currentMonth())
  const today = new Date()
  const pace = useMemo(() => {
    if (!txs || !prev) return null
    const cur = cumulative(txs, month)
    const before = cumulative(prev, shiftMonth(month, -1))
    const upTo = isCurrent ? today.getDate() : cur.length
    const day = Math.min(upTo, before.length) - 1
    const diff = (cur[upTo - 1] ?? 0) - (before[day] ?? 0)
    return { cur, before, upTo, diff }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs, prev, month, isCurrent])

  const limit = settings.monthly_limit
  const overLimit = isCurrent && limit && t && t.expense >= limit * 0.8 ? { spent: t.expense, limit } : null
  const toConfirmFixos = recurring.filter((r) => r.source === 'detectado').length
  const prevName = monthLabel(shiftMonth(month, -1)).toLowerCase()

  const ringItems = byCategory.map(([id, value]) => {
    const c = id ? catById.get(id) : null
    return { id: id ?? 'none', name: c?.name ?? 'A categorizar', color: c ? vivid(c.color) : 'var(--faint)', value }
  })

  return (
    <>
      <header className="greet">
        <span className="avatar" aria-hidden="true">
          {NOME ? NOME.slice(0, 1).toUpperCase() : <Icon name="wallet" size={20} />}
        </span>
        <span className="who">
          {NOME ? (
            <>
              <small>{greeting()}</small>
              <b>{NOME}</b>
            </>
          ) : (
            <b>{greeting()}</b>
          )}
        </span>
        <EyeToggle />
        <button type="button" className="round-btn" aria-label="Pergunte à IA" onClick={() => setAsking(true)}>
          <Icon name="sparkles" size={20} />
        </button>
      </header>

      {error && <div className="error">{error}</div>}
      {!t ? (
        <Spinner />
      ) : (
        <>
          <div className="resumo-cols">
          <div className="col-main">
          {bank && isCurrent ? (
            <div className="hero">
              <div className="label">Seu saldo agora</div>
              <div className={`balance num ${bank.total < 0 ? 'neg' : ''}`}>
                <BigMoney value={bank.total} />
              </div>
              {bank.total > 0 && (
                <div className="split" aria-hidden="true">
                  <i style={{ width: `${Math.max(1, (Math.max(0, bank.free) / bank.total) * 100)}%`, background: '#fff' }} />
                  <i style={{ width: `${(bank.saved / bank.total) * 100}%`, background: '#9ff3d2' }} />
                </div>
              )}
              <div className="free-row">
                <div className="free">
                  <span>
                    <i style={{ background: '#fff' }} />
                    Livre para gastar
                  </span>
                  <b className={`num ${bank.free < 0 ? 'neg' : ''}`}>{money(bank.free)}</b>
                </div>
                <div className="saved">
                  <span>
                    <i style={{ background: '#9ff3d2' }} />
                    Cofrinhos
                  </span>
                  <b className="num">{money(bank.saved)}</b>
                </div>
              </div>
            </div>
          ) : (
            <div className="hero">
              <div className="label">
                {t.balance < 0 ? 'Faltou' : 'Sobrou'} em {monthLabel(month).toLowerCase()}: o que entrou menos o que saiu
              </div>
              <div className={`balance num ${t.balance < 0 ? 'neg' : ''}`}>
                <BigMoney value={t.balance} />
              </div>
              <div className="hero-stats">
                <div className="hero-stat">
                  <div className="k">Entrou</div>
                  <div className="v income num">{money(t.income)}</div>
                </div>
                <div className="hero-stat">
                  <div className="k">Saiu</div>
                  <div className="v out num">{money(t.expense)}</div>
                </div>
              </div>
            </div>
          )}

          <nav className="tools" aria-label="Atalhos">
            <button type="button" className="tool violet" onClick={openNew}>
              <i>
                <Icon name="plus" size={24} stroke={2.4} />
              </i>
              Lançar
            </button>
            <button type="button" className="tool" onClick={() => setAsking(true)}>
              <i>
                <Icon name="sparkles" size={22} />
              </i>
              Perguntar
            </button>
            <button type="button" className="tool teal" onClick={() => setBuying(true)}>
              <i>
                <Icon name="bag" size={22} />
              </i>
              Posso comprar?
            </button>
            <button type="button" className="tool coral" onClick={openInvoices}>
              <i>
                <Icon name="card" size={22} />
              </i>
              Faturas
            </button>
          </nav>

          <div className="month-row">
            <h2>{isCurrent ? 'Este mês' : 'Mês'}</h2>
            <MonthSwitch value={month} onChange={setMonth} />
          </div>
          {bank && isCurrent && (
            <div className="month-line">
              <span>
                Entrou <b className="num in">{money(t.income)}</b>
              </span>
              <span>
                Saiu <b className="num outv">{money(t.expense)}</b>
              </span>
              <span>
                {t.balance < 0 ? 'Faltou' : 'Sobrou'} <b className={`num ${t.balance < 0 ? 'outv' : ''}`}>{money(Math.abs(t.balance))}</b>
              </span>
            </div>
          )}
          {fut && isCurrent && (
            <button type="button" className="fut-line" onClick={openMetas}>
              <Icon name="piggy" size={16} />
              <span>
                {fut.chegou ? (
                  <>
                    {fut.name} é este mês: faltam <b className="num">{money(fut.falta)}</b>
                  </>
                ) : (
                  <>
                    {fut.name} em {futMonth(fut.month)}: guarde <b className="num">{money(fut.porMes)}</b> este mês
                    {fut.outros > 0 ? ` (somando ${fut.outros + 1} planos)` : ''}
                  </>
                )}
              </span>
              <Icon name="chev" size={16} />
            </button>
          )}

          {(overLimit || owed > 0 || counts.uncategorized > 0 || counts.unrecognized > 0 || counts.toConfirm > 0) && (
            <div className="pills">
              {owed > 0 && (
                <button type="button" className="pill ok" onClick={() => setOwedOpen(true)}>
                  A receber <b className="num">{money(owed)}</b>
                </button>
              )}
              {overLimit && (
                <button type="button" className={`pill ${overLimit.spent > overLimit.limit ? 'bad' : ''}`} onClick={openBudget}>
                  {overLimit.spent > overLimit.limit ? `Passou ${money(overLimit.spent - overLimit.limit)} do limite` : `${Math.round((overLimit.spent / overLimit.limit) * 100)}% do limite do mês`}
                </button>
              )}
              {counts.uncategorized > 0 && (
                <button type="button" className="pill" onClick={openReview}>
                  {counts.uncategorized} para categorizar
                </button>
              )}
              {counts.unrecognized > 0 && (
                <button type="button" className="pill info" onClick={openReview}>
                  {counts.unrecognized} {counts.unrecognized === 1 ? 'notificação nova' : 'notificações novas'}
                </button>
              )}
              {counts.toConfirm > 0 && (
                <button type="button" className="pill" onClick={openReview}>
                  Parcelas a confirmar
                </button>
              )}
            </div>
          )}

          {(isCurrent ? today.getDate() <= 10 : true) && (
            <button
              type="button"
              className="retro-card"
              onClick={() => {
                const m = isCurrent ? shiftMonth(month, -1) : month
                setRetro(`${m.year}-${String(m.month + 1).padStart(2, '0')}`)
              }}
            >
              <i className="ico">
                <Icon name="sparkles" size={20} />
              </i>
              <b>Retrospectiva de {monthLabel(isCurrent ? shiftMonth(month, -1) : month).toLowerCase()}</b>
              <Icon name="chev" size={18} />
            </button>
          )}

          </div>
          <div className="col-side">
          {isCurrent && forecast && <Previsao forecast={forecast} toConfirm={toConfirmFixos} onOpenFixos={openFixos} />}

          {isCurrent && invoices.length > 0 && (
            <div className="section cards-sec">
              <div className="section-head">
                <h2>Cartões</h2>
                <span className="aside">
                  abertas: <span className="num">{money(invoices.reduce((s, g) => s + g.invoices[0].total, 0))}</span>
                  {invoices.some((g) => g.availableLimit !== null) && (
                    <>
                      {' · '}livre: <span className="num">{money(invoices.reduce((s, g) => s + (g.availableLimit ?? 0), 0))}</span>
                    </>
                  )}
                </span>
              </div>
              <CartoesTiles groups={invoices} onOpen={openInvoices} />
            </div>
          )}

          <div className="section panel where-sec">
            <div className="section-head">
              <h2>Para onde foi</h2>
              <span className="aside">{monthLabel(month).toLowerCase()}</span>
            </div>
            {byCategory.length === 0 ? (
              <div className="empty">
                <span className="big">🌱</span>
                Nenhum gasto neste mês ainda.
              </div>
            ) : (
              <>
                <div className="ring-row">
                  <CategoryRing items={ringItems} total={t.expense} />
                  <div className="ring-legend">
                    {ringItems.slice(0, 5).map((it) => (
                      <button type="button" key={it.id} onClick={() => openCategory(it.id)}>
                        <CatIcon cat={it.id === 'none' ? null : catById.get(it.id)} size={26} />
                        <span>{it.name}</span>
                        <b className="num">{t.expense > 0 ? Math.round((it.value / t.expense) * 100) : 0}%</b>
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" className="btn small" style={{ marginTop: 10 }} onClick={() => setAllCats(!allCats)}>
                  {allCats ? 'Esconder a lista' : `Ver as ${byCategory.length} categorias`}
                </button>
                {allCats && (
                  <div className="list" style={{ marginTop: 10 }}>
                    {byCategory.map(([id, value]) => {
                      const cat = id ? catById.get(id) : null
                      const pct = t.expense > 0 ? (value / t.expense) * 100 : 0
                      return (
                        <button type="button" key={id ?? 'none'} className="cat-row" onClick={() => openCategory(id ?? 'none')}>
                          <CatIcon cat={cat} />
                          <div>
                            <div className="name">{cat?.name ?? 'A categorizar'}</div>
                            <div className="bar">
                              <span style={{ width: `${Math.max(2, pct)}%`, background: cat ? vivid(cat.color) : 'var(--faint)' }} />
                            </div>
                          </div>
                          <div className="right">
                            <div className="num" style={{ fontWeight: 600 }}>
                              {money(value)}
                            </div>
                            <div className="pct num">{pct.toFixed(0)}%</div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <details className="more-month" open={demoOpen || undefined}>
            <summary>
              Mais do mês
              <Icon name="down" size={18} />
            </summary>
          {pace && p && p.expense > 0 && pace.upTo >= 3 && (
            <div className="section panel">
              <div className="section-head">
                <h2>Ritmo do mês</h2>
                <span className="aside">
                  <span className="num">{money(Math.abs(pace.diff))}</span> {pace.diff <= 0 ? 'a menos' : 'a mais'} que {prevName}
                  {isCurrent ? ' até hoje' : ''}
                </span>
              </div>
              <PaceChart current={pace.cur} previous={pace.before} upToDay={pace.upTo} prevLabel={prevName} />
            </div>
          )}

          {incomeByCategory.length > 0 && (
            <div className="section">
              <div className="section-head">
                <h2>Ganhos</h2>
              </div>
              <div className="list">
                {incomeByCategory.map(([id, value]) => {
                  const cat = id ? catById.get(id) : null
                  return (
                    <button type="button" key={id ?? 'none'} className="cat-row" onClick={() => openCategory(id ?? 'none')}>
                      <CatIcon cat={cat} />
                      <div className="name">{cat?.name ?? 'A categorizar'}</div>
                      <div className="right num" style={{ fontWeight: 600, color: 'var(--income)' }}>
                        {money(value)}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {isCurrent && <SaldoContas />}
          </details>
          </div>
          </div>

          {asking && <AskSheet onClose={() => setAsking(false)} />}
          {buying && <PossoComprar onClose={() => setBuying(false)} />}
          {owedOpen && <AReceber onClose={() => setOwedOpen(false)} />}
          {retro && <RetroViewer month={retro} onClose={() => setRetro(null)} />}

          {categories.length === 0 && (
            <div className="note">Carregando suas categorias… Se esta mensagem não sumir, confira se o banco de dados foi configurado.</div>
          )}
        </>
      )}
    </>
  )
}
