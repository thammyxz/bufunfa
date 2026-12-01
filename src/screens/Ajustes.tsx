import { useEffect, useState } from 'react'
import { PALETTE, vivid } from '../lib/colors'
import { setThemePref, useThemePref, type ThemePref } from '../lib/theme'
import { exportar, type Periodo } from '../lib/exportar'
import { CatIcon, Icon, Sheet, copyText, useToast } from '../components/ui'
import { BancosConectados } from '../components/BancosConectados'
import { AvisosSeguranca } from '../components/AvisosSeguranca'
import { BUILD_TIME } from '../lib/update'
import { useData } from '../lib/data'
import { money, shortDateTime } from '../lib/format'
import { INGEST_URL, supabase } from '../lib/supabase'
import { ACCOUNT_TYPE_LABEL, BANK_LABEL, type Account, type AccountType, type Bank, type Category, type Kind, type NotificationRow } from '../lib/types'
import { parseNotification } from '../../supabase/functions/_shared/parser'
import { keywordCategory, prettyMerchant } from '../../supabase/functions/_shared/categorize'

const COLORS = PALETTE

const STATUS: Record<NotificationRow['status'], { label: string; tone: string }> = {
  lido: { label: 'lançada', tone: 'ok' },
  ignorado: { label: 'ignorada', tone: '' },
  nao_reconhecido: { label: 'não reconhecida', tone: 'warn' },
  duplicado: { label: 'repetida', tone: '' },
  resolvido: { label: 'resolvida', tone: 'info' },
}

