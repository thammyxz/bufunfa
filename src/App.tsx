import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configured, supabase } from './lib/supabase'
import { DataProvider, useData } from './lib/data'
import { currentMonth, shiftMonth, type Month } from './lib/format'
import type { Transaction } from './lib/types'
import { Icon, Spinner, ToastProvider } from './components/ui'
import { TxEditor, type EditorTarget } from './components/TxEditor'
import { LockGate } from './components/LockGate'
import { Login } from './screens/Login'
import { Resumo, type ReviewCounts } from './screens/Resumo'
import { Lancamentos } from './screens/Lancamentos'
import { Revisar } from './screens/Revisar'
import { Ajustes } from './screens/Ajustes'
import { Planejar, type PlanSection } from './screens/Planejar'

type Tab = 'resumo' | 'lancamentos' | 'planejar' | 'revisar' | 'ajustes'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!configured) {
    return (
      <div className="login">
        <h1>Quase lá</h1>
        <p className="muted">Falta configurar a conexão com o banco de dados (arquivo .env).</p>
      </div>
    )
  }
  if (session === undefined) return <Spinner />
  if (!session) return <Login />

  return (
    <ToastProvider>
      <DataProvider>
        <LockGate>
          <Shell email={session.user.email ?? ''} />
        </LockGate>
      </DataProvider>
    </ToastProvider>
  )
}

async function fetchCounts(): Promise<ReviewCounts> {
  const [a, b, c] = await Promise.all([
    supabase.from('transactions').select('id', { count: 'exact', head: true }).is('category_id', null).eq('ignored', false),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('status', 'nao_reconhecido'),
    supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('status', 'a_confirmar').eq('ignored', false),
  ])
  return { uncategorized: a.count ?? 0, unrecognized: b.count ?? 0, toConfirm: c.count ?? 0 }
}

function Shell({ email }: { email: string }) {
  const { version } = useData()
  // #novo abre direto o lançar rápido (bom para um atalho na tela de início)
  const startNew = location.hash === '#novo'
  const [tab, setTab] = useState<Tab>(() => {
    const t = location.hash.slice(1).split('/')[0] as Tab
    return ['resumo', 'lancamentos', 'planejar', 'revisar', 'ajustes'].includes(t) ? t : 'resumo'
  })
  const [month, setMonth] = useState<Month>(currentMonth)
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorTarget | null>(() => (startNew ? { mode: 'new' } : null))
  const [planSection, setPlanSection] = useState<PlanSection>(() => (location.hash.slice(1).split('/')[1] as PlanSection) || 'orcamento')
  const [counts, setCounts] = useState<ReviewCounts>({ uncategorized: 0, unrecognized: 0, toConfirm: 0 })

  useEffect(() => {
    fetchCounts().then(setCounts).catch(() => {})
  }, [version])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [tab])

  // Endereço com a tela aberta (#resumo, #planejar/faturas…), para os avisos abrirem direto nela
  useEffect(() => {
    history.replaceState(null, '', tab === 'planejar' ? `#planejar/${planSection}` : `#${tab}`)
  }, [tab, planSection])

  // Atalhos de teclado (computador): N lança, / busca, setas trocam o mês, 1 a 4 trocam de aba
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector('.sheet, .story-view')) return // com uma janela aberta, as teclas são dela
      const tabs: Tab[] = ['resumo', 'lancamentos', 'planejar', 'ajustes']
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setEditor({ mode: 'new' })
      } else if (e.key === '/') {
        e.preventDefault()
        setTab('lancamentos')
        requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.search input')?.focus()))
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (tab !== 'resumo' && tab !== 'lancamentos') return
        e.preventDefault()
        setMonth((m) => shiftMonth(m, e.key === 'ArrowLeft' ? -1 : 1))
      } else if (/^[1-4]$/.test(e.key)) {
        e.preventDefault()
        setTab(tabs[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab])

  const reviewBadge = counts.uncategorized + counts.unrecognized + (counts.toConfirm > 0 ? 1 : 0)

  return (
    <div className="app">
      <main className={`screen screen-${tab}`}>
      {tab === 'resumo' && (
        <Resumo
          month={month}
          setMonth={setMonth}
          counts={counts}
          openCategory={(id) => {
            setCategoryFilter(id)
            setTab('lancamentos')
          }}
          openReview={() => setTab('revisar')}
          openBudget={() => {
            setPlanSection('orcamento')
            setTab('planejar')
          }}
          openInvoices={() => {
            setPlanSection('faturas')
            setTab('planejar')
          }}
          openFixos={() => {
            setPlanSection('fixos')
            setTab('planejar')
          }}
          openMetas={() => {
            setPlanSection('metas')
            setTab('planejar')
          }}
          openNew={() => setEditor({ mode: 'new' })}
        />
      )}
      {tab === 'planejar' && (
        <Planejar
          section={planSection}
          setSection={setPlanSection}
          openMonth={(m) => {
            setMonth(m)
            setTab('resumo')
          }}
        />
      )}
      {tab === 'lancamentos' && (
        <Lancamentos
          month={month}
          setMonth={setMonth}
          categoryFilter={categoryFilter}
          setCategoryFilter={setCategoryFilter}
          onEdit={(tx: Transaction) => setEditor({ mode: 'edit', tx })}
        />
      )}
      {tab === 'revisar' && <Revisar openEditor={setEditor} onBack={() => setTab('resumo')} />}
      {tab === 'ajustes' && <Ajustes email={email} />}
      </main>

      <div className="tabbar">
        <nav>
          <div className="side-brand" aria-hidden="true">
            <img src="/logo.svg" alt="" width={34} height={34} />
            Bufunfa
          </div>
          <TabButton icon="home" label="Resumo" active={tab === 'resumo' || tab === 'revisar'} onClick={() => setTab('resumo')} count={reviewBadge} />
          <TabButton icon="list" label="Lançamentos" active={tab === 'lancamentos'} onClick={() => setTab('lancamentos')} />
          <button type="button" className="tab-add" aria-label="Novo lançamento" onClick={() => setEditor({ mode: 'new' })}>
            <Icon name="plus" size={26} stroke={2.4} />
            <span className="sr-only">Lançar</span>
          </button>
          <TabButton icon="target" label="Planejar" active={tab === 'planejar'} onClick={() => setTab('planejar')} />
          <TabButton icon="gear" label="Ajustes" active={tab === 'ajustes'} onClick={() => setTab('ajustes')} />
          <div className="side-keys" aria-label="Atalhos de teclado">
            <b>Atalhos</b>
            <span>
              <kbd>N</kbd> lançar
            </span>
            <span>
              <kbd>/</kbd> buscar
            </span>
            <span>
              <kbd>←</kbd>
              <kbd>→</kbd> mês
            </span>
            <span>
              <kbd>1</kbd>a<kbd>4</kbd> abas
            </span>
          </div>
        </nav>
      </div>

      {editor && <TxEditor key={editor.mode === 'edit' ? editor.tx.id : 'new'} target={editor} onClose={() => setEditor(null)} />}
    </div>
  )
}

function TabButton({
  icon,
  label,
  active,
  onClick,
  count,
}: {
  icon: 'home' | 'list' | 'inbox' | 'gear' | 'target' | 'chart' | 'wallet'
  label: string
  active: boolean
  onClick: () => void
  count?: number
}) {
  return (
    <button type="button" className="tab" aria-current={active ? 'page' : undefined} aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={22} stroke={active ? 2.3 : 1.9} />
      <span className="sr-only">{label}</span>
      {count ? <span className="count">{count > 99 ? '99+' : count}</span> : null}
    </button>
  )
}
