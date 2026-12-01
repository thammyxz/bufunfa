// Modo noturno: automático (segue o iPhone), claro ou escuro. Fica lembrado neste aparelho.
import { useSyncExternalStore } from 'react'

export type ThemePref = 'auto' | 'light' | 'dark'

const KEY = 'financas:tema'
const listeners = new Set<() => void>()
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

function apply() {
  const pref = readThemePref()
  const dark = pref === 'dark' || (pref === 'auto' && !!media?.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121120' : '#eeeff9')
}

/** Chamar uma vez ao abrir o app. */
export function initTheme() {
  apply()
  media?.addEventListener('change', apply)
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  apply()
  for (const l of listeners) l()
}

export function useThemePref(): ThemePref {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    readThemePref,
    () => 'auto',
  )
}
