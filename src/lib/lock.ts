// Trava com Face ID: o app pede Face ID ao abrir (ou ao voltar depois de alguns minutos).
// Usa uma chave de acesso (passkey) deste iPhone; nada vai para o servidor.

const KEY = 'financas:faceid'
const PASSWORD_UNLOCK = 'financas:desbloqueio-senha'

export interface LockConf {
  id: string
  /** Minutos fora do app até pedir de novo (0 = toda vez) */
  minutes: number
}

function b64u(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64u(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}

export function lockConf(): LockConf | null {
  try {
    const v = localStorage.getItem(KEY)
    return v ? (JSON.parse(v) as LockConf) : null
  } catch {
    return null
  }
}

export function setLockMinutes(minutes: number) {
  const c = lockConf()
  if (c) localStorage.setItem(KEY, JSON.stringify({ ...c, minutes }))
}

export async function faceIdAvailable(): Promise<boolean> {
  try {
    return Boolean(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()))
  } catch {
    return false
  }
}

export async function enableFaceId(email: string): Promise<void> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Bufunfa', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: email || 'financas', displayName: 'Bufunfa' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('O Face ID não foi configurado.')
  localStorage.setItem(KEY, JSON.stringify({ id: b64u(cred.rawId), minutes: 5 } satisfies LockConf))
}

export function disableFaceId() {
  localStorage.removeItem(KEY)
}

/** Pede o Face ID. Devolve true se a pessoa foi reconhecida. */
export async function unlockWithFaceId(conf: LockConf): Promise<boolean> {
  const got = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: fromB64u(conf.id) as BufferSource }],
      userVerification: 'required',
      timeout: 60_000,
    },
  })
  return Boolean(got)
}

/** "Entrar com a senha": depois do login, o app abre sem pedir o Face ID de novo. */
export function markPasswordUnlock() {
  sessionStorage.setItem(PASSWORD_UNLOCK, '1')
}

export function consumePasswordUnlock(): boolean {
  const v = sessionStorage.getItem(PASSWORD_UNLOCK) === '1'
  sessionStorage.removeItem(PASSWORD_UNLOCK)
  return v
}
