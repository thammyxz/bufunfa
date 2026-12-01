import { useEffect, useState } from 'react'
import { useToast } from './ui'
import { useData } from '../lib/data'
import { currentSubscription, disablePush, enablePush, pushSupport, sendTestPush } from '../lib/push'
import { disableFaceId, enableFaceId, faceIdAvailable, lockConf, setLockMinutes } from '../lib/lock'
import { supabase } from '../lib/supabase'
import { ALERT_LABEL, type AlertType } from '../../supabase/functions/_shared/alerts'

const TYPES = Object.keys(ALERT_LABEL) as AlertType[]

/** Ajustes: avisos no iPhone e trava com Face ID. */
export function AvisosSeguranca({ email }: { email: string }) {
  const { version } = useData()
  const toast = useToast()
  const support = pushSupport()
  const [subscribed, setSubscribed] = useState<boolean | null>(null)
  const [alerts, setAlerts] = useState<Partial<Record<AlertType, boolean>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [faceOk, setFaceOk] = useState(false)
  const [lock, setLock] = useState(lockConf())

  useEffect(() => {
    if (support === 'ok') currentSubscription().then((s) => setSubscribed(Boolean(s)))
    else setSubscribed(false)
    supabase
      .from('user_settings')
      .select('alerts')
      .maybeSingle()
      .then(({ data }) => setAlerts((data?.alerts ?? {}) as Partial<Record<AlertType, boolean>>))
    faceIdAvailable().then(setFaceOk)
  }, [version, support])

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (ok) toast(ok)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggleType(t: AlertType, on: boolean) {
    const next = { ...alerts, [t]: on }
    setAlerts(next)
    const { error: e } = await supabase.from('user_settings').upsert({ alerts: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (e) setError(e.message)
  }

  return (
    <>
      <div className="section">
        <div className="section-head">
          <h2>Avisos no iPhone</h2>
          {subscribed && <span className="badge ok">ligados</span>}
        </div>
        {support === 'install' ? (
          <div className="note">Os avisos só funcionam com o app aberto pelo ícone na tela de início do iPhone.</div>
        ) : support === 'unsupported' ? (
          <div className="note">Este navegador não recebe avisos. Use o app pelo ícone na tela de início do iPhone.</div>
        ) : !subscribed ? (
          <div className="card">
            <p className="small" style={{ marginTop: 0 }}>
              Avisos como os do banco: fatura vencendo, conta que vai ficar negativa, cobrança repetida, limite do mês e o resumo de domingo. Chegam às 9h, só quando tem algo a dizer.
            </p>
            <button type="button" className="btn primary" disabled={busy || subscribed === null} onClick={() => run(async () => { await enablePush(); setSubscribed(true); await sendTestPush() }, 'Avisos ligados. Mandei um de teste.')}>
              {busy ? 'Ligando…' : 'Ativar avisos'}
            </button>
          </div>
        ) : (
          <>
            <div className="list">
              {TYPES.map((t) => (
                <label key={t} className="set-row">
                  <span className="grow">{ALERT_LABEL[t]}</span>
                  <input type="checkbox" className="switch" checked={alerts[t] !== false} onChange={(e) => toggleType(t, e.target.checked)} />
                </label>
              ))}
            </div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn small" disabled={busy} onClick={() => run(sendTestPush, 'Aviso de teste enviado')}>
                Mandar um teste
              </button>
              <button type="button" className="btn small" disabled={busy} onClick={() => run(async () => { await disablePush(); setSubscribed(false) }, 'Avisos desligados neste iPhone')}>
                Desligar avisos
              </button>
            </div>
          </>
        )}
      </div>

      {faceOk && (
        <div className="section">
          <div className="section-head">
            <h2>Face ID</h2>
            {lock && <span className="badge ok">ligado</span>}
          </div>
          <div className="list">
            <label className="set-row">
              <span className="grow">
                Pedir Face ID para abrir
                <div className="sub">Se o Face ID falhar, dá para entrar com a senha.</div>
              </span>
              <input
                type="checkbox"
                className="switch"
                checked={Boolean(lock)}
                disabled={busy}
                onChange={(e) =>
                  run(async () => {
                    if (e.target.checked) await enableFaceId(email)
                    else disableFaceId()
                    setLock(lockConf())
                  }, e.target.checked ? 'Face ID ligado' : 'Face ID desligado')
                }
              />
            </label>
          </div>
          {lock && (
            <div className="chips" style={{ marginTop: 10 }}>
              {[
                [0, 'Toda vez que abrir'],
                [5, 'Depois de 5 min fora'],
                [30, 'Depois de 30 min fora'],
              ].map(([m, label]) => (
                <button
                  type="button"
                  key={m}
                  className="chip"
                  aria-pressed={lock.minutes === m}
                  onClick={() => {
                    setLockMinutes(Number(m))
                    setLock(lockConf())
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <div className="error">{error}</div>}
    </>
  )
}
