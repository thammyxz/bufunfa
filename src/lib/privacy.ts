// "Olhinho": esconde os valores da tela (fica lembrado neste aparelho).
import { useSyncExternalStore } from 'react'

const KEY = 'financas:ocultar'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function apply(hidden: boolean) {
  document.documentElement.classList.toggle('hide-values', hidden)
}

/** Chamar uma vez ao abrir o app. */
export function initPrivacy() {
  apply(read())
}

export function setHidden(hidden: boolean) {
  try {
    localStorage.setItem(KEY, hidden ? '1' : '0')
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  apply(hidden)
  for (const l of listeners) l()
}

export function useHidden(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
    () => false,
  )
}
