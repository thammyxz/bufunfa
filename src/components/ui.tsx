import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Category } from '../lib/types'
import { setHidden, useHidden } from '../lib/privacy'
import { inkOn, vivid } from '../lib/colors'
import { createPortal } from 'react-dom'
import { Calendario } from './Calendario'
import * as L from 'lucide-react'
import { currentMonth, money, monthLabel, sameMonth, shiftMonth, type Month } from '../lib/format'

export type IconName =
  | 'home' | 'list' | 'plus' | 'inbox' | 'gear' | 'left' | 'right' | 'search' | 'x' | 'copy' | 'check' | 'chev' | 'target' | 'eye' | 'eyeOff'
  | 'sparkles' | 'card' | 'bag' | 'gauge' | 'repeat' | 'chart' | 'wallet' | 'bell' | 'piggy' | 'more' | 'del' | 'down' | 'sun' | 'moon' | 'auto' | 'calendar' | 'download' | 'mic' | 'users' | 'plane' | 'bed' | 'star'

const ICONS: Record<IconName, L.LucideIcon> = {
  home: L.House,
  list: L.ReceiptText,
  plus: L.Plus,
  inbox: L.Inbox,
  gear: L.Settings,
  left: L.ChevronLeft,
  right: L.ChevronRight,
  chev: L.ChevronRight,
  search: L.Search,
  x: L.X,
  copy: L.Copy,
  check: L.Check,
  target: L.Target,
  eye: L.Eye,
  eyeOff: L.EyeOff,
  sparkles: L.Sparkles,
  card: L.CreditCard,
  bag: L.ShoppingBag,
  gauge: L.Gauge,
  repeat: L.Repeat,
  chart: L.ChartColumn,
  wallet: L.Wallet,
  bell: L.Bell,
  piggy: L.PiggyBank,
  more: L.Ellipsis,
  del: L.Delete,
  down: L.ChevronDown,
  sun: L.Sun,
  moon: L.Moon,
  auto: L.SunMoon,
  calendar: L.CalendarDays,
  download: L.Download,
  mic: L.Mic,
  users: L.Users,
  plane: L.Plane,
  bed: L.BedDouble,
  star: L.Star,
}

