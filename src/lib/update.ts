// Atualização automática: o iPhone guarda o app; aqui ele procura versão nova ao abrir e ao voltar para ele,
// e recarrega sozinho quando encontra.
import { registerSW } from 'virtual:pwa-register'

export const BUILD_TIME = __BUILD_TIME__

export function initUpdates() {
  if (import.meta.env.DEV) return
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true)
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) void reg.update()
      }
      document.addEventListener('visibilitychange', check)
      setInterval(check, 30 * 60_000)
    },
  })
}