export function Ajustes({ email }: { email: string }) {
  const { accounts, categories, bump, version } = useData()
  const toast = useToast()
  const [tokenInfo, setTokenInfo] = useState<{ created_at: string } | null | undefined>(undefined)
  const [newToken, setNewToken] = useState<string | null>(null)
  const [showSteps, setShowSteps] = useState(false)
  const [editAcc, setEditAcc] = useState<Account | 'new' | null>(null)
  const [editCat, setEditCat] = useState<Category | { kind: Kind } | null>(null)
  const [tester, setTester] = useState(false)
  const [recent, setRecent] = useState<NotificationRow[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase
      .from('ingest_tokens')
      .select('created_at')
      .maybeSingle()
      .then(({ data }) => setTokenInfo(data ?? null))
    supabase
      .from('notifications')
      .select('*')
      .order('received_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setRecent((data ?? []) as NotificationRow[]))
  }, [version])

  async function rotate() {
    if (tokenInfo && !window.confirm('Gerar um código novo? O atalho atual para de funcionar até você colar o novo código nele.')) return
    const { data, error: e } = await supabase.rpc('rotate_ingest_token')
    if (e) return setError(e.message)
    setNewToken(data as string)
    setShowSteps(true)
    bump()
  }

  async function copy(text: string, what: string) {
    toast((await copyText(text)) ? `${what} copiado` : 'Não consegui copiar')
  }

  return (
    <>
      <div className="screen-title">
        <h1>Ajustes</h1>
      </div>
      {error && <div className="error">{error}</div>}

      <AvisosSeguranca email={email} />

      <Aparencia />

      <div className="section">
        <div className="section-head">
          <h2>Atalho do iPhone</h2>
          {tokenInfo && <span className="badge ok">ativo</span>}
        </div>
        <div className="card">
          <p style={{ margin: 0 }}>
            O atalho lê as notificações do Inter, Nubank e Mercado Pago e lança os gastos aqui sozinho. Precisa do iOS 27.
          </p>
          {tokenInfo === undefined ? null : tokenInfo && !newToken ? (
            <p className="small muted" style={{ margin: '10px 0 0' }}>
              Código criado em {shortDateTime(tokenInfo.created_at)}. Por segurança ele só aparece uma vez; se perdeu, gere outro.
            </p>
          ) : null}

          {newToken && (
            <>
              <div className="small muted" style={{ marginTop: 14 }}>
                Seu link do atalho (só aparece agora, não compartilhe)
              </div>
              <div className="code-box">
                <code>{`${INGEST_URL}?t=${newToken}`}</code>
              </div>
              <button type="button" className="btn primary" style={{ marginTop: 10 }} onClick={() => copy(`${INGEST_URL}?t=${newToken}`, 'Link')}>
                <Icon name="copy" size={18} /> Copiar link
              </button>
            </>
          )}

          <div className="btn-row" style={{ marginTop: 14 }}>
            <button type="button" className={`btn small ${tokenInfo ? '' : 'primary'}`} onClick={rotate}>
              {tokenInfo ? 'Gerar novo código' : 'Gerar código'}
            </button>
            <button type="button" className="btn small" onClick={() => setShowSteps(!showSteps)}>
              {showSteps ? 'Esconder passos' : 'Como configurar'}
            </button>
          </div>

          {showSteps && (
            <ol className="steps">
              <li>
                <b>Gatilho.</b> No app <b>Atalhos</b>, crie um atalho novo e adicione o gatilho <b>Quando eu receber uma notificação</b>. Em <b>App</b>, escolha <b>Inter</b> e, no <b>+</b>, <b>Nubank</b> e <b>Mercado Pago</b>.
              </li>
              <li>
                <b>Link.</b> Adicione a ação <b>Obter Conteúdo do URL</b> e cole o link copiado acima no lugar do endereço.
              </li>
              <li>
                <b>Conteúdo.</b> Toque na setinha da ação. Mude <b>Método</b> para <code>POST</code>. Em <b>Corpo da Solicitação</b>, deixe <b>JSON</b> e adicione dois campos de <b>Texto</b>:
                <br />
                <code>title</code> → toque no valor, escolha a variável <b>Notificação</b>, toque nela de novo e marque <b>Título</b>
                <br />
                <code>body</code> → variável <b>Notificação</b> → <b>Corpo</b>
                <br />
                <span className="small muted">Use a variável Notificação, não “Entrada do Atalho”: essa chega vazia.</span>
              </li>
              <li>
                <b>Ligar.</b> Toque na setinha do gatilho, deixe <b>Automação</b> ligada e <b>Notificar</b> desligado. Toque em OK.
              </li>
            </ol>
          )}
          {showSteps && (
            <p className="small muted" style={{ margin: '4px 0 0' }}>
              Na próxima compra, confira em “Últimas notificações recebidas”, aqui embaixo, se ela chegou.
            </p>
          )}
        </div>
        <details className="card siri">
          <summary>
            <Icon name="mic" size={18} /> Perguntar à Siri quanto está livre
            <Icon name="down" size={16} />
          </summary>
          <p className="small muted" style={{ margin: '8px 0 10px' }}>
            Um segundo atalho, que responde na hora: “Livre para gastar: R$ 1.250,00. Nos cofrinhos…”. Usa o mesmo link do atalho das notificações, com <code>&amp;q=livre</code> no fim.
          </p>
          {newToken && (
            <button type="button" className="btn small primary" style={{ marginBottom: 10 }} onClick={() => copy(`${INGEST_URL}?t=${newToken}&q=livre`, 'Link da Siri')}>
              <Icon name="copy" size={16} /> Copiar link da Siri
            </button>
          )}
          <ol className="steps">
            <li>
              No app <b>Atalhos</b>, toque em <b>+</b> e dê o nome <b>Quanto está livre</b> (é a frase que você vai falar para a Siri).
            </li>
            <li>
              Adicione <b>Obter Conteúdo do URL</b>. No endereço, cole o link do atalho das notificações{newToken ? ' ou o link copiado acima' : ''} e escreva <code>&amp;q=livre</code> no fim. Deixe o método em <b>GET</b>.
              {!newToken && (
                <>
                  <br />
                  <span className="small muted">Para copiar o link: abra a automação das notificações, toque no endereço e em Selecionar Tudo › Copiar.</span>
                </>
              )}
            </li>
            <li>
              Adicione <b>Mostrar Resultado</b> (ou <b>Falar Texto</b>, para ouvir a resposta).
            </li>
            <li>
              Pronto: diga <b>“E aí Siri, quanto está livre”</b>, ou ponha o atalho na tela de início.
            </li>
          </ol>
        </details>
        <button type="button" className="set-row list" style={{ marginTop: 10 }} onClick={() => setTester(true)}>
          <span className="grow">Testar o texto de uma notificação</span>
          <span className="chev">
            <Icon name="chev" size={18} />
          </span>
        </button>
      </div>

      <BancosConectados />

      <div className="section">
        <div className="section-head">
          <h2>Contas e cartões</h2>
          <button type="button" className="aside" style={{ color: 'var(--accent-fg)' }} onClick={() => setEditAcc('new')}>
            Adicionar
          </button>
        </div>
        <div className="list">
          {accounts.length === 0 && <div className="empty small">Os cartões aparecem sozinhos na primeira notificação de cada um.</div>}
          {accounts.map((a) => (
            <button type="button" key={a.id} className="set-row" onClick={() => setEditAcc(a)} style={{ opacity: a.archived ? 0.5 : 1 }}>
              <span className="grow">
                {a.name}
                <div className="sub">
                  {BANK_LABEL[a.bank]} · {ACCOUNT_TYPE_LABEL[a.type]}
                  {a.last4 && ` · final ${a.last4}`}
                  {a.archived && ' · arquivada'}
                </div>
              </span>
              <span className="chev">
                <Icon name="chev" size={18} />
              </span>
            </button>
          ))}
        </div>
      </div>

      {(['expense', 'income'] as Kind[]).map((kind) => (
        <div className="section" key={kind}>
          <div className="section-head">
            <h2>Categorias de {kind === 'expense' ? 'gasto' : 'ganho'}</h2>
            <button type="button" className="aside" style={{ color: 'var(--accent-fg)' }} onClick={() => setEditCat({ kind })}>
              Adicionar
            </button>
          </div>
          <div className="list">
            {categories
              .filter((c) => c.kind === kind)
              .map((c) => (
                <button type="button" key={c.id} className="set-row" onClick={() => setEditCat(c)}>
                  <CatIcon cat={c} size={32} />
                  <span className="grow">{c.name}</span>
                  <span className="chev">
                    <Icon name="chev" size={18} />
                  </span>
                </button>
              ))}
          </div>
        </div>
      ))}

      <div className="section">
        <div className="section-head">
          <h2>Últimas notificações recebidas</h2>
        </div>
        <div className="list">
          {recent.length === 0 && <div className="empty small">Nenhuma ainda. Elas aparecem aqui depois que o atalho estiver configurado.</div>}
          {recent.map((n) => (
            <div key={n.id} className="set-row" style={{ alignItems: 'flex-start' }}>
              <span className="grow">
                <div className="small muted">
                  {n.app || 'App'} · {shortDateTime(n.received_at)} <span className={`badge ${STATUS[n.status].tone}`}>{STATUS[n.status].label}</span>
                </div>
                <div className="small" style={{ marginTop: 3 }}>
                  {n.title && <b>{n.title}: </b>}
                  {n.body}
                </div>
                {n.reason && n.status !== 'lido' && <div className="small muted">{n.reason}</div>}
              </span>
            </div>
          ))}
        </div>
      </div>

      <Exportar />

      <div className="section">
        <div className="list">
          <div className="set-row">
            <span className="grow">
              Conectada como
              <div className="sub">{email}</div>
            </span>
          </div>
          <div className="set-row">
            <span className="grow">
              Versão do app
              <div className="sub">publicada em {shortDateTime(BUILD_TIME)}</div>
            </span>
          </div>
          <button type="button" className="set-row" style={{ color: 'var(--danger)' }} onClick={() => supabase.auth.signOut()}>
            Sair
          </button>
        </div>
      </div>

      {editAcc && <AccountEditor account={editAcc === 'new' ? null : editAcc} onClose={() => setEditAcc(null)} />}
      {editCat && <CategoryEditor target={editCat} onClose={() => setEditCat(null)} />}
      {tester && <ParserTester onClose={() => setTester(false)} />}
    </>
  )
}

