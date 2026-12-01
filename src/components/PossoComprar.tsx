import { useState } from 'react'
import { Sheet, useToast } from './ui'
import { useData } from '../lib/data'
import { callFunction } from '../lib/fn'
import { amountToInput, money, parseAmount } from '../lib/format'
import { supabase } from '../lib/supabase'

interface Plan {
  veredito: 'a_vista' | 'parcelado' | 'entrada_e_parcelas' | 'esperar' | 'nao_recomendo'
  titulo: string
  entrada: number
  parcelas: number
  valor_parcela: number
  total_pago: number
  quando: string
  folga_mensal_depois: number
  explicacao: string
  cuidados: string[]
}

const VERDICT: Record<Plan['veredito'], { label: string; tone: string }> = {
  a_vista: { label: 'à vista', tone: 'ok' },
  parcelado: { label: 'parcelado', tone: 'ok' },
  entrada_e_parcelas: { label: 'entrada + parcelas', tone: 'ok' },
  esperar: { label: 'melhor esperar', tone: 'warn' },
  nao_recomendo: { label: 'não recomendo', tone: 'bad' },
}

export function PossoComprar({ onClose }: { onClose: () => void }) {
  const { accounts, settings, bump } = useData()
  const toast = useToast()
  const bankBalance = accounts.filter((a) => a.type === 'conta' && !a.archived && typeof a.balance === 'number')
  const known = bankBalance.length ? bankBalance.reduce((s, a) => s + Number(a.balance), 0) : null

  const [item, setItem] = useState('')
  const [price, setPrice] = useState('')
  const [installmentTotal, setInstallmentTotal] = useState('')
  const [maxInstallments, setMaxInstallments] = useState('')
  const [available, setAvailable] = useState(known !== null ? amountToInput(known) : '')
  const [reserve, setReserve] = useState(settings.reserve_min !== null ? amountToInput(settings.reserve_min) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [meta, setMeta] = useState<{ meses: number } | null>(null)

  async function ask() {
    const p = parseAmount(price)
    if (!item.trim()) return setError('Diga o que você quer comprar.')
    if (!p || p <= 0) return setError('Informe o preço.')
    setBusy(true)
    setError(null)
    try {
      const r = await callFunction<{ plan: Plan; context: { meses: number } }>('ai', {
        action: 'plan-purchase',
        item: item.trim(),
        price: p,
        installmentTotal: parseAmount(installmentTotal),
        maxInstallments: Number(maxInstallments) || null,
        available: available.trim() ? parseAmount(available) : null,
        reserve: reserve.trim() ? parseAmount(reserve) : null,
      })
      setPlan(r.plan)
      setMeta(r.context)
      bump()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function makeGoal() {
    const p = parseAmount(price)
    if (!p) return
    const { error: e } = await supabase.from('goals').insert({ name: item.trim(), icon: '🛍️', target: p })
    if (e) return setError(e.message)
    toast('Meta criada')
    bump()
    onClose()
  }

  return (
    <Sheet title="Posso comprar?" onClose={onClose} action={plan ? undefined : { label: busy ? '…' : 'Perguntar', onClick: ask, disabled: busy }}>
      {!plan ? (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>
            A IA olha o que você tem, quanto ganha e gasta, seus fixos e as parcelas que já estão nas próximas faturas, e diz como pagar sem ficar no aperto.
          </p>
          <label className="field">
            <span className="label">O que é</span>
            <input className="input" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Ex.: iPhone, sofá, viagem" />
          </label>
          <div className="btn-row">
            <label className="field">
              <span className="label">Preço à vista</span>
              <input className="input num" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,00" />
            </label>
            <label className="field">
              <span className="label">Em até quantas vezes</span>
              <input className="input num" inputMode="numeric" maxLength={2} value={maxInstallments} onChange={(e) => setMaxInstallments(e.target.value.replace(/\D/g, ''))} placeholder="Ex.: 10" />
            </label>
          </div>
          <label className="field">
            <span className="label">Total no parcelado (se for diferente)</span>
            <input className="input num" inputMode="decimal" value={installmentTotal} onChange={(e) => setInstallmentTotal(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Deixe vazio se for sem juros" />
          </label>
          <div className="btn-row">
            <label className="field">
              <span className="label">Tenho disponível agora</span>
              <input className="input num" inputMode="decimal" value={available} onChange={(e) => setAvailable(e.target.value.replace(/[^\d.,-]/g, ''))} placeholder={known === null ? 'Seu saldo' : ''} />
            </label>
            <label className="field">
              <span className="label">Reserva que não quero mexer</span>
              <input className="input num" inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Ex.: 2.000,00" />
            </label>
          </div>
          {known !== null && <p className="small muted">O saldo veio das suas contas pelo Open Finance; pode ajustar.</p>}
          {error && <div className="error">{error}</div>}
          <button type="button" className="btn primary" style={{ marginTop: 20 }} onClick={ask} disabled={busy}>
            {busy ? 'Pensando… (uns 20 segundos)' : '✨ Perguntar à IA'}
          </button>
        </>
      ) : (
        <>
          <span className={`badge ${VERDICT[plan.veredito].tone}`}>{VERDICT[plan.veredito].label}</span>
          <h2 style={{ fontSize: 22, lineHeight: 1.25, margin: '10px 0 14px' }}>{plan.titulo}</h2>
          <div className="hero-stats">
            <div className="hero-stat" style={{ background: 'var(--surface-2)' }}>
              <div className="k">À vista agora</div>
              <div className="v num">{money(plan.entrada)}</div>
            </div>
            <div className="hero-stat" style={{ background: 'var(--surface-2)' }}>
              <div className="k">Parcelas</div>
              <div className="v num">{plan.parcelas > 0 ? `${plan.parcelas}x ${money(plan.valor_parcela)}` : '—'}</div>
            </div>
            <div className="hero-stat" style={{ background: 'var(--surface-2)' }}>
              <div className="k">Total pago</div>
              <div className="v num">{money(plan.total_pago)}</div>
            </div>
            <div className="hero-stat" style={{ background: 'var(--surface-2)' }}>
              <div className="k">Sobra por mês depois</div>
              <div className="v num" style={{ color: plan.folga_mensal_depois < 0 ? 'var(--danger)' : 'var(--income)' }}>
                {money(plan.folga_mensal_depois)}
              </div>
            </div>
          </div>
          <div className="note">
            <b style={{ color: 'var(--text)' }}>Quando:</b> {plan.quando}
          </div>
          <p style={{ fontSize: 15, lineHeight: 1.5 }}>{plan.explicacao}</p>
          {plan.cuidados.length > 0 && (
            <ul className="small muted" style={{ paddingLeft: 18 }}>
              {plan.cuidados.map((c, i) => (
                <li key={i} style={{ marginBottom: 6 }}>
                  {c}
                </li>
              ))}
            </ul>
          )}
          {meta && meta.meses < 2 && <p className="small" style={{ color: 'var(--warn)' }}>Ainda há pouco histórico no app; a conta fica mais certeira com uns 2 meses de dados.</p>}
          <p className="small muted">É uma sugestão a partir dos seus dados, não uma garantia. Confira os números antes de decidir.</p>
          {(plan.veredito === 'esperar' || plan.veredito === 'nao_recomendo') && (
            <button type="button" className="btn primary" style={{ marginTop: 8 }} onClick={makeGoal}>
              Criar meta para juntar {money(parseAmount(price) ?? 0)}
            </button>
          )}
          <button type="button" className="btn" style={{ marginTop: 10 }} onClick={() => setPlan(null)}>
            Mudar os valores
          </button>
        </>
      )}
    </Sheet>
  )
}
