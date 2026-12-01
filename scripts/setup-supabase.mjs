// Cria (ou reaproveita) o projeto "financas" no Supabase, aplica o banco,
// publica a função do atalho, cria seu login e fecha o cadastro para mais ninguém.
//
// Lê do ambiente: SUPABASE_ACCESS_TOKEN, APP_EMAIL, APP_PASSWORD (primeira vez)
// Opcionais: APP_NOME, PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, ANTHROPIC_API_KEY, APP_SITE_URL, TRAVELPAYOUTS_TOKEN, SERPAPI_KEY
// Grava: .env.local (endereço e chave pública) e supabase/.project-ref

import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const API = 'https://api.supabase.com/v1'
const NAME = 'financas'
const REGION = 'sa-east-1' // São Paulo

const token = process.env.SUPABASE_ACCESS_TOKEN?.trim()
const email = process.env.APP_EMAIL?.trim()
const password = process.env.APP_PASSWORD
if (!token) fail('Falta SUPABASE_ACCESS_TOKEN')

function fail(msg) {
  console.error(`ERRO: ${msg}`)
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`)
  return data
}

async function sql(ref, query) {
  return api('POST', `/projects/${ref}/database/query`, { query })
}

async function main() {
  // 1. Projeto
  const refFile = join(ROOT, 'supabase', '.project-ref')
  const projects = await api('GET', '/projects')
  let project =
    (existsSync(refFile) && projects.find((p) => p.ref === readFileSync(refFile, 'utf8').trim())) ||
    projects.find((p) => p.name === NAME)

  if (!project) {
    const orgs = await api('GET', '/organizations')
    if (!orgs.length) fail('Sua conta Supabase não tem organização. Crie uma em supabase.com/dashboard e rode de novo.')
    console.log(`Criando o projeto "${NAME}" em São Paulo (organização ${orgs[0].name})…`)
    project = await api('POST', '/projects', {
      name: NAME,
      organization_slug: orgs[0].slug,
      db_pass: randomBytes(24).toString('base64url'),
      region_selection: { type: 'specific', code: REGION },
    })
  } else {
    console.log(`Usando o projeto existente "${project.name}" (${project.ref}).`)
  }
  const ref = project.ref
  writeFileSync(refFile, ref)

  // 2. Espera ficar pronto
  process.stdout.write('Esperando o projeto ficar pronto')
  for (let i = 0; i < 90; i++) {
    const p = await api('GET', `/projects/${ref}`)
    if (p.status === 'ACTIVE_HEALTHY') break
    if (['INIT_FAILED', 'REMOVED', 'PAUSING', 'INACTIVE'].includes(p.status)) fail(`Projeto em estado ${p.status}. Abra o painel do Supabase para ver.`)
    process.stdout.write('.')
    await sleep(5000)
  }
  for (let i = 0; i < 30; i++) {
    try {
      const h = await api('GET', `/projects/${ref}/health?services=db,auth,rest`)
      if (h.every((s) => s.healthy || s.status === 'ACTIVE_HEALTHY')) break
    } catch {
      /* ainda subindo */
    }
    process.stdout.write('.')
    await sleep(5000)
  }
  console.log(' pronto.')

  // 3. Banco de dados (migrações em ordem; cada uma uma vez só)
  await sql(ref, `create table if not exists public._app_migrations (name text primary key, applied_at timestamptz default now());
    alter table public._app_migrations enable row level security;`)
  const applied = new Set((await sql(ref, 'select name from public._app_migrations')).map((r) => r.name))
  const dir = join(ROOT, 'supabase', 'migrations')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (applied.has(file)) continue
    console.log(`Aplicando ${file}…`)
    const body = readFileSync(join(dir, file), 'utf8')
    await sql(ref, `begin;\n${body}\ninsert into public._app_migrations(name) values ('${file.replace(/'/g, "''")}');\ncommit;`)
  }
  console.log('Banco de dados em dia.')

  // 4. Chaves
  const keys = await api('GET', `/projects/${ref}/api-keys?reveal=true`)
  const publishable = keys.find((k) => k.type === 'publishable')?.api_key ?? keys.find((k) => k.name === 'anon')?.api_key
  const secret = keys.find((k) => k.type === 'secret')?.api_key ?? keys.find((k) => k.name === 'service_role')?.api_key
  if (!publishable || !secret) fail('Não encontrei as chaves do projeto.')
  const url = `https://${ref}.supabase.co`
  const envFile = join(ROOT, '.env.local')
  const oldNome = existsSync(envFile) ? (/^VITE_NOME=(.*)$/m.exec(readFileSync(envFile, 'utf8'))?.[1] ?? '') : ''
  const nome = process.env.APP_NOME?.trim() || oldNome
  writeFileSync(envFile, `VITE_SUPABASE_URL=${url}\nVITE_SUPABASE_ANON_KEY=${publishable}\n${nome ? `VITE_NOME=${nome}\n` : ''}`)
  console.log('Arquivo .env.local gravado (endereço e chave pública).')

  // 5. Login: cria o seu usuário e fecha o cadastro
  if (email && password) {
    const headers = { apikey: secret, 'Content-Type': 'application/json' }
    if (!secret.startsWith('sb_')) headers.Authorization = `Bearer ${secret}`
    const res = await fetch(`${url}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, password, email_confirm: true }),
    })
    if (res.ok) console.log('Seu login foi criado.')
    else {
      const t = await res.text()
      if (/already|exists|registered/i.test(t)) console.log('Seu login já existia; mantive a senha anterior.')
      else fail(`Não consegui criar o login: ${res.status} ${t}`)
    }
  }
  const authPatch = { disable_signup: true }
  if (process.env.APP_SITE_URL) authPatch.site_url = process.env.APP_SITE_URL
  await api('PATCH', `/projects/${ref}/config/auth`, authPatch)
  console.log('Cadastro de novas contas desligado: só você entra.')

  // 6. Open Finance: credenciais da Pluggy (opcional) e atualização automática
  const pluggyId = process.env.PLUGGY_CLIENT_ID?.trim()
  const pluggySecret = process.env.PLUGGY_CLIENT_SECRET?.trim()
  if (pluggyId && pluggySecret) {
    const auth = await fetch('https://api.pluggy.ai/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: pluggyId, clientSecret: pluggySecret }),
    })
    if (!auth.ok) fail(`A Pluggy recusou o Client ID/Secret (${auth.status}). Confira se copiou os dois da mesma aplicação.`)
    await api('POST', `/projects/${ref}/secrets`, [
      { name: 'PLUGGY_CLIENT_ID', value: pluggyId },
      { name: 'PLUGGY_CLIENT_SECRET', value: pluggySecret },
    ])
    console.log('Credenciais da Pluggy conferidas e guardadas no servidor.')
  }
  // Endereço do app (usado como contato nos avisos do iPhone): o da última publicação na Vercel
  const urlFile = join(ROOT, '.vercel-url')
  const appUrl = process.env.APP_SITE_URL?.trim() || (existsSync(urlFile) ? readFileSync(urlFile, 'utf8').trim() : '')
  if (appUrl) await api('POST', `/projects/${ref}/secrets`, [{ name: 'APP_URL', value: appUrl }])

  // Monitor de passagens (opcional): Travelpayouts (calendário de preços) e SerpApi (Google Flights)
  const flightSecrets = [
    ['TRAVELPAYOUTS_TOKEN', process.env.TRAVELPAYOUTS_TOKEN?.trim()],
    ['SERPAPI_KEY', process.env.SERPAPI_KEY?.trim()],
  ].filter(([, v]) => v)
  if (flightSecrets.length) {
    await api('POST', `/projects/${ref}/secrets`, flightSecrets.map(([name, value]) => ({ name, value })))
    console.log(`Chaves do monitor de passagens guardadas: ${flightSecrets.map(([n]) => n).join(', ')}.`)
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (anthropicKey) {
    const test = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': anthropicKey, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 16, messages: [{ role: 'user', content: 'Responda só: ok' }] }),
    })
    if (!test.ok) fail(`A chave da IA não funcionou (${test.status}): ${(await test.text()).slice(0, 200)}`)
    await api('POST', `/projects/${ref}/secrets`, [{ name: 'ANTHROPIC_API_KEY', value: anthropicKey }])
    console.log('Chave da IA conferida e guardada no servidor.')
  }
  await sql(ref, `insert into public.app_secrets (name, value)
    select 'owner_user_id', id::text from auth.users order by created_at limit 1
    on conflict (name) do nothing;`)
  await sql(ref, `create extension if not exists pg_cron;
    create extension if not exists pg_net;
    select cron.schedule('pluggy-sync', '20 */6 * * *', $cron$
      select net.http_post(
        url := 'https://${ref}.supabase.co/functions/v1/pluggy',
        headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select value from public.app_secrets where name = 'cron_key')),
        body := '{"action":"sync"}'::jsonb
      );
    $cron$);`)
  console.log('Atualização automática dos bancos agendada (a cada 6 horas).')

  // Avisos no iPhone: chaves (geradas uma vez) e envio diário às 9h de Brasília
  const vapid = await sql(ref, `select value from public.app_secrets where name = 'vapid_public'`)
  let vapidPublic = vapid?.[0]?.value
  if (!vapidPublic) {
    const { generateKeyPairSync } = await import('node:crypto')
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const jwk = privateKey.export({ format: 'jwk' })
    vapidPublic = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url')
    await sql(ref, `insert into public.app_secrets (name, value) values ('vapid_public', '${vapidPublic}'), ('vapid_private', '${jwk.d}') on conflict (name) do nothing;`)
    console.log('Chaves dos avisos criadas.')
  }
  writeFileSync(join(ROOT, '.env.local'), `${readFileSync(join(ROOT, '.env.local'), 'utf8')}VITE_VAPID_PUBLIC_KEY=${vapidPublic}\n`)
  await sql(ref, `select cron.schedule('avisos-diarios', '0 12 * * *', $cron$
      select net.http_post(
        url := 'https://${ref}.supabase.co/functions/v1/avisos',
        headers := jsonb_build_object('content-type', 'application/json', 'x-cron-key', (select value from public.app_secrets where name = 'cron_key')),
        body := '{"action":"daily"}'::jsonb
      );
    $cron$);`)
  console.log('Avisos diários agendados (9h).')

  // 7. Funções (atalho e Open Finance)
  for (const fn of ['ingest', 'pluggy', 'ai', 'avisos']) {
    console.log(`Publicando a função ${fn}…`)
    const deploy = spawnSync('npx', ['--yes', 'supabase', 'functions', 'deploy', fn, `--remote=${ref}`, '--use-api', '--no-verify-jwt', '--yes'], {
      cwd: ROOT,
      env: { ...process.env, SUPABASE_ACCESS_TOKEN: token },
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    if (deploy.status !== 0) fail(`A publicação da função ${fn} falhou.`)
  }

  // 7. Teste rápido: sem código, a função tem que recusar
  const probe = await fetch(`${url}/functions/v1/ingest`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"body":"teste"}' })
  console.log(`Teste da função sem código: ${probe.status} (esperado 401)`)
  const probe2 = await fetch(`${url}/functions/v1/pluggy`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"sync"}' })
  console.log(`Teste da função do Open Finance sem login: ${probe2.status} (esperado 401)`)
  const probe3 = await fetch(`${url}/functions/v1/pluggy?k=errado`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"event":"item/created","itemId":"x"}' })
  console.log(`Teste do aviso da Pluggy com chave errada: ${probe3.status} (esperado 401)`)

  // 8. Teste de ponta a ponta com uma notificação de exemplo (só se o atalho ainda não foi configurado)
  if (email) {
    const lit = (s) => `'${String(s).replace(/'/g, "''")}'`
    const [u] = await sql(ref, `select id from auth.users where email = ${lit(email)}`)
    const [existing] = u ? await sql(ref, `select 1 as x from public.ingest_tokens where user_id = ${lit(u.id)}`) : [undefined]
    if (u && !existing) {
      const testToken = randomBytes(24).toString('hex')
      await sql(ref, `insert into public.ingest_tokens (user_id, token_hash) values (${lit(u.id)}, encode(extensions.digest(${lit(testToken)}, 'sha256'), 'hex'))`)
      try {
        // Espera a função ficar disponível
        let r
        for (let i = 0; i < 10; i++) {
          r = await fetch(`${url}/functions/v1/ingest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-token': testToken },
            body: JSON.stringify({ app: 'Inter', title: 'Compra no crédito', body: 'Olá. Você acaba de comprar R$ 1,23 em TESTE SUSHI. A compra foi no crédito nacional, com o cartão final 0000.' }),
          })
          if (r.status !== 404 && r.status !== 503) break
          await sleep(3000)
        }
        const j = await r.json().catch(() => ({}))
        console.log(`Teste com notificação de exemplo: ${r.status} → ${j.message ?? JSON.stringify(j)}`)
      } finally {
        await sql(ref, `
          delete from public.notifications where user_id = ${lit(u.id)} and body like '%TESTE SUSHI%';
          delete from public.transactions where user_id = ${lit(u.id)} and merchant_raw = 'TESTE SUSHI';
          delete from public.accounts where user_id = ${lit(u.id)} and last4 = '0000';
          delete from public.ingest_tokens where user_id = ${lit(u.id)};`)
        console.log('Dados do teste apagados.')
      }
    }
  }

  console.log(`\nOK. Projeto: ${ref}  Endereço: ${url}`)
}

main().catch((e) => fail(e.message))
