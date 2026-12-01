// Modo demonstração (VITE_DEMO=1): imita o Supabase em memória para ver as telas sem servidor.
// Não entra no app publicado.

type Row = Record<string, unknown>
const uid = 'demo-user'
const id = () => crypto.randomUUID()

const db: Record<string, Row[]> = {
  categories: [],
  accounts: [],
  transactions: [],
  merchant_rules: [],
  notifications: [],
  ingest_tokens: [],
}

const CATS: Array<[string, string, string, string]> = [
  ['Alimentação', 'expense', '🍽️', '#e0735f'],
  ['Mercado', 'expense', '🛒', '#6fbf8e'],
  ['Transporte', 'expense', '🚗', '#5d9bd5'],
  ['Assinaturas', 'expense', '📺', '#a57fc0'],
  ['Compras', 'expense', '🛍️', '#d77fa6'],
  ['Casa', 'expense', '🏠', '#5fa8a0'],
  ['Saúde', 'expense', '💊', '#e58c8c'],
  ['Lazer', 'expense', '🎮', '#e8a23e'],
  ['Outros', 'expense', '📦', '#a89a8a'],
  ['Salário', 'income', '💼', '#6fbf8e'],
  ['Pix e transferências', 'income', '↙️', '#5d9bd5'],
]
CATS.forEach(([name, kind, icon, color], i) => db.categories.push({ id: `c${i}`, user_id: uid, name, kind, icon, color, position: i }))
const cat = (n: string) => db.categories.find((c) => c.name === n)!.id
db.accounts.push(
  { id: 'a1', user_id: uid, name: 'Inter crédito •4242', bank: 'inter', type: 'credito', last4: '4242', archived: false, created_at: '2026-11-01' },
  { id: 'a2', user_id: uid, name: 'Nubank crédito •7171', bank: 'nubank', type: 'credito', last4: '7171', archived: false, created_at: '2026-11-02' },
)
const now = new Date()
const at = (daysAgo: number, h = 12) => {
  const d = new Date(now)
  d.setDate(d.getDate() - daysAgo)
  d.setHours(h, 10)
  return d.toISOString()
}
const tx = (o: Row) =>
  db.transactions.push({
    id: id(), user_id: uid, merchant_raw: null, merchant_key: null, method: 'credito', source: 'notificacao', status: 'confirmado', ignored: false,
    installment_number: null, installment_total: null, installment_group: null, notes: null, external_id: null, ...o,
  })
