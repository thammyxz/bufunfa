import { useEffect, useMemo, useState } from 'react'
import { CatIcon, EyeToggle, Icon, MonthSwitch, Sheet, Spinner, useToast } from '../components/ui'
import { SwipeTx } from '../components/TxRow'
import { fetchMonth, learnMerchant, updateTransaction, useData } from '../lib/data'
import { dayKey, dayLabel, money, type Month } from '../lib/format'
import { fold } from '../../supabase/functions/_shared/parser'
import { BANK_COLOR, BANK_LABEL, type Bank, type Transaction } from '../lib/types'

type KindFilter = 'all' | 'expense' | 'income'

export function Lancamentos({
  month,
  setMonth,
  categoryFilter,
  setCategoryFilter,
  onEdit,
}: {
  month: Month
  setMonth: (m: Month) => void
  categoryFilter: string | null
  setCategoryFilter: (id: string | null) => void
  onEdit: (tx: Transaction) => void
}) {
  const { version, bump, catById, accById, categories } = useData()
  const toast = useToast()
  const [txs, setTxs] = useState<Transaction[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [bank, setBank] = useState<Bank | null>(null)
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [pickCat, setPickCat] = useState<Transaction | 'filter' | null>(null)
  const [selectedDay, setSelectedDay] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    fetchMonth(month, true)
      .then((d) => {
        if (alive) {
          setTxs(d)
          setError(null)
        }
      })
      .catch((e) => alive && setError(String(e.message ?? e)))
    return () => {
      alive = false
    }
  }, [month, version])

  // Bancos que aparecem no mês (para os filtros)
  const banks = useMemo(() => {
    const set = new Set<Bank>()
    for (const t of txs ?? []) {
      const a = t.account_id ? accById.get(t.account_id) : null
      if (a) set.add(a.bank)
    }
    return [...set]
  }, [txs, accById])

  // Assinatura cobrada mais de uma vez no mês
  const repeated = useMemo(() => {
    const subIds = new Set(categories.filter((c) => c.kind === 'expense' && /assinatura|streaming/i.test(c.name)).map((c) => c.id))
    const count = new Map<string, number>()
    for (const t of txs ?? []) if (t.kind === 'expense' && !t.ignored && t.amount > 0 && t.category_id && subIds.has(t.category_id) && t.merchant_key) count.set(t.merchant_key, (count.get(t.merchant_key) ?? 0) + 1)
    return count
  }, [txs, categories])

  const filtered = useMemo(() => {
    if (!txs) return []
    const q = fold(query.trim())
    return txs.filter((t) => {
      if (kind !== 'all' && t.kind !== kind) return false
      if (bank && (!t.account_id || accById.get(t.account_id)?.bank !== bank)) return false
      if (categoryFilter === 'none' ? t.category_id !== null : categoryFilter && t.category_id !== categoryFilter) return false
      if (!q) return true
      const cat = t.category_id ? catById.get(t.category_id)?.name : ''
      const acc = t.account_id ? accById.get(t.account_id)?.name : ''
      return fold([t.description, t.merchant_raw, t.notes, cat, acc].filter(Boolean).join(' ')).includes(q)
    })
  }, [txs, query, kind, bank, categoryFilter, catById, accById])

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const t of filtered) {
      const k = dayKey(t.occurred_at)
      const arr = map.get(k)
      if (arr) arr.push(t)
      else map.set(k, [t])
    }
    return [...map.entries()]
  }, [filtered])

  // Gasto por dia do mês (barrinhas do topo)
  const perDay = useMemo(() => {
    const days = new Date(month.year, month.month + 1, 0).getDate()
    const arr = new Array(days).fill(0)
    for (const t of filtered) if (t.kind === 'expense' && !t.ignored && t.amount > 0) arr[new Date(t.occurred_at).getDate() - 1] += t.amount
    return arr as number[]
  }, [filtered, month])
  const maxDay = Math.max(1, ...perDay)

  function goToDay(day: number) {
    setSelectedDay(day)
    const key = dayKey(new Date(month.year, month.month, day, 12).toISOString())
    const el = document.getElementById(`dia-${key}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function toggleIgnored(t: Transaction) {
    setOpenRow(null)
    try {
      await updateTransaction(t.id, { ignored: !t.ignored })
      toast(t.ignored ? 'Voltou a contar nos totais' : 'Não conta mais nos totais')
      bump()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    }
  }

  async function setCategory(t: Transaction, categoryId: string) {
    setPickCat(null)
    setOpenRow(null)
    try {
      await updateTransaction(t.id, { category_id: categoryId })
      if (t.merchant_key) await learnMerchant(t.merchant_key, { categoryId })
      toast(`${catById.get(categoryId)?.name ?? 'Categoria'}${t.merchant_key ? ': lembrado para esta loja' : ''}`)
      bump()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    }
  }

  const sum = filtered.reduce((s, t) => s + (t.ignored ? 0 : t.kind === 'income' ? t.amount : -t.amount), 0)
  const catLabel = categoryFilter === 'none' ? 'A categorizar' : categoryFilter ? catById.get(categoryFilter)?.name : null
  const filtering = Boolean(query || kind !== 'all' || categoryFilter || bank)

  return (
    <>
      <div className="screen-title">
        <div className="row" style={{ gap: 6, minWidth: 0 }}>
          <h1>Lançamentos</h1>
          <EyeToggle />
        </div>
        <MonthSwitch value={month} onChange={setMonth} />
      </div>

      <div className="lanc-cols">
      <aside className="lanc-side">
      <div className="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Limpar busca" className="muted">
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      {txs && txs.length > 0 && (
        <div className="daybars" role="group" aria-label="Gasto por dia">
          <div className="bars">
            {perDay.map((v, i) => (
              <button
                type="button"
                key={i}
                className={selectedDay === i + 1 ? 'on' : ''}
                style={{ ['--h' as string]: `${Math.max(v > 0 ? 6 : 2, (v / maxDay) * 100)}%` }}
                onClick={() => goToDay(i + 1)}
                aria-label={`Dia ${i + 1}: ${money(v)}`}
              />
            ))}
          </div>
          <div className="axis">
            <span>1</span>
            <span>gasto por dia: toque para ir até ele</span>
            <span>{perDay.length}</span>
          </div>
        </div>
      )}

      <div className="chips">
        {catLabel && (
          <button type="button" className="chip" aria-pressed="true" onClick={() => setCategoryFilter(null)}>
            {catLabel} <Icon name="x" size={14} />
          </button>
        )}
        <button type="button" className="chip" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>
          Tudo
        </button>
        <button type="button" className="chip" aria-pressed={kind === 'expense'} onClick={() => setKind('expense')}>
          Gastos
        </button>
        <button type="button" className="chip" aria-pressed={kind === 'income'} onClick={() => setKind('income')}>
          Ganhos
        </button>
        {banks.map((b) => (
          <button type="button" key={b} className="chip" aria-pressed={bank === b} onClick={() => setBank(bank === b ? null : b)}>
            <i className="bank-dot" style={{ background: BANK_COLOR[b] }} />
            {BANK_LABEL[b]}
          </button>
        ))}
        {!catLabel && (
          <button type="button" className="chip" onClick={() => setPickCat('filter')}>
            Categoria <Icon name="down" size={15} />
          </button>
        )}
      </div>

      </aside>
      <div className="lanc-main">
      {error && <div className="error">{error}</div>}
      {!txs ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <div className="empty">
          <span className="big">🧾</span>
          {txs.length === 0 ? 'Nada lançado neste mês.' : 'Nada encontrado com esse filtro.'}
        </div>
      ) : (
        <>
          {filtering && (
            <div className="day-head" style={{ marginTop: 16 }}>
              <span>
                {filtered.length} {filtered.length === 1 ? 'lançamento' : 'lançamentos'}
              </span>
              <span className="num">{money(sum)}</span>
            </div>
          )}
          {groups.map(([day, items]) => {
            const daySum = items.reduce((s, t) => s + (t.kind === 'expense' && !t.ignored ? t.amount : 0), 0)
            return (
              <div key={day} id={`dia-${day}`} className="day-block">
                <div className="day-head">
                  <span>{dayLabel(day)}</span>
                  {daySum > 0 && <span className="num">−{money(daySum)}</span>}
                </div>
                <div className="list">
                  {items.map((t) => (
                    <SwipeTx
                      key={t.id}
                      tx={t}
                      flag={t.merchant_key && (repeated.get(t.merchant_key) ?? 0) > 1 ? `cobrou ${repeated.get(t.merchant_key)}x no mês` : null}
                      open={openRow === t.id}
                      onOpen={(o) => setOpenRow(o ? t.id : null)}
                      onEdit={() => onEdit(t)}
                      onCategory={() => setPickCat(t)}
                      onToggleIgnored={() => toggleIgnored(t)}
                    />
                  ))}
                </div>
              </div>
            )
          })}
          <p className="small muted" style={{ textAlign: 'center', marginTop: 18 }}>
            Dica: deslize um lançamento para a esquerda para trocar a categoria ou tirar dos totais.
          </p>
        </>
      )}
      </div>
      </div>

      {pickCat && (
        <Sheet title={pickCat === 'filter' ? 'Mostrar só a categoria' : `Categoria de ${pickCat.description}`} onClose={() => setPickCat(null)}>
          <div className="cat-grid">
            {pickCat === 'filter' && (
              <button
                type="button"
                className="cat-pick"
                onClick={() => {
                  setCategoryFilter('none')
                  setPickCat(null)
                }}
              >
                <CatIcon cat={null} />
                <span>A categorizar</span>
              </button>
            )}
            {categories
              .filter((c) => pickCat === 'filter' || c.kind === pickCat.kind)
              .map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className="cat-pick"
                  aria-pressed={pickCat !== 'filter' && pickCat.category_id === c.id}
                  onClick={() => {
                    if (pickCat === 'filter') {
                      setCategoryFilter(c.id)
                      setPickCat(null)
                    } else void setCategory(pickCat, c.id)
                  }}
                >
                  <CatIcon cat={c} />
                  <span>{c.name}</span>
                </button>
              ))}
          </div>
          {pickCat !== 'filter' && pickCat.merchant_key && <p className="small muted">As próximas compras desta loja já entram com a categoria escolhida.</p>}
        </Sheet>
      )}
    </>
  )
}
