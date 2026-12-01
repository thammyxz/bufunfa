import { useEffect, useRef, useState } from 'react'
import { Icon, Sheet, Spinner } from './ui'
import { callFunction } from '../lib/fn'
import { money } from '../lib/format'
import type { RetroAi, RetroStats } from '../../supabase/functions/_shared/retro-types'

// ------------------------------------------------------------------ Retrospectiva

/** Retrospectiva do mês em telas como stories: toque à direita avança, à esquerda volta. */
export function RetroViewer({ month, onClose }: { month?: string; onClose: () => void }) {
  const [data, setData] = useState<{ stats: RetroStats; ai: RetroAi | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [i, setI] = useState(0)

  useEffect(() => {
    callFunction<{ stats: RetroStats; ai: RetroAi | null }>('ai', { action: 'retro', month })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [month])

  const s = data?.stats
  const name = s ? s.label.split(' de ')[0] : ''
  const slides: Array<() => React.ReactNode> = s
    ? [
        () => (
          <>
            <div className="st-kicker">Retrospectiva</div>
            <h2 className="st-title">Seu {name}</h2>
            {data?.ai?.titulo && <p className="st-lead">{data.ai.titulo}</p>}
            <div className="st-row">
              <span>Entrou</span>
              <b className="num" style={{ color: 'var(--income)' }}>
                {money(s.income)}
              </b>
            </div>
            <div className="st-row">
              <span>Saiu</span>
              <b className="num">{money(s.expense)}</b>
            </div>
          </>
        ),
        () => (
          <>
            <div className="st-kicker">No fim do mês</div>
            <h2 className="st-title">{s.saved >= 0 ? 'Sobrou' : 'Faltou'}</h2>
            <div className="st-big num" style={{ color: s.saved >= 0 ? 'var(--income)' : 'var(--danger)' }}>
              {money(Math.abs(s.saved))}
            </div>
            {s.prevExpense !== null && (
              <p className="st-lead">
                Você gastou <b className="num">{money(Math.abs(s.expense - s.prevExpense))}</b> {s.expense <= s.prevExpense ? 'a menos' : 'a mais'} que em {s.prevLabel.split(' de ')[0]}.
              </p>
            )}
          </>
        ),
        () => (
          <>
            <div className="st-kicker">Para onde foi</div>
            <h2 className="st-title">{s.categories[0]?.name ?? 'Gastos'}</h2>
            {s.categories.slice(0, 5).map((c) => (
              <div key={c.name} className="st-bar">
                <div className="st-row" style={{ border: 0, padding: 0 }}>
                  <span>{c.name}</span>
                  <b className="num">{money(c.amount)}</b>
                </div>
                <span className="track">
                  <i style={{ width: `${Math.max(3, c.pct)}%` }} />
                </span>
              </div>
            ))}
            {s.biggest && (
              <p className="st-lead" style={{ marginTop: 18 }}>
                Maior gasto: <b>{s.biggest.description}</b>, <b className="num">{money(s.biggest.amount)}</b> no dia {s.biggest.day}.
              </p>
            )}
          </>
        ),
        () => (
          <>
            <div className="st-kicker">Curiosidades</div>
            <h2 className="st-title">Você sabia?</h2>
            {(data?.ai?.curiosidades ?? []).map((c, k) => (
              <p key={k} className="st-item">
                {c}
              </p>
            ))}
            <p className="st-item">
              <b className="num">{s.noSpendDays}</b> de {s.days} dias sem nenhum gasto.
            </p>
          </>
        ),
        () => (
          <>
            <div className="st-kicker">Para {name === 'dezembro' ? 'o ano novo' : 'o próximo mês'}</div>
            <h2 className="st-title">Dica</h2>
            {s.subscriptions.monthly > 0 && (
              <p className="st-item">
                Assinaturas: <b className="num">{money(s.subscriptions.monthly)}</b> por mês, uns <b className="num">{money(s.subscriptions.yearly)}</b> por ano.
              </p>
            )}
            {data?.ai?.dica && <div className="st-tip">{data.ai.dica}</div>}
            <button type="button" className="btn primary" style={{ marginTop: 22 }} onClick={onClose}>
              Fechar
            </button>
          </>
        ),
      ]
    : []

  function tap(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest('button')) return
    const left = e.clientX < window.innerWidth / 3
    if (left) setI(Math.max(0, i - 1))
    else if (i < slides.length - 1) setI(i + 1)
    else onClose()
  }

  return (
    <div className="story-view" onClick={tap} role="dialog" aria-label="Retrospectiva do mês">
      <div className="story-top">
        <div className="segs">
          {(slides.length ? slides : [0]).map((_, k) => (
            <i key={k} className={k <= i ? 'on' : ''} />
          ))}
        </div>
        <button type="button" className="story-x" onClick={onClose} aria-label="Fechar">
          <Icon name="x" size={22} />
        </button>
      </div>
      <div className="story-body">
        {error ? <p className="st-lead">{error}</p> : !s ? <Spinner /> : slides[i]()}
      </div>
      {s && i < slides.length - 1 && <div className="story-hint">toque para continuar</div>}
    </div>
  )
}

// ------------------------------------------------------------------ Pergunte à IA

/** Negrito (**assim**) e listas com "- ", do jeito que a IA escreve. */
function Rich({ text }: { text: string }) {
  const bold = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((part, k) => (k % 2 ? <b key={k}>{part}</b> : part))
  const blocks: React.ReactNode[] = []
  let items: string[] = []
  const flush = () => {
    if (items.length) blocks.push(<ul key={`l${blocks.length}`}>{items.map((it, k) => <li key={k}>{bold(it)}</li>)}</ul>)
    items = []
  }
  for (const line of text.split('\n')) {
    const li = line.match(/^\s*[-•*]\s+(.*)$/)
    if (li) items.push(li[1])
    else {
      flush()
      if (line.trim()) blocks.push(<p key={`p${blocks.length}`}>{bold(line)}</p>)
    }
  }
  flush()
  return <>{blocks}</>
}

interface Msg {
  role: 'user' | 'assistant'
  content: string
  consultas?: string[]
}

const SUGESTOES = ['Quanto gastei com iFood desde setembro?', 'Qual foi meu maior gasto em novembro?', 'Quanto tenho nos cofrinhos e quanto devo nas faturas?', 'Em que categoria gastei mais este mês?']

export function AskSheet({ onClose }: { onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs, busy])

  async function send(q: string) {
    const question = q.trim()
    if (!question || busy) return
    const next: Msg[] = [...msgs, { role: 'user', content: question }]
    setMsgs(next)
    setText('')
    setBusy(true)
    try {
      const r = await callFunction<{ text: string; consultas: string[] }>('ai', { action: 'ask', messages: next.map(({ role, content }) => ({ role, content })) })
      setMsgs([...next, { role: 'assistant', content: r.text, consultas: r.consultas }])
    } catch (e) {
      setMsgs([...next, { role: 'assistant', content: e instanceof Error ? e.message : String(e) }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="✨ Pergunte à IA" onClose={onClose}>
      {msgs.length === 0 && (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>
            Pergunte sobre o seu dinheiro. A IA consulta os seus lançamentos, saldos e faturas e responde com os números.
          </p>
          <div className="ask-sug">
            {SUGESTOES.map((s) => (
              <button type="button" key={s} className="chip" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="ask-list">
        {msgs.map((m, k) => (
          <div key={k} className={`ask-msg ${m.role}`}>
            <div className="bubble">{m.role === 'assistant' ? <Rich text={m.content} /> : m.content}</div>
            {m.consultas && m.consultas.length > 0 && <div className="ask-src">Consultei: {m.consultas.join('; ')}</div>}
          </div>
        ))}
        {busy && (
          <div className="ask-msg assistant">
            <div className="bubble muted">Consultando seus dados…</div>
          </div>
        )}
        <div ref={end} />
      </div>
      <form
        className="ask-input"
        onSubmit={(e) => {
          e.preventDefault()
          void send(text)
        }}
      >
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: quanto gastei com Uber este mês?" enterKeyHint="send" />
        <button type="submit" className="btn primary" disabled={busy || !text.trim()} aria-label="Perguntar">
          <Icon name="chev" size={20} />
        </button>
      </form>
    </Sheet>
  )
}