tx({ kind: 'expense', amount: 135, description: 'Dublin Sushi', merchant_raw: 'DUBLIN SUSHI', merchant_key: 'DUBLIN SUSHI', category_id: cat('Alimentação'), account_id: 'a1', occurred_at: at(1, 20) })
tx({ kind: 'expense', amount: 14.9, description: 'Helphbomaxcom', merchant_raw: 'DL*helphbomaxcom', merchant_key: 'DL HELPHBOMAXCOM', category_id: cat('Assinaturas'), account_id: 'a2', occurred_at: at(1, 16) })
tx({ kind: 'expense', amount: 42.5, description: 'Posto Shell', merchant_raw: 'POSTO SHELL', merchant_key: 'POSTO SHELL', category_id: cat('Transporte'), account_id: 'a2', occurred_at: at(0, 9) })
tx({ kind: 'expense', amount: 312.4, description: 'Supermercado Bh', category_id: cat('Mercado'), account_id: 'a1', occurred_at: at(3, 18) })
tx({ kind: 'expense', amount: 60, description: 'Maria Silva', merchant_raw: 'MARIA SILVA', merchant_key: 'MARIA SILVA', category_id: null, account_id: null, method: 'pix', occurred_at: at(2, 11) })
tx({ kind: 'income', amount: 5200, description: 'Salário', category_id: cat('Salário'), account_id: null, method: 'transferencia', source: 'manual', occurred_at: at(5, 8) })
const g = id()
;[1, 2, 3].forEach((n) => {
  const d = new Date(now)
  d.setMonth(d.getMonth() + n - 1)
  tx({ kind: 'expense', amount: 200, description: 'Loja P', merchant_key: 'LOJA P', category_id: cat('Compras'), account_id: 'a2', occurred_at: d.toISOString(), installment_number: n, installment_total: 3, installment_group: g, status: 'a_confirmar' })
})
const prev = new Date(now)
prev.setMonth(prev.getMonth() - 1)
tx({ kind: 'expense', amount: 980, description: 'Mês passado', category_id: cat('Casa'), account_id: null, occurred_at: prev.toISOString() })
// Histórico para Fixos e Evolução
for (let m = 1; m <= 5; m++) {
  const d = new Date(now.getFullYear(), now.getMonth() - m, 6, 10)
  tx({ kind: 'expense', amount: 39.9, description: 'Netflix', merchant_key: 'NETFLIX', category_id: cat('Assinaturas'), account_id: 'a2', occurred_at: d.toISOString() })
  tx({ kind: 'expense', amount: 400 + m * 37, description: 'Supermercado', merchant_key: 'SUPER ' + m, category_id: cat('Mercado'), account_id: 'a1', occurred_at: new Date(now.getFullYear(), now.getMonth() - m, 15).toISOString() })
  tx({ kind: 'income', amount: 5200, description: 'Salário', category_id: cat('Salário'), account_id: null, source: 'manual', occurred_at: new Date(now.getFullYear(), now.getMonth() - m, 5).toISOString() })
}
// Salário (MEI) e Unimed todo dia 27 na conta do Mercado Pago: viram fixos detectados
for (let m = 1; m <= 2; m++) {
  const d27 = new Date(now.getFullYear(), now.getMonth() - m, 27, 9).toISOString()
  tx({ kind: 'income', amount: 3400, description: 'Salário (MEI)', merchant_key: 'MEI', category_id: cat('Salário'), account_id: 'a9', method: 'pix', source: 'openfinance', occurred_at: d27 })
  tx({ kind: 'expense', amount: 612.4, description: 'Unimed', merchant_key: 'UNIMED', category_id: cat('Saúde'), account_id: 'a9', method: 'boleto', source: 'openfinance', occurred_at: d27 })
}
db.recurring = []
// HBO Max cobrou duas vezes este mês; Spotify ficou mais caro
tx({ kind: 'expense', amount: 22.45, description: 'HBO Max', merchant_key: 'DL HELPHBOMAXCOM', category_id: cat('Assinaturas'), account_id: 'a2', occurred_at: at(2, 10) })
tx({ kind: 'expense', amount: 12.9, description: 'Spotify', merchant_key: 'SPOTIFY', category_id: cat('Assinaturas'), account_id: 'a2', occurred_at: new Date(now.getFullYear(), now.getMonth() - 1, 6, 9).toISOString() })
tx({ kind: 'expense', amount: 14.9, description: 'Spotify', merchant_key: 'SPOTIFY', category_id: cat('Assinaturas'), account_id: 'a2', occurred_at: new Date(now.getFullYear(), now.getMonth(), 6, 9).toISOString() })
// Cofrinhos do Mercado Pago
db.reserves = [
  { id: 'r1', user_id: uid, account_id: 'a9', external_id: 'v1', name: 'Cofrinho da viagem', amount: 5200, updated_at: now.toISOString() },
  { id: 'r2', user_id: uid, account_id: 'a9', external_id: 'f1', name: 'Férias', amount: 0, updated_at: now.toISOString() },
  { id: 'r3', user_id: uid, account_id: 'a9', external_id: 'e1', name: 'Emergências', amount: 0, updated_at: now.toISOString() },
]
db.budgets = [
  { id: 'b1', user_id: uid, category_id: cat('Alimentação'), amount: 160 },
  { id: 'b2', user_id: uid, category_id: cat('Mercado'), amount: 600 },
]
db.goals = [
  { id: 'g1', user_id: uid, name: 'Viagem', icon: '✈️', target: 5000, deadline: `${now.getFullYear() + 1}-06-30`, archived: false, created_at: now.toISOString(), reserve_id: null },
  { id: 'g2', user_id: uid, name: 'Viagem', icon: '✈️', target: 10000, deadline: null, archived: false, created_at: now.toISOString(), reserve_id: 'r1' },
]
db.goal_entries = [{ id: 'ge1', user_id: uid, goal_id: 'g1', amount: 1200 }]
Object.assign(db.accounts[0], { closing_day: 8, due_day: 15, credit_limit: 4510, available_limit: 3427.01 })
db.accounts[1].closing_day = 3
db.accounts[1].due_day = 10
Object.assign(db.accounts[1], { credit_limit: 8350, available_limit: 7537.25, bill_total: 812.75, bill_due: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 4).toISOString().slice(0, 10), bill_paid: false })
db.accounts.push({ id: 'a9', user_id: uid, name: 'Mercado Pago conta', bank: 'mercadopago', type: 'conta', last4: null, archived: false, created_at: now.toISOString(), balance: 1250, reserved: 5200, balance_updated_at: now.toISOString() })
db.notifications.push(
  { id: id(), user_id: uid, app: 'Mercado Pago', title: 'Pagamento aprovado', body: 'Você pagou R$ 23,90 para LOJA XYZ via QR.', received_at: at(0, 10), status: 'nao_reconhecido', reason: 'formato desconhecido', rule: null, transaction_id: null },
  { id: id(), user_id: uid, app: 'Inter', title: 'Compra no crédito', body: 'Olá, Ana. Você acaba de comprar R$ 135,00 em DUBLIN SUSHI. A compra foi no crédito nacional, com o cartão final 4242.', received_at: at(1, 20), status: 'lido', reason: null, rule: 'inter-compra', transaction_id: null },
)

