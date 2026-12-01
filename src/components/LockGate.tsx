import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { consumePasswordUnlock, lockConf, markPasswordUnlock, unlockWithFaceId } from '../lib/lock'
import { supabase } from '../lib/supabase'

/** Tranca o app com Face ID ao abrir e ao voltar depois de alguns minutos. */
export function LockGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(() => Boolean(lockConf()) && !consumePasswordUnlock())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const hiddenAt = useRef<number | null>(null)
  const tried = useRef(false)

  const unlock = useCallback(async () => {
    const conf = lockConf()
    if (!conf) return setLocked(false)
    setBusy(true)
    setError(null)
    try {
      if (await unlockWithFaceId(conf)) setLocked(false)
    } catch (e) {
      const name = (e as Error).name
      setError(name === 'NotAllowedError' ? 'Não reconheceu. Toque para tentar de novo.' : 'O Face ID não respondeu. Tente de novo ou entre com a senha.')
    } finally {
      setBusy(false)
    }
  }, [])

  // Volta a trancar depois de um tempo fora do app
  useEffect(() => {
    const onVis = () => {
      const conf = lockConf()
      if (!conf) return
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current && Date.now() - hiddenAt.current >= conf.minutes * 60_000) {
        tried.current = false
        setLocked(true)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Tenta abrir o Face ID sozinho uma vez (o iPhone às vezes exige um toque)
  useEffect(() => {
    if (locked && !tried.current && document.visibilityState === 'visible') {
      tried.current = true
      void unlock()
    }
  }, [locked, unlock])

  if (!locked) return <>{children}</>
  return (
    <div className="lock-screen">
      <img src="/logo.svg" alt="" className="lock-logo" />
      <h1>Bufunfa</h1>
      <p className="muted">O app está trancado.</p>
      <button type="button" className="btn primary" onClick={unlock} disabled={busy}>
        {busy ? 'Aguardando o Face ID…' : 'Desbloquear com Face ID'}
      </button>
      {error && <p className="small" style={{ color: 'var(--warn)', marginTop: 12 }}>{error}</p>}
      <button
        type="button"
        className="btn"
        style={{ marginTop: 10, background: 'none' }}
        onClick={async () => {
          markPasswordUnlock()
          await supabase.auth.signOut()
        }}
      >
        Entrar com a senha
      </button>
    </div>
  )
}
