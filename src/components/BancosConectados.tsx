import { useEffect, useState } from 'react'
import { Icon, useToast } from './ui'
import { useData } from '../lib/data'
import { shortDateTime } from '../lib/format'
import { supabase } from '../lib/supabase'
import { callFunction } from '../lib/fn'
import { BANK_LABEL, type Bank } from '../lib/types'

interface PluggyItem {
  item_id: string
  bank: Bank | null
  connector_name: string | null
  status: string | null
  last_error: string | null
  consent_expires_at: string | null
  last_sync_at: string | null
  last_sync_count: number | null
}

// deno-lint-ignore no-explicit-any
const call = (body: Record<string, unknown>) => callFunction<any>('pluggy', body)

export function BancosConectados() {
  const { version, bump } = useData()
  const toast = useToast()
  const [items, setItems] = useState<PluggyItem[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [manualId, setManualId] = useState('')

  useEffect(() => {
    supabase
      .from('pluggy_items')
      .select('*')
      .order('created_at')
      .then(({ data }) => setItems((data ?? []) as PluggyItem[]))
  }, [version])

  async function connect() {
    setError(null)
    setBusy('connect')
    try {
      const { connectToken } = await call({ action: 'connect-token' })
      const { PluggyConnect } = await import('pluggy-connect-sdk')
      const widget = new PluggyConnect({
        connectToken,
        includeSandbox: false,
        onSuccess: async ({ item }) => {
          setBusy('sync')
          try {
            const r = await call({ action: 'add-item', itemId: item.id })
            toast(`${BANK_LABEL[(r.bank as Bank) ?? 'outro']}: ${r.created} lançamentos trazidos`)
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
          } finally {
            setBusy(null)
            bump()
          }
        },
        onError: ({ message }) => setError(message),
        onClose: () => setBusy((b) => (b === 'connect' ? null : b)),
      })
      await widget.init()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(null)
    }
  }

  async function sync() {
    setError(null)
    setBusy('sync')
    try {
      const r = await call({ action: 'sync' })
      const results = (r.results ?? []) as Array<{ created?: number; linked?: number; error?: string }>
      const created = results.reduce((s, x) => s + (x.created ?? 0), 0)
      const failed = results.filter((x) => x.error)
      toast(failed.length ? `${failed.length} banco(s) com erro` : created ? `${created} lançamentos novos` : 'Tudo em dia')
      if (failed.length) setError(failed.map((f) => f.error).join('\n'))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      bump()
    }
  }

  async function addManual() {
    if (!manualId.trim()) return
    setError(null)
    setBusy('sync')
    try {
      const r = await call({ action: 'add-item', itemId: manualId.trim() })
      toast(`${BANK_LABEL[(r.bank as Bank) ?? 'outro']}: ${r.created} lançamentos trazidos`)
      setManualId('')
      setManual(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      bump()
    }
  }

  async function remove(it: PluggyItem) {
    if (!window.confirm(`Desligar ${BANK_LABEL[it.bank ?? 'outro']} do app? Os lançamentos que já vieram continuam.`)) return
    await call({ action: 'remove-item', itemId: it.item_id }).catch((e) => setError(String(e.message ?? e)))
    bump()
  }

  const expiring = (items ?? []).find((i) => i.consent_expires_at && Date.parse(i.consent_expires_at) - Date.now() < 30 * 86_400_000)

  return (
    <div className="section">
      <div className="section-head">
        <h2>Bancos conectados</h2>
        {items && items.length > 0 && <span className="badge ok">Open Finance</span>}
      </div>
      <div className="card">
        {items && items.length === 0 && (
          <p style={{ margin: '0 0 12px' }}>
            Conecte Inter, Nubank e Mercado Pago pelo <b>Meu Pluggy</b> para os gastos, ganhos e parcelas entrarem sozinhos (com até 24 h de atraso). O que já veio pela notificação não duplica.
          </p>
        )}
        {(items ?? []).map((it) => (
          <div key={it.item_id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>
                {BANK_LABEL[it.bank ?? 'outro'] === 'Outro' ? (it.connector_name ?? 'Banco') : BANK_LABEL[it.bank ?? 'outro']}{' '}
                {it.last_error ? <span className="badge bad">erro</span> : it.last_sync_at ? <span className="badge ok">ok</span> : <span className="badge warn">aguardando</span>}
              </div>
              <div className="small muted">
                {it.last_sync_at ? `Atualizado ${shortDateTime(it.last_sync_at)}` : 'Ainda não sincronizado'}
                {it.consent_expires_at && ` · autorização até ${new Date(it.consent_expires_at).toLocaleDateString('pt-BR')}`}
              </div>
              {it.last_error && <div className="small" style={{ color: 'var(--danger)', overflowWrap: 'anywhere' }}>{it.last_error.slice(0, 160)}</div>}
            </div>
            <button type="button" className="muted" aria-label="Desligar" onClick={() => remove(it)}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}

        {expiring && (
          <div className="note" style={{ color: 'var(--warn)' }}>
            A autorização do Open Finance vence em breve. Toque em “Conectar bancos” e entre no Meu Pluggy de novo para renovar por mais um ano.
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 12 }}>
          <button type="button" className={`btn small ${items?.length ? '' : 'primary'}`} onClick={connect} disabled={busy !== null}>
            {busy === 'connect' ? 'Abrindo…' : items?.length ? 'Conectar mais' : 'Conectar bancos'}
          </button>
          <button type="button" className="btn small" onClick={sync} disabled={busy !== null || !items?.length}>
            {busy === 'sync' ? 'Buscando…' : 'Atualizar agora'}
          </button>
        </div>

        {items !== null && items.length === 0 && (
          <ol className="steps small" style={{ fontSize: 14 }}>
            <li>Toque em <b>Conectar bancos</b>.</li>
            <li>Na lista, procure e escolha <b>MeuPluggy</b> (não o banco em si).</li>
            <li>Entre com a sua conta do Meu Pluggy e autorize.</li>
          </ol>
        )}

        <button type="button" className="small muted" style={{ marginTop: 10 }} onClick={() => setManual(!manual)}>
          {manual ? 'Fechar' : 'Tenho o código da conexão (itemId)'}
        </button>
        {manual && (
          <div className="code-box">
            <input className="input" style={{ height: 38 }} placeholder="xxxxxxxx-xxxx-…" value={manualId} onChange={(e) => setManualId(e.target.value)} />
            <button type="button" className="btn small" onClick={addManual} disabled={busy !== null}>
              Adicionar
            </button>
          </div>
        )}
        {error && <div className="error" style={{ whiteSpace: 'pre-wrap' }}>{error}</div>}
      </div>
    </div>
  )
}