function AccountEditor({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const { bump } = useData()
  const [name, setName] = useState(account?.name ?? '')
  const [bank, setBank] = useState<Bank>(account?.bank ?? 'nubank')
  const [type, setType] = useState<AccountType>(account?.type ?? 'credito')
  const [last4, setLast4] = useState(account?.last4 ?? '')
  const [archived, setArchived] = useState(account?.archived ?? false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!name.trim()) return setError('Dê um nome.')
    if (last4 && !/^\d{4}$/.test(last4)) return setError('O final do cartão tem 4 números.')
    const row = { name: name.trim(), bank, type, last4: last4 || null, archived }
    const { error: e } = account ? await supabase.from('accounts').update(row).eq('id', account.id) : await supabase.from('accounts').insert(row)
    if (e) return setError(e.message.includes('accounts_user_last4') ? 'Já existe um cartão desse banco com esse final.' : e.message)
    bump()
    onClose()
  }

  async function remove() {
    if (!account || !window.confirm('Apagar esta conta? Os lançamentos continuam, só ficam sem conta.')) return
    const { error: e } = await supabase.from('accounts').delete().eq('id', account.id)
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  return (
    <Sheet title={account ? 'Conta ou cartão' : 'Nova conta'} onClose={onClose} action={{ label: 'Salvar', onClick: save }}>
      <label className="field" style={{ marginTop: 0 }}>
        <span className="label">Nome</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank crédito" />
      </label>
      <label className="field">
        <span className="label">Banco</span>
        <select className="input" value={bank} onChange={(e) => setBank(e.target.value as Bank)}>
          {(Object.keys(BANK_LABEL) as Bank[]).map((b) => (
            <option key={b} value={b}>
              {BANK_LABEL[b]}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span className="label">Tipo</span>
        <div className="segmented">
          {(Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]).map((t) => (
            <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>
              {ACCOUNT_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      {(type === 'credito' || type === 'debito') && (
        <label className="field">
          <span className="label">Final do cartão</span>
          <input className="input num" inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} placeholder="1234" />
        </label>
      )}
      {account && (
        <div className="toggle-row">
          <span>
            Arquivada
            <span className="sub">Some da lista ao lançar, mas o histórico fica</span>
          </span>
          <input type="checkbox" className="switch" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 22 }} onClick={save}>
        Salvar
      </button>
      {account && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={remove}>
          Apagar
        </button>
      )}
    </Sheet>
  )
}

function CategoryEditor({ target, onClose }: { target: Category | { kind: Kind }; onClose: () => void }) {
  const { bump } = useData()
  const existing = 'id' in target ? target : null
  const [name, setName] = useState(existing?.name ?? '')
  const [icon, setIcon] = useState(existing?.icon ?? '🏷️')
  const [color, setColor] = useState(existing?.color ? vivid(existing.color) : COLORS[0])
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!name.trim()) return setError('Dê um nome.')
    const row = { name: name.trim(), icon: icon.trim() || '•', color }
    const { error: e } = existing
      ? await supabase.from('categories').update(row).eq('id', existing.id)
      : await supabase.from('categories').insert({ ...row, kind: target.kind, position: 99 })
    if (e) return setError(e.code === '23505' ? 'Já existe uma categoria com esse nome.' : e.message)
    bump()
    onClose()
  }

  async function remove() {
    if (!existing || !window.confirm(`Apagar "${existing.name}"? Os lançamentos dela voltam para "a categorizar".`)) return
    const { error: e } = await supabase.from('categories').delete().eq('id', existing.id)
    if (e) return setError(e.message)
    bump()
    onClose()
  }

  return (
    <Sheet title={existing ? 'Categoria' : 'Nova categoria'} onClose={onClose} action={{ label: 'Salvar', onClick: save }}>
      <div className="row" style={{ justifyContent: 'center', padding: '6px 0 4px' }}>
        <CatIcon cat={{ id: '', name, kind: target.kind, icon, color, position: 0 }} size={64} />
      </div>
      <label className="field">
        <span className="label">Nome</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Emoji</span>
        <input className="input" value={icon} onChange={(e) => setIcon([...e.target.value].slice(-2).join(''))} />
      </label>
      <div className="field">
        <span className="label">Cor</span>
        <div className="swatches">
          {COLORS.map((c) => (
            <button type="button" key={c} className="swatch" style={{ background: c }} aria-pressed={color === c} aria-label={c} onClick={() => setColor(c)} />
          ))}
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <button type="button" className="btn primary" style={{ marginTop: 22 }} onClick={save}>
        Salvar
      </button>
      {existing && (
        <button type="button" className="btn danger" style={{ marginTop: 10 }} onClick={remove}>
          Apagar
        </button>
      )}
    </Sheet>
  )
}

function ParserTester({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('Compra no crédito aprovada')
  const [body, setBody] = useState('Compra de R$ 14,90 APROVADA em DL*helphbomaxcom para o cartão com final 7171.')
  const r = parseNotification({ title, body })

  return (
    <Sheet title="Testar notificação" onClose={onClose}>
      <p className="small muted" style={{ marginTop: 0 }}>
        Cole o texto de uma notificação para ver como o app lê. Nada é salvo.
      </p>
      <label className="field">
        <span className="label">Título</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Texto</span>
        <textarea className="input" value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
      </label>
      <div className="card" style={{ marginTop: 16, background: 'var(--surface-2)' }}>
        {r.status === 'parsed' ? (
          <>
            <span className="badge ok">lida</span> <span className="small muted">regra: {r.rule}</span>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 8 }} className="num">
              {r.tx.kind === 'income' ? '+' : r.tx.isRefund ? '+' : '−'}
              {money(r.tx.amount)}
            </div>
            <div className="small" style={{ marginTop: 6, display: 'grid', gap: 3 }}>
              <span>Tipo: {r.tx.kind === 'income' ? 'ganho' : r.tx.isRefund ? 'estorno' : 'gasto'}</span>
              <span>Loja: {r.tx.merchant ? `${prettyMerchant(r.tx.merchant)} (${r.tx.merchant})` : '—'}</span>
              <span>Categoria sugerida: {(r.tx.merchant && keywordCategory(r.tx.merchant)) || 'a categorizar'}</span>
              <span>Forma: {r.tx.method}</span>
              <span>Banco: {r.tx.bank ? BANK_LABEL[r.tx.bank] : '—'}</span>
              <span>Cartão: {r.tx.cardLast4 ? `final ${r.tx.cardLast4}` : '—'}</span>
              {r.tx.installments && (
                <span>
                  Parcelas: {r.tx.installments.count}x{r.tx.installments.perInstallment ? ` de ${money(r.tx.installments.perInstallment)}` : ' (valor dividido, fica a confirmar)'}
                </span>
              )}
            </div>
          </>
        ) : r.status === 'ignored' ? (
          <>
            <span className="badge">ignorada</span>
            <div className="small muted" style={{ marginTop: 6 }}>
              {r.reason}
            </div>
          </>
        ) : (
          <>
            <span className="badge warn">não reconhecida</span>
            <div className="small muted" style={{ marginTop: 6 }}>
              {r.reason}. Ela iria para a aba Revisar.
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}

const THEMES: Array<[ThemePref, string, 'auto' | 'sun' | 'moon']> = [
  ['auto', 'Automático', 'auto'],
  ['light', 'Claro', 'sun'],
  ['dark', 'Noturno', 'moon'],
]

/** Modo noturno: automático segue o iPhone. */
function Aparencia() {
  const pref = useThemePref()
  return (
    <div className="section">
      <div className="section-head">
        <h2>Aparência</h2>
      </div>
      <div className="segmented theme-pick">
        {THEMES.map(([id, label, icon]) => (
          <button key={id} type="button" aria-pressed={pref === id} onClick={() => setThemePref(id)}>
            <Icon name={icon} size={17} /> {label}
          </button>
        ))}
      </div>
      <p className="small muted" style={{ margin: '8px 4px 0' }}>
        {pref === 'auto' ? 'Escurece junto com o iPhone, quando ele entra no modo escuro.' : 'Fica assim mesmo quando o iPhone muda de modo.'}
      </p>
    </div>
  )
}

const PERIODOS: Array<[Periodo, string]> = [
  ['mes', 'Este mês'],
  ['ano', 'Este ano'],
  ['tudo', 'Tudo'],
]

/** Baixar os lançamentos numa planilha (abre no Excel e no Google Planilhas). */
function Exportar() {
  const { catById, accounts } = useData()
  const toast = useToast()
  const [periodo, setPeriodo] = useState<Periodo>('ano')
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      const { count } = await exportar(periodo, catById, accounts)
      toast(count === 0 ? 'Nenhum lançamento nesse período' : `Planilha com ${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`)
    } catch (e) {
      toast(`Não consegui gerar: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="section">
      <div className="section-head">
        <h2>Planilha</h2>
      </div>
      <div className="card">
        <p style={{ margin: '0 0 12px' }}>Baixe seus lançamentos num arquivo que abre no Excel e no Google Planilhas. Serve de cópia de segurança e ajuda no imposto de renda.</p>
        <div className="segmented" style={{ marginBottom: 12 }}>
          {PERIODOS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={periodo === id} onClick={() => setPeriodo(id)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="btn primary" disabled={busy} onClick={go} style={{ width: '100%' }}>
          <Icon name="download" size={18} /> {busy ? 'Gerando…' : 'Baixar planilha'}
        </button>
      </div>
    </div>
  )
}