/** Ícones desenhados (Lucide), todos com o mesmo traço. */
export function Icon({ name, size = 22, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  const C = ICONS[name]
  return <C size={size} strokeWidth={stroke} aria-hidden="true" />
}

/** Olhinho: esconde ou mostra os valores. */
export function EyeToggle() {
  const hidden = useHidden()
  return (
    <button type="button" className="round-btn eye-toggle" aria-label={hidden ? 'Mostrar valores' : 'Esconder valores'} aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
      <Icon name={hidden ? 'eyeOff' : 'eye'} size={20} />
    </button>
  )
}

/** Valor grande: "R$" pequeno, número grande. */
export function BigMoney({ value }: { value: number }) {
  const digits = money(Math.abs(value)).replace(/^R\$\s?/, '')
  return (
    <>
      {value < 0 && '−'}
      <span className="cifra">R$</span>
      {digits}
    </>
  )
}

/** Ícone de cada categoria: o emoji salvo vira um desenho; o que não tiver desenho fica como emoji. */
const CAT_ICONS: Record<string, L.LucideIcon> = {
  '🍽️': L.Utensils, '🍽': L.Utensils, '🛒': L.ShoppingCart, '🚗': L.Car, '📺': L.Tv, '🛍️': L.ShoppingBag, '🛍': L.ShoppingBag,
  '🏠': L.House, '💊': L.Pill, '🎮': L.Gamepad2, '💅': L.Flower2, '📚': L.BookOpen, '✈️': L.Plane, '✈': L.Plane, '🐾': L.PawPrint,
  '↗️': L.ArrowUpRight, '↗': L.ArrowUpRight, '📦': L.Package, '💼': L.Briefcase, '🧾': L.Receipt, '↙️': L.ArrowDownLeft, '↙': L.ArrowDownLeft,
  '📈': L.TrendingUp, '↩️': L.Undo2, '↩': L.Undo2, '✨': L.Sparkles, '🎁': L.Gift, '☕': L.Coffee, '⛽': L.Fuel, '🚌': L.Bus,
  '👕': L.Shirt, '📱': L.Smartphone, '🏋️': L.Dumbbell, '🏦': L.Landmark, '💰': L.Banknote, '💸': L.Banknote, '🏥': L.HeartPulse,
  '🎓': L.GraduationCap, '💡': L.Lightbulb, '👶': L.Baby, '🎬': L.Film, '⚡': L.Zap, '💧': L.Droplet, '📶': L.Wifi, '✂️': L.Scissors,
  '🍺': L.Beer, '🍕': L.Pizza, '🔨': L.Hammer, '🚲': L.Bike, '💳': L.CreditCard, '🎯': L.Target,
}

export function CatIcon({ cat, size }: { cat: Category | null | undefined; size?: number }) {
  const s = size ?? 40
  const style = { width: s, height: s }
  if (!cat) {
    return (
      <span className="cat-icon none" style={style} aria-hidden="true">
        <L.CircleQuestionMark size={s * 0.5} strokeWidth={2} />
      </span>
    )
  }
  const bg = vivid(cat.color)
  const Drawn = CAT_ICONS[cat.icon.trim()]
  return (
    <span className="cat-icon" style={{ ...style, background: bg, color: inkOn(bg), fontSize: s * 0.47 }} aria-hidden="true">
      {Drawn ? <Drawn size={s * 0.5} strokeWidth={2.1} /> : cat.icon}
    </span>
  )
}

export function MonthSwitch({ value, onChange }: { value: Month; onChange: (m: Month) => void }) {
  // Só no modo de demonstração: #resumo/cal abre o calendário (para conferir a tela)
  const [calendar, setCalendar] = useState(() => import.meta.env.VITE_DEMO === '1' && /\/cal/.test(location.hash))
  return (
    <div className="month-switch">
      <button type="button" className="cal-btn" aria-label="Abrir o calendário e escolher o mês" title="Calendário" onClick={() => setCalendar(true)}>
        <Icon name="calendar" size={18} />
      </button>
      <button type="button" aria-label="Mês anterior" onClick={() => onChange(shiftMonth(value, -1))}>
        <Icon name="left" size={18} />
      </button>
      <button
        type="button"
        className="label"
        style={{ background: 'none', width: 'auto', color: sameMonth(value, currentMonth()) ? 'var(--text)' : 'var(--accent)' }}
        onClick={() => onChange(currentMonth())}
        title="Voltar para o mês atual"
      >
        {monthLabel(value)}
      </button>
      <button type="button" aria-label="Próximo mês" onClick={() => onChange(shiftMonth(value, 1))}>
        <Icon name="right" size={18} />
      </button>
      {calendar && <Calendario value={value} onChange={onChange} onClose={() => setCalendar(false)} />}
    </div>
  )
}

let sheetLocks = 0

export function Sheet({
  title,
  onClose,
  action,
  children,
}: {
  title: string
  onClose: () => void
  action?: { label: string; onClick: () => void; disabled?: boolean }
  children: ReactNode
}) {
  // Trava a rolagem do fundo enquanto houver alguma folha aberta (conta as folhas, para uma
  // folha aberta por cima de outra não deixar a página travada quando as duas fecharem).
  useEffect(() => {
    sheetLocks++
    document.body.style.overflow = 'hidden'
    return () => {
      sheetLocks--
      if (sheetLocks === 0) document.body.style.overflow = ''
    }
  }, [])
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head">
          <button type="button" className="left" onClick={onClose}>
            Cancelar
          </button>
          <h3>{title}</h3>
          {action ? (
            <button type="button" className="right" onClick={action.onClick} disabled={action.disabled}>
              {action.label}
            </button>
          ) : (
            <span />
          )}
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  )
}

export function Spinner() {
  return <div className="spinner" role="status" aria-label="Carregando" />
}

const ToastCtx = createContext<(msg: string) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const show = useCallback((m: string) => setMsg(m), [])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 2400)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast">{msg}</div>}
    </ToastCtx.Provider>
  )
}

export function useToast() {
  return useContext(ToastCtx)
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