type Filter = (r: Row) => boolean

class Query implements PromiseLike<{ data: unknown; error: null; count?: number }> {
  private filters: Filter[] = []
  private orders: Array<[string, boolean]> = []
  private lim = Infinity
  private skip = 0
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
  private payload: Row | Row[] | null = null
  private one: 'one' | 'maybe' | null = null
  private head = false
  private returning = false
  private table: string
  constructor(table: string) {
    this.table = table
  }

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op !== 'select') this.returning = true
    if (opts?.head) this.head = true
    return this
  }
  insert(p: Row | Row[]) {
    this.op = 'insert'
    this.payload = p
    return this
  }
  upsert(p: Row) {
    this.op = 'upsert'
    this.payload = p
    return this
  }
  update(p: Row) {
    this.op = 'update'
    this.payload = p
    return this
  }
  delete() {
    this.op = 'delete'
    return this
  }
  eq(k: string, v: unknown) {
    this.filters.push((r) => r[k] === v)
    return this
  }
  not(k: string, op: string, v: unknown) {
    this.filters.push((r) => (op === 'is' ? (r[k] ?? null) !== v : r[k] !== v))
    return this
  }
  is(k: string, v: unknown) {
    this.filters.push((r) => (r[k] ?? null) === v)
    return this
  }
  in(k: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[k]))
    return this
  }
  gte(k: string, v: string) {
    this.filters.push((r) => String(r[k]) >= v)
    return this
  }
  lt(k: string, v: string) {
    this.filters.push((r) => String(r[k]) < v)
    return this
  }
  order(k: string, o?: { ascending?: boolean }) {
    this.orders.push([k, o?.ascending !== false])
    return this
  }
  limit(n: number) {
    this.lim = n
    return this
  }
  range(a: number, b: number) {
    this.skip = a
    this.lim = b - a + 1
    return this
  }
  maybeSingle() {
    this.one = 'maybe'
    return this
  }
  singleRow() {
    this.one = 'one'
    return this
  }

  private run() {
    const rows = db[this.table] ?? (db[this.table] = [])
    const match = rows.filter((r) => this.filters.every((f) => f(r)))
    let out: Row[] = match
    if (this.op === 'insert' || this.op === 'upsert') {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload!]).map((p) => {
        if (this.op === 'upsert') {
          const ex = rows.find((r) => r.merchant_key === p.merchant_key)
          if (ex) return Object.assign(ex, p)
        }
        const row = { id: id(), user_id: uid, created_at: new Date().toISOString(), received_at: new Date().toISOString(), archived: false, ...p }
        rows.push(row)
        return row
      })
      out = list
    } else if (this.op === 'update') {
      match.forEach((r) => Object.assign(r, this.payload))
    } else if (this.op === 'delete') {
      db[this.table] = rows.filter((r) => !match.includes(r))
    } else {
      out = [...match]
      for (const [k, asc] of [...this.orders].reverse()) out.sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : String(a[k]) > String(b[k]) ? 1 : 0) * (asc ? 1 : -1))
      out = out.slice(this.skip, this.skip + this.lim)
    }
    const data = this.one ? (out[0] ?? null) : this.op === 'select' || this.returning ? out.map((r) => ({ ...r })) : null
    return { data: this.head ? null : data, error: null, count: out.length }
  }

  then<A, B>(ok?: ((v: { data: unknown; error: null; count?: number }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve(this.run()).then(ok, bad)
  }
}

export function createDemoClient() {
  const session = { user: { id: uid, email: 'demo@exemplo.com' } }
  return {
    from: (t: string) => {
      const q = new Query(t)
      // supabase-js usa .single(); aqui o nome muda para não colidir com a propriedade interna.
      return Object.assign(q, { single: () => q.singleRow() })
    },
    functions: {
      invoke: async (_name: string, opts?: { body?: { action?: string } }) => {
        // Retrospectiva de exemplo (com os números de novembro)
        if (opts?.body?.action === 'retro')
          return {
            data: {
              ok: true,
              stats: {
                month: '2026-11', label: 'novembro de 2026', income: 5575.9, expense: 2822.01, saved: 2753.89, prevExpense: 5895.5, prevLabel: 'outubro de 2026',
                categories: [{ name: 'Saúde', amount: 799.25, pct: 28 }, { name: 'A categorizar', amount: 594.02, pct: 21 }, { name: 'Lazer', amount: 345, pct: 12 }, { name: 'Transporte', amount: 286.13, pct: 10 }, { name: 'Compras', amount: 276.93, pct: 10 }],
                biggest: { description: 'Unimed', amount: 612.4, day: 27 }, merchants: [], subscriptions: { monthly: 209.14, yearly: 2510 }, noSpendDays: 13, days: 30,
              },
              ai: { titulo: 'Novembro foi leve no bolso e cheio de economia', curiosidades: ['Você gastou 52% a menos que em outubro.', 'Foram 4 corridas de Uber, somando R$ 114,74.', 'Saúde foi a maior categoria: R$ 799,25.'], dica: 'Guarde R$ 2.000 logo no começo do mês, como em novembro.' },
            },
            error: null,
          }
        if (opts?.body?.action === 'flights-places')
          return {
            data: {
              ok: true,
              places: [
                { code: 'SAO', name: 'São Paulo', label: 'São Paulo (todos os aeroportos)', airports: 'GRU,CGH,VCP' },
                { code: 'GRU', name: 'São Paulo', label: 'Guarulhos (GRU), São Paulo', airports: 'GRU' },
              ],
            },
            error: null,
          }
        if (opts?.body?.action === 'products-search')
          return {
            data: {
              ok: true,
              note: null,
              offers: [
                { title: 'Playstation 5 Slim Digital Edition', store: 'LG Importados', price: 4511.62, url: null, source: 'google' },
                { title: 'Console Sony PlayStation 5 Edição Digital Slim', store: 'Kabum!', price: 4370.07, url: null, source: 'kabum', pix: true },
                { title: 'Sony PlayStation 5 Slim 1TB cor branco', store: 'Mercado Livre', price: 4590.9, url: null, source: 'google' },
                { title: 'PlayStation 5 Slim Disk 1TB 1 Controle Branco Sony', store: 'Amazon', price: 4859.02, url: null, source: 'google' },
              ],
            },
            error: null,
          }
        if (opts?.body?.action === 'products-check') return { data: { ok: true, best: (db.product_watches[0] as { best: unknown }).best, error: null }, error: null }
        if (opts?.body?.action === 'hotels-check') return { data: { ok: true, best: (db.hotel_watches[0] as { best: unknown }).best, error: null }, error: null }
        if (opts?.body?.action === 'flights-check') return { data: { ok: true, best: (db.flight_watches[0] as { best: unknown }).best, error: null }, error: null }
        if (opts?.body?.action === 'estimate-plan')
          return {
            data: {
              ok: true,
              estimate: {
                itens: [
                  { nome: 'Passagem', valor: 1150, como_calculei: 'ida e volta São Paulo–Salvador em março, preço médio' },
                  { nome: 'Hospedagem', valor: 1100, como_calculei: '5 noites × R$ 220 em pousada simples' },
                  { nome: 'Alimentação', valor: 750, como_calculei: '5 dias × R$ 150' },
                  { nome: 'Transporte no local', valor: 250, como_calculei: 'aplicativo e ônibus' },
                ],
                observacao: 'Supus 1 pessoa, 5 dias, saindo de São Paulo. Março é depois do Carnaval: costuma ser mais barato.',
              },
            },
            error: null,
          }
        return { data: { ok: true, created: 0, results: [] }, error: null }
      },
    },
    rpc: async (name: string) => (name === 'rotate_ingest_token' ? { data: 'demo-token-' + id().slice(0, 8), error: null } : { data: null, error: null }),
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
  }
}

// Gasto futuro de exemplo: viagem daqui a 3 meses, passagem já paga, ligada ao cofrinho
db.planned_expenses = [
  {
    id: 'p1', user_id: uid, name: 'Viagem para Salvador', icon: '✈️',
    month: `${new Date(now.getFullYear(), now.getMonth() + 3, 1).getFullYear()}-${String(new Date(now.getFullYear(), now.getMonth() + 3, 1).getMonth() + 1).padStart(2, '0')}-01`,
    items: [
      { nome: 'Passagem', valor: 1200, pago: true },
      { nome: 'Hospedagem', valor: 1000, pago: false },
      { nome: 'Alimentação', valor: 800, pago: false },
    ],
    reserve_id: null, notes: '5 dias, saindo de São Paulo', done: false, created_at: now.toISOString(),
  },
]

// Monitor de passagens da viagem de exemplo, com 10 dias de histórico
{
  const m = (db.planned_expenses[0] as { month: string }).month.slice(0, 7)
  const d = (n: number) => `${m}-${String(n).padStart(2, '0')}`
  const best = { depart: d(10), ret: d(15), price: 980, source: 'google', url: 'https://www.google.com/travel/flights', airline: 'GOL' }
  db.flight_watches = [
    {
      id: 'w1', user_id: uid, plan_id: 'p1', origin: 'SAO', origin_name: 'São Paulo', origin_airports: 'GRU,CGH,VCP', destination: 'SSA', destination_name: 'Salvador', destination_airports: 'SSA',
      depart_from: d(5), depart_to: d(20), nights: 5, adults: 1, target_price: 900, best,
      top: [best, { ...best, depart: d(12), ret: d(17), price: 1020, source: 'aviasales' }, { ...best, depart: d(6), ret: d(11), price: 1060 }, { ...best, depart: d(18), ret: d(23), price: 1110 }],
      active: true, last_checked_at: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 1).toISOString(), last_error: null,
    },
  ]
  const hist = [1180, 1150, 1160, 1120, 1090, 1095, 1040, 1010, 1010, 980]
  db.flight_prices = hist.map((price, i) => ({ watch_id: 'w1', user_id: uid, day: new Date(now.getFullYear(), now.getMonth(), now.getDate() - (hist.length - 1 - i)).toISOString().slice(0, 10), price }))
}

