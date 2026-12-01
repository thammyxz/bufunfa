// Publica a pasta dist/ na Vercel (projeto "financas") e mostra o endereço.
// Lê do ambiente: VERCEL_TOKEN
// Grava: .vercel-url

import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const NAME = 'financas'
const token = process.env.VERCEL_TOKEN?.trim()
if (!token) fail('Falta VERCEL_TOKEN')

function fail(msg) {
  console.error(`ERRO: ${msg}`)
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function api(method, path, body, extraHeaders = {}) {
  const res = await fetch(`https://api.vercel.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && !(body instanceof Buffer) ? { 'Content-Type': 'application/json' } : {}), ...extraHeaders },
    body: body instanceof Buffer ? body : body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`)
  return data
}

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

async function main() {
  const vercelJson = {
    headers: [
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      { source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'no-referrer' }] },
    ],
  }
  const files = walk(DIST).map((p) => ({ file: relative(DIST, p).split(sep).join('/'), data: readFileSync(p) }))
  files.push({ file: 'vercel.json', data: Buffer.from(JSON.stringify(vercelJson)) })

  console.log(`Enviando ${files.length} arquivos…`)
  const refs = []
  for (const f of files) {
    const sha = createHash('sha1').update(f.data).digest('hex')
    await api('POST', '/v2/files', f.data, { 'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha, 'Content-Length': String(f.data.length) })
    refs.push({ file: f.file, sha, size: f.data.length })
  }

  const dep = await api('POST', '/v13/deployments?skipAutoDetectionConfirmation=1&forceNew=1', {
    name: NAME,
    target: 'production',
    files: refs,
    projectSettings: { framework: null, buildCommand: null, installCommand: null, devCommand: null, outputDirectory: null },
  })

  process.stdout.write('Publicando')
  let d = dep
  for (let i = 0; i < 60 && !['READY', 'ERROR', 'CANCELED'].includes(d.readyState); i++) {
    await sleep(3000)
    process.stdout.write('.')
    d = await api('GET', `/v13/deployments/${dep.id}`)
  }
  console.log('')
  if (d.readyState !== 'READY') fail(`Publicação terminou em ${d.readyState}`)

  // Endereço fixo do projeto (o mais curto dos aliases de produção)
  const aliases = (d.alias ?? []).filter((a) => a.endsWith('.vercel.app')).sort((a, b) => a.length - b.length)
  const url = `https://${aliases[0] ?? d.url}`
  writeFileSync(join(ROOT, '.vercel-url'), url)

  // Deixa o endereço de produção aberto (sem a tela de login da Vercel)
  try {
    await api('PATCH', `/v9/projects/${NAME}`, { ssoProtection: null })
  } catch (e) {
    console.log(`Aviso: não consegui ajustar a proteção do projeto (${e.message.slice(0, 120)})`)
  }

  console.log(`OK. App publicado em: ${url}`)
}

main().catch((e) => fail(e.message))
