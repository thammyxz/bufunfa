import { useEffect, useMemo, useState } from 'react'
import { CatIcon, Icon, Sheet, useToast } from './ui'
import { DividirBox } from './Dividir'
import { createTransactions, deleteTransaction, learnMerchant, updateTransaction, useData } from '../lib/data'
import { amountToInput, fromDateInput, money, parseAmount, toDateInput } from '../lib/format'
import { METHOD_LABEL, type Kind, type Method, type Transaction } from '../lib/types'
import { buildInstallments } from '../../supabase/functions/_shared/installments'
import { supabase } from '../lib/supabase'

export type EditorTarget =
  | { mode: 'new'; prefill?: { kind?: Kind; amount?: number; description?: string; onSaved?: () => void } }
  | { mode: 'edit'; tx: Transaction }

const EXPENSE_METHODS: Method[] = ['credito', 'debito', 'pix', 'dinheiro', 'boleto', 'transferencia']
const INCOME_METHODS: Method[] = ['pix', 'transferencia', 'dinheiro', 'outro']
const MONTH_SHORT = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' })

export function TxEditor({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const { categories, accounts, bump } = useData()
  const toast = useToast()
  const editing = target.mode === 'edit' ? target.tx : null
  const prefill = target.mode === 'new' ? target.prefill : undefined

  const [kind, setKind] = useState<Kind>(editing?.kind ?? prefill?.kind ?? 'expense')
  const [amountStr, setAmountStr] = useState(
    editing ? amountToInput(Math.abs(editing.amount)) : prefill?.amount ? amountToInput(prefill.amount) : '',
  )
  const [description, setDescription] = useState(editing?.description ?? prefill?.description ?? '')
  const [categoryId, setCategoryId] = useState<string | null>(editing?.category_id ?? null)
  const [accountId, setAccountId] = useState<string | null>(editing?.account_id ?? null)
  const [method, setMethod] = useState<Method | null>(editing?.method ?? null)
  const [date, setDate] = useState(toDateInput(editing?.occurred_at ?? new Date().toISOString()))
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [ignored, setIgnored] = useState(Boolean(editing?.ignored))
  const [isRefund, setIsRefund] = useState(Boolean(editing && editing.kind === 'expense' && editing.amount < 0))
  const [parcelado, setParcelado] = useState(false)
  const [count, setCount] = useState(2)
  const [amountIs, setAmountIs] = useState<'total' | 'parcela'>('total')
  const [learn, setLearn] = useState(true)
  const [allParts, setAllParts] = useState(true)
  const [busy, setBusy] = useState(false)
  const [recents, setRecents] = useState<Array<{ description: string; category_id: string | null; account_id: string | null; method: Method | null }>>([])
  const [usage, setUsage] = useState<Map<string, number>>(new Map())
  const [allCats, setAllCats] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const amount = parseAmount(amountStr)

  // Lançar rápido: lojas recentes e categorias mais usadas
  useEffect(() => {
    if (editing) return
    supabase
      .from('transactions')
      .select('description, category_id, account_id, method, kind')
      .eq('kind', kind)
      .eq('ignored', false)
      .order('occurred_at', { ascending: false })
      .limit(150)
      .then(({ data }) => {
        const seen = new Set<string>()
        const list: typeof recents = []
        const count = new Map<string, number>()
        for (const t of (data ?? []) as Array<{ description: string; category_id: string | null; account_id: string | null; method: Method | null }>) {
          if (t.category_id) count.set(t.category_id, (count.get(t.category_id) ?? 0) + 1)
          const k = t.description.trim().toLowerCase()
          if (!k || seen.has(k) || list.length >= 8) continue
          seen.add(k)
          list.push(t)
        }
        setRecents(list)
        setUsage(count)
      })
  }, [editing, kind])

  function press(key: string) {
    setAmountStr((s) => {
      if (key === '⌫') return s.slice(0, -1)
      if (key === ',') return s.includes(',') ? s : (s || '0') + ','
      const [, dec] = s.split(',')
      if (dec !== undefined && dec.length >= 2) return s
      if (s === '0') return key
      if (s.replace(',', '').length >= 9) return s
      return s + key
    })
  }

  function pickRecent(r: (typeof recents)[number]) {
    setDescription(r.description)
    setCategoryId(r.category_id)
    if (r.account_id) pickAccount(r.account_id)
    if (r.method) setMethod(r.method)
  }
  const cats = categories.filter((c) => c.kind === kind)
  const activeAccounts = accounts.filter((a) => !a.archived || a.id === accountId)
  const methods = kind === 'expense' ? EXPENSE_METHODS : INCOME_METHODS
  const isInstallmentRow = Boolean(editing?.installment_group)
  const canSplit = !editing && kind === 'expense' && !isRefund

  const preview = useMemo(() => {
    if (!parcelado || !amount || amount <= 0) return null
    const parts = buildInstallments(amount, count, new Date(fromDateInput(date)), amountIs)
    const first = MONTH_SHORT.format(parts[0].date)
    const last = MONTH_SHORT.format(parts[parts.length - 1].date)
    const total = parts.reduce((s, p) => s + p.amount, 0)
    return `${count}x de ${money(parts[parts.length - 1].amount)} · ${first} a ${last} · total ${money(total)}`
  }, [parcelado, amount, count, date, amountIs])

  const merchantKey = editing?.merchant_key ?? null
  const categoryChanged = editing ? editing.category_id !== categoryId : false
  const nameChanged = editing ? editing.description !== description.trim() : false

  function pickAccount(id: string | null) {
    setAccountId(id)
    const acc = accounts.find((a) => a.id === id)
    if (acc && (acc.type === 'credito' || acc.type === 'debito') && kind === 'expense') setMethod(acc.type)
  }

  function switchKind(k: Kind) {
    if (k === kind) return
    setKind(k)
    setCategoryId(null)
    setMethod(null)
    if (k === 'income') {
      setParcelado(false)
      setIsRefund(false)
    }
  }

  async function save() {
    if (!amount || amount <= 0) {
      setError('Informe um valor maior que zero.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const occurredAt = fromDateInput(date, editing?.occurred_at)
      if (!editing) {
        await createTransactions({
          kind,
          amount,
          description,
          categoryId,
          accountId,
          method,
          occurredAt,
          notes,
          isRefund,
          installments: canSplit && parcelado ? { count, amountIs } : null,
        })
        prefill?.onSaved?.()
        toast(parcelado && canSplit ? `${count} parcelas lançadas` : 'Lançado')
      } else {
        const signed = kind === 'expense' && isRefund ? -amount : amount
        const patch: Partial<Transaction> = {
          kind,
          amount: signed,
          description: description.trim() || editing.description,
          category_id: categoryId,
          account_id: accountId,
          method,
          notes: notes.trim() || null,
          ignored,
        }
        if (isInstallmentRow && allParts) {
          const { error: e1 } = await supabase.from('transactions').update(patch).eq('installment_group', editing.installment_group!)
          if (e1) throw e1
          if (toDateInput(editing.occurred_at) !== date) await updateTransaction(editing.id, { occurred_at: occurredAt })
        } else {
          await updateTransaction(editing.id, { ...patch, occurred_at: occurredAt })
        }
        if (learn && merchantKey && (categoryChanged || nameChanged)) {
          await learnMerchant(merchantKey, {
            ...(categoryChanged && categoryId ? { categoryId } : {}),
            ...(nameChanged && description.trim() ? { displayName: description.trim() } : {}),
          })
        }
        toast('Salvo')
      }
      bump()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!editing) return
    let all = false
    if (isInstallmentRow) {
      const ans = window.confirm(`Apagar TODAS as ${editing.installment_total} parcelas?\n\nOK = todas · Cancelar = escolher só esta`)
      if (ans) all = true
      else if (!window.confirm('Apagar só esta parcela?')) return
    } else if (!window.confirm('Apagar este lançamento?')) return
    setBusy(true)
    try {
      await deleteTransaction(editing, all)
      bump()
      toast('Apagado')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  async function confirmGroup() {
    if (!editing) return
    setBusy(true)
    const q = supabase.from('transactions').update({ status: 'confirmado' })
    const { error: e } = editing.installment_group ? await q.eq('installment_group', editing.installment_group) : await q.eq('id', editing.id)
    setBusy(false)
    if (e) return setError(e.message)
    bump()
    toast('Confirmado')
    onClose()
  }

  const extraFields = (
    <>
      <div className="field">
        <span className="label">Forma</span>
        <div className="chips" style={{ marginTop: 0 }}>
          {methods.map((m) => (
            <button type="button" key={m} className="chip" aria-pressed={method === m} onClick={() => setMethod(method === m ? null : m)}>
              {METHOD_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span className="label">{parcelado && canSplit ? 'Data da 1ª parcela' : 'Data'}</span>
        <input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </label>

      {canSplit && (
        <>
          <div className="toggle-row">
            <span>
              Parcelado
              <span className="sub">Cada parcela entra no seu mês</span>
            </span>
            <input type="checkbox" className="switch" checked={parcelado} onChange={(e) => setParcelado(e.target.checked)} />
          </div>
          {parcelado && (
            <>
              <div className="toggle-row">
                <span>Número de parcelas</span>
                <div className="stepper">
                  <button type="button" onClick={() => setCount(Math.max(2, count - 1))} aria-label="Menos">
                    −
                  </button>
                  <span className="v num">{count}x</span>
                  <button type="button" onClick={() => setCount(Math.min(48, count + 1))} aria-label="Mais">
                    +
                  </button>
                </div>
              </div>
              <div className="field">
                <span className="label">O valor que digitei é</span>
                <div className="segmented">
                  <button type="button" aria-pressed={amountIs === 'total'} onClick={() => setAmountIs('total')}>
                    O total da compra
                  </button>
                  <button type="button" aria-pressed={amountIs === 'parcela'} onClick={() => setAmountIs('parcela')}>
                    Cada parcela
                  </button>
                </div>
              </div>
              {preview && <div className="installment-preview num">{preview}</div>}
            </>
          )}
        </>
      )}

      {kind === 'expense' && !parcelado && (
        <div className="toggle-row">
          <span>
            Estorno
            <span className="sub">Dinheiro que voltou de uma compra; abate dos gastos</span>
          </span>
          <input type="checkbox" className="switch" checked={isRefund} onChange={(e) => setIsRefund(e.target.checked)} />
        </div>
      )}

    </>
  )

  if (!editing) {
    const ranked = [...cats].sort((x, y) => (usage.get(y.id) ?? 0) - (usage.get(x.id) ?? 0))
    const shown = allCats ? cats : ranked.slice(0, 7)
    return (
      <Sheet title={kind === 'expense' ? 'Novo gasto' : 'Novo ganho'} onClose={onClose} action={{ label: busy ? '...' : 'Lançar', onClick: save, disabled: busy }}>
        <div className="segmented">
          <button type="button" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>
            Gasto
          </button>
          <button type="button" aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>
            Ganho
          </button>
        </div>

        <div className={`amount-display num ${amountStr ? '' : 'empty'}`} aria-label="Valor">
          <span className="cifra">R$</span>
          {amountStr || '0,00'}
        </div>

        {recents.length > 0 && (
          <div className="chips" style={{ marginTop: 0 }}>
            {recents.map((r) => (
              <button type="button" key={r.description} className="chip" aria-pressed={description === r.description} onClick={() => pickRecent(r)}>
                {r.description}
              </button>
            ))}
          </div>
        )}

        <input
          className="input"
          style={{ marginTop: 10 }}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={kind === 'expense' ? 'Onde foi? (opcional)' : 'De onde veio? (opcional)'}
        />

        <div className="cat-grid" style={{ marginTop: 12 }}>
          {shown.map((c) => (
            <button type="button" key={c.id} className="cat-pick" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
              <CatIcon cat={c} />
              <span>{c.name}</span>
            </button>
          ))}
          {!allCats && cats.length > 7 && (
            <button type="button" className="cat-pick" onClick={() => setAllCats(true)}>
              <span className="cat-icon none">
                <Icon name="more" size={20} />
              </span>
              <span>Mais</span>
            </button>
          )}
        </div>

        {activeAccounts.length > 0 && (
          <div className="chips" style={{ marginTop: 12 }}>
            {activeAccounts.map((a) => (
              <button type="button" key={a.id} className="chip" aria-pressed={accountId === a.id} onClick={() => pickAccount(accountId === a.id ? null : a.id)}>
                {a.name}
              </button>
            ))}
          </div>
        )}

        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'].map((k) => (
            <button type="button" key={k} onClick={() => press(k)} aria-label={k === '⌫' ? 'Apagar' : k}>
              {k === '⌫' ? <Icon name="del" size={22} /> : k}
            </button>
          ))}
        </div>

        {error && <div className="error">{error}</div>}

        <button type="button" className="btn primary" style={{ marginTop: 12 }} onClick={save} disabled={busy}>
          {amount ? `Lançar ${money(amount)}` : 'Lançar'}
        </button>

        <details className="more">
          <summary>
            <Icon name="down" size={16} /> Mais detalhes: forma, data, parcelado, observação
          </summary>
          {extraFields}
          <label className="field">
            <span className="label">Observação</span>
            <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" rows={2} />
          </label>
        </details>
      </Sheet>
    )
  }

  return (
    <Sheet title={editing ? 'Editar' : 'Novo lançamento'} onClose={onClose} action={{ label: busy ? '...' : 'Salvar', onClick: save, disabled: busy }}>
      <div className="segmented">
        <button type="button" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>
          Gasto
        </button>
        <button type="button" aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>
          Ganho
        </button>
      </div>

      <label className="amount-input">
        <span>R$</span>
        <input
          inputMode="decimal"
          placeholder="0,00"
          style={{ width: `${Math.max(4, amountStr.length) * 0.62 + 0.3}em` }}
          value={amountStr}
          onChange={(e) => setAmountStr(e.target.value.replace(/[^\d.,]/g, ''))}
          autoFocus={!editing && !prefill?.amount}
          aria-label="Valor"
        />
      </label>

      {editing?.status === 'a_confirmar' && (
        <div className="note">
          <b style={{ color: 'var(--warn)' }}>A confirmar.</b> A notificação não disse o valor da parcela, então o total foi dividido. Confira com a fatura e corrija se precisar.
          <button type="button" className="btn small" style={{ marginTop: 10 }} onClick={confirmGroup} disabled={busy}>
            Está certo, confirmar
          </button>
        </div>
      )}

      {isInstallmentRow && (
        <div className="toggle-row">
          <span>
            Parcela {editing!.installment_number} de {editing!.installment_total}
            <span className="sub">Aplicar as mudanças a todas as parcelas (menos a data)</span>
          </span>
          <input type="checkbox" className="switch" checked={allParts} onChange={(e) => setAllParts(e.target.checked)} />
        </div>
      )}

      <label className="field">
        <span className="label">{kind === 'expense' ? 'Onde / o quê' : 'De onde veio'}</span>
        <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === 'expense' ? 'Ex.: Padaria' : 'Ex.: Salário'} />
        {editing?.merchant_raw && editing.merchant_raw !== description && <span className="small muted" style={{ display: 'block', margin: '6px 4px 0' }}>No banco: {editing.merchant_raw}</span>}
      </label>

      <div className="field">
        <span className="label">Categoria</span>
        <div className="cat-grid">
          {cats.map((c) => (
            <button type="button" key={c.id} className="cat-pick" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
              <CatIcon cat={c} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      </div>

      {editing && merchantKey && (categoryChanged || nameChanged) && (
        <div className="toggle-row">
          <span>
            Lembrar para esta loja
            <span className="sub">As próximas compras dela já entram com {categoryChanged && nameChanged ? 'esse nome e essa categoria' : categoryChanged ? 'essa categoria' : 'esse nome'}</span>
          </span>
          <input type="checkbox" className="switch" checked={learn} onChange={(e) => setLearn(e.target.checked)} />
        </div>
      )}

      {activeAccounts.length > 0 && (
        <div className="field">
          <span className="label">Conta ou cartão</span>
          <div className="chips" style={{ marginTop: 0 }}>
            <button type="button" className="chip" aria-pressed={accountId === null} onClick={() => pickAccount(null)}>
              Nenhum
            </button>
            {activeAccounts.map((a) => (
              <button type="button" key={a.id} className="chip" aria-pressed={accountId === a.id} onClick={() => pickAccount(a.id)}>
                {a.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {extraFields}

      {editing && <DividirBox tx={editing} />}

      {editing?.split_of && (
        <div className="note">
          Esta é a parte de <b>{editing.split_with}</b> numa compra dividida{editing.notes ? ` (${editing.notes})` : ''}. Ela abate o seu gasto. Para desfazer, apague esta linha.
        </div>
      )}

      {editing && (
        <div className="toggle-row">
          <span>
            Não contar nos totais
            <span className="sub">Para dinheiro que só passou por você, como um repasse. Continua aparecendo aqui.</span>
          </span>
          <input type="checkbox" className="switch" checked={ignored} onChange={(e) => setIgnored(e.target.checked)} />
        </div>
      )}

      <label className="field">
        <span className="label">Observação</span>
        <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" rows={2} />
      </label>

      {error && <div className="error">{error}</div>}

      <button type="button" className="btn primary" style={{ marginTop: 22 }} onClick={save} disabled={busy}>
        {editing ? 'Salvar' : 'Lançar'}
      </button>
      {editing && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={remove} disabled={busy}>
          Apagar
        </button>
      )}
    </Sheet>
  )
}