// Monitor de hospedagem da viagem de exemplo
{
  const w = db.flight_watches[0] as { best: { depart: string; ret: string } }
  const top = [
    { name: 'Pousada Mar Azul', rating: 4.3, reviews: 1240, total: 1131, perNight: 226, url: 'https://www.google.com/travel/hotels' },
    { name: 'Hotel Farol da Barra', rating: 4.1, reviews: 2865, total: 1290, perNight: 258, url: 'https://www.google.com/travel/hotels' },
    { name: 'Rio Vermelho Suites', rating: 4.6, reviews: 636, total: 1480, perNight: 296, url: 'https://www.google.com/travel/hotels' },
  ]
  db.hotel_watches = [
    {
      id: 'h1', user_id: uid, plan_id: 'p1', place: 'Salvador', min_rating: 4, max_per_night: null, check_in: w.best.depart, check_out: w.best.ret,
      best: top[0], top, active: true, last_checked_at: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 2).toISOString(), last_error: null, note: null,
    },
  ]
  const hist = [1290, 1250, 1250, 1210, 1180, 1131]
  db.hotel_prices = hist.map((price, i) => ({ watch_id: 'h1', user_id: uid, day: new Date(now.getFullYear(), now.getMonth(), now.getDate() - (hist.length - 1 - i)).toISOString().slice(0, 10), price }))
}

