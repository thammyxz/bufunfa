import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Ícones do app a partir de public/logo.svg, sem borda branca (o desenho já ocupa o quadrado todo).
const fill = { padding: 0, resizeOptions: { background: '#5b47d6' } }

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, ...fill },
    maskable: { ...minimal2023Preset.maskable, ...fill },
    apple: { ...minimal2023Preset.apple, ...fill },
  },
  images: ['public/logo.svg'],
})
