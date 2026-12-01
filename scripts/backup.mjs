// Backup dos dados do app: exporta todas as tabelas, junta o código do app
// e grava um .7z trancado com senha (AES-256) na pasta do Google Drive.
//
// Lê do ambiente: SUPABASE_ACCESS_TOKEN, BACKUP_PASSWORD
// Opcional: BACKUP_DIR (padrão G:\Meu Drive\Backups Finanças), BACKUP_KEEP (padrão 12)

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const API = 'https://api.supabase.com/v1'
const DEST = process.env.BACKUP_DIR || 'G:\\Meu Drive\\Backups Finanças'
const KEEP = Number(process.env.BACKUP_KEEP) || 12
const SEVEN_ZIP = ['C:\\Program Files\\7-Zip\\7z.exe', 'C:\\ProgramData\\chocolatey\\bin\\7z.exe'].find(existsSync) ?? '7z'

// Tudo o que é seu. Fica de fora só app_secrets (chaves internas do servidor).
const TABLES = [
  'categories', 'accounts', 'transactions', 'merchant_rules', 'notifications', 'ingest_tokens',
  'budgets', 'recurring', 'goals', 'goal_entries', 'user_settings', 'pluggy_items', 'reserves',
]

const token = process.env.SUPABASE_ACCESS_TOKEN?.trim()
const password = process.env.BACKUP_PASSWORD
if (!token) fail('Falta SUPABASE_ACCESS_TOKEN')
if (!password) fail('Falta a senha do backup')
const ref = readFileSync(join(ROOT, 'supabase', '.project-ref'), 'utf8').trim()

function fail(msg) {
  console.error(`ERRO: ${msg}`)
  process.exit(1)
}

async function sql(query) {
  const res = await fetch(`${API}/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

async function main() {
  if (!existsSync(dirname(DEST))) fail(`Não achei ${dirname(DEST)}. O Google Drive para computador está aberto?`)
  mkdirSync(DEST, { recursive: true })

  const stamp = new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD
  const work = mkdtempSync(join(tmpdir(), 'financas-backup-'))
  try {
    const data = join(work, 'dados')
    mkdirSync(data)
    const counts = {}
    for (const t of TABLES) {
      const [row] = await sql(`select coalesce(json_agg(x), '[]'::json) as rows from public.${t} x`)
      const rows = row?.rows ?? []
      counts[t] = rows.length
      writeFileSync(join(data, `${t}.json`), JSON.stringify(rows, null, 1))
    }

    // Planilha simples dos lançamentos (abre no Excel / Google Planilhas)
    const lanc = await sql(`
      select to_char(t.occurred_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') as data,
             t.description as descricao,
             case when t.kind = 'expense' then 'gasto' else 'ganho' end as tipo,
             replace(t.amount::text, '.', ',') as valor,
             c.name as categoria, a.name as conta, t.method as forma,
             case when t.installment_total is not null then t.installment_number || '/' || t.installment_total end as parcela,
             t.source as origem, t.notes as observacao
      from public.transactions t
      left join public.categories c on c.id = t.category_id
      left join public.accounts a on a.id = t.account_id
      order by t.occurred_at desc`)
    const cols = ['data', 'descricao', 'tipo', 'valor', 'categoria', 'conta', 'forma', 'parcela', 'origem', 'observacao']
    const csv = [cols.join(';'), ...lanc.map((r) => cols.map((c) => csvCell(r[c])).join(';'))].join('\r\n')
    writeFileSync(join(work, 'lancamentos.csv'), '\uFEFF' + csv)

    // Código do app (para reconstruir tudo mesmo se o computador quebrar)
    const bundle = spawnSync('git', ['bundle', 'create', join(work, 'codigo-do-app.bundle'), '--all'], { cwd: ROOT, encoding: 'utf8' })
    if (bundle.status !== 0) console.warn(`Aviso: não consegui copiar o código (${bundle.stderr?.trim()})`)

    writeFileSync(
      join(work, 'LEIA-ME.txt'),
      [
        `Backup do app Finanças, feito em ${new Date().toLocaleString('pt-BR')}.`,
        '',
        'lancamentos.csv      todos os lançamentos, abre no Excel ou no Google Planilhas',
        'dados\\*.json         cada tabela do banco de dados, completa',
        'codigo-do-app.bundle o código do app (git clone codigo-do-app.bundle financas)',
        '',
        'Linhas por tabela:',
        ...Object.entries(counts).map(([t, n]) => `  ${t}: ${n}`),
      ].join('\r\n'),
    )

    const target = join(DEST, `financas-${stamp}.7z`)
    rmSync(target, { force: true })
    const z = spawnSync(SEVEN_ZIP, ['a', '-t7z', '-mx=9', '-mhe=on', `-p${password}`, target, '.\\*'], { cwd: work, encoding: 'utf8' })
    if (z.status !== 0) throw new Error(`7-Zip falhou: ${(z.stderr || z.stdout).slice(-300)}`)

    // Guarda só os últimos KEEP
    const old = readdirSync(DEST).filter((f) => /^financas-\d{4}-\d{2}-\d{2}\.7z$/.test(f)).sort().reverse().slice(KEEP)
    for (const f of old) rmSync(join(DEST, f))

    writeFileSync(
      join(DEST, 'COMO ABRIR.txt'),
      [
        'Backups do app Finanças, um por semana (ficam os últimos ' + KEEP + ').',
        '',
        'Cada arquivo .7z é trancado com a senha que você escolheu.',
        'Para abrir: no Windows use o 7-Zip (7-zip.org); no Mac, o Keka ou o The Unarchiver;',
        'no iPhone, o app Arquivos não abre .7z com senha: use um app como o "iZip".',
        '',
        'Dentro tem a planilha lancamentos.csv, os dados completos e o código do app.',
      ].join('\r\n'),
    )

    const kb = Math.round(statSync(target).size / 1024)
    const total = Object.values(counts).reduce((s, n) => s + n, 0)
    console.log(`OK. Backup salvo: ${target} (${kb} KB, ${counts.transactions} lançamentos, ${total} linhas no total).`)
    if (old.length) console.log(`Apaguei ${old.length} backup(s) antigo(s).`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

main().catch((e) => fail(e.message))
