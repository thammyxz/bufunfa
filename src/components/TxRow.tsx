import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { CatIcon } from './ui'
import { useData } from '../lib/data'
import { money, timeLabel } from '../lib/format'
import type { Transaction } from '../lib/types'

export function TxRow({ tx, onClick, showDate, flag }: { tx: Transaction; onClick: () => void; showDate?: boolean; flag?: string | null }) {
  const { catById, accById } = useData()
  const cat = tx.category_id ? catById.get(tx.category_id) : null
  const acc = tx.account_id ? accById.get(tx.account_id) : null
  const refund = tx.kind === 'expense' && tx.amount < 0 && !tx.split_of

  const sub: string[] = []
  sub.push(cat ? cat.name : 'A categorizar')
  if (acc) sub.push(acc.name)
  if (showDate) sub.push(new Date(tx.occurred_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }))
  else if (tx.source === 'notificacao') sub.push(timeLabel(tx.occurred_at))

  return (
    <button type="button" className={`tx${tx.ignored ? ' ignored' : ''}`} onClick={onClick}>
      <CatIcon cat={cat} />
      <div style={{ minWidth: 0 }}>
        <div className="title">{tx.description}</div>
        <div className="sub">
          {flag && <span className="badge warn">{flag}</span>}{' '}
          {tx.installment_total && <span className="badge info">{tx.installment_number}/{tx.installment_total}</span>}{' '}
          {tx.status === 'a_confirmar' && <span className="badge warn">a confirmar</span>}{' '}
          {refund && <span className="badge ok">estorno</span>}{' '}
          {tx.split_of && <span className={`badge ${tx.split_settled_at ? 'ok' : 'info'}`}>{tx.split_settled_at ? 'recebido' : 'a receber'}</span>}{' '}
          {tx.ignored && <span className="badge">não conta</span>}{' '}
          {sub.join(' · ')}
        </div>
      </div>
      <div className={`amount num ${tx.kind === 'income' ? 'income' : refund || tx.split_of ? 'refund' : ''}`}>
        {tx.kind === 'income' ? '+' : refund || tx.split_of ? '+' : '−'}
        {money(Math.abs(tx.amount))}
      </div>
    </button>
  )
}

const OPEN = 132

/**
 * Linha que desliza para a esquerda e mostra dois atalhos.
 * Só um aberto por vez (quem controla é a lista).
 */
export function SwipeTx({
  tx,
  flag,
  open,
  onOpen,
  onEdit,
  onCategory,
  onToggleIgnored,
}: {
  tx: Transaction
  flag?: string | null
  open: boolean
  onOpen: (open: boolean) => void
  onEdit: () => void
  onCategory: () => void
  onToggleIgnored: () => void
}) {
  const start = useRef<{ x: number; y: number; base: number } | null>(null)
  const [dx, setDx] = useState<number | null>(null)
  const moved = useRef(false)

  function down(e: ReactPointerEvent) {
    start.current = { x: e.clientX, y: e.clientY, base: open ? -OPEN : 0 }
    moved.current = false
  }
  function move(e: ReactPointerEvent) {
    const s = start.current
    if (!s) return
    const mx = e.clientX - s.x
    const my = e.clientY - s.y
    if (!moved.current) {
      if (Math.abs(mx) < 8) return
      if (Math.abs(my) > Math.abs(mx)) {
        start.current = null // é rolagem da tela
        return
      }
      moved.current = true
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    setDx(Math.max(-OPEN - 24, Math.min(0, s.base + mx)))
  }
  function up() {
    if (moved.current && dx !== null) onOpen(dx < -OPEN / 2)
    start.current = null
    setDx(null)
  }

  const offset = dx ?? (open ? -OPEN : 0)
  return (
    <div className="swipe">
      <div className="swipe-acts" aria-hidden={!open}>
        <button type="button" className="cat" onClick={onCategory} tabIndex={open ? 0 : -1}>
          Categoria
        </button>
        <button type="button" onClick={onToggleIgnored} tabIndex={open ? 0 : -1}>
          {tx.ignored ? 'Contar' : 'Não contar'}
        </button>
      </div>
      <div
        className="swipe-front"
        style={{ transform: `translateX(${offset}px)`, transition: dx === null ? 'transform .2s ease' : 'none' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => {
          if (moved.current) {
            e.stopPropagation()
            e.preventDefault()
            moved.current = false
          }
        }}
      >
        <TxRow tx={tx} flag={flag} onClick={() => (open ? onOpen(false) : onEdit())} />
      </div>
    </div>
  )
}