// Monitor de produto: um PS5 planejado
{
  const m = new Date(now.getFullYear(), now.getMonth() + 4, 1)
  db.planned_expenses.push({ id: 'p9', user_id: uid, name: 'PS5', icon: '🎮', month: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`, items: [{ nome: 'PS5', valor: 4590.9, pago: false }], reserve_id: null, notes: null, done: false, created_at: now.toISOString() })
  const top = [
    { title: 'Sony PlayStation 5 Slim 1TB cor branco', store: 'Mercado Livre', price: 4590.9, url: 'https://www.mercadolivre.com.br', source: 'google' },
    { title: 'PlayStation 5 Slim Disk 1TB 1 Controle Branco Sony', store: 'Amazon', price: 4859.02, url: 'https://www.amazon.com.br', source: 'google' },
    { title: 'Console PlayStation 5 Slim com leitor de disco', store: 'Kabum!', price: 4899.9, url: 'https://www.kabum.com.br', source: 'kabum', pix: true },
  ]
  db.product_watches = [
    {
      id: 'pw1', user_id: uid, plan_id: 'p9', query: 'playstation 5 slim', ref_title: 'Sony PlayStation 5 Slim 1TB cor branco', ref_price: 4590.9, stores: [], target_price: 4300,
      best: top[0], top, active: true, last_checked_at: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 3).toISOString(), last_error: null, note: null,
    },
  ]
  const hist = [4899, 4899, 4799, 4790, 4690, 4690, 4590.9]
  db.product_prices = hist.map((price, i) => ({ watch_id: 'pw1', user_id: uid, day: new Date(now.getFullYear(), now.getMonth(), now.getDate() - (hist.length - 1 - i)).toISOString().slice(0, 10), price }))
}
