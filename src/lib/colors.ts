// Cores das categorias no visual da Bufunfa: as cores antigas (feitas para o fundo escuro)
// viram versões mais vivas, e o ícone fica branco ou escuro conforme o fundo.

const VIVID: Record<string, string> = {
  '#e0735f': '#e5573a',
  '#6fbf8e': '#0f9e75',
  '#5d9bd5': '#3d82f0',
  '#a57fc0': '#8b5cf6',
  '#d77fa6': '#e8559a',
  '#5fa8a0': '#14a3a0',
  '#e58c8c': '#ef4f5f',
  '#e8a23e': '#f0a81c',
  '#e39bc0': '#f27cb8',
  '#8a8fd6': '#6366f1',
  '#6fb3d9': '#22a6e0',
  '#c89a4e': '#c98a2b',
  '#7f95a6': '#64748b',
  '#a89a8a': '#8b8197',
}

/** Paleta para escolher a cor de uma categoria nova. */
export const PALETTE = [...new Set(Object.values(VIVID))]

export function vivid(color: string | null | undefined): string {
  if (!color) return '#8b8197'
  return VIVID[color.toLowerCase()] ?? color
}

function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Cor do ícone em cima da cor: branco quando dá contraste, tinta escura quando o fundo é claro. */
export function inkOn(bg: string): string {
  const L = luminance(bg)
  return (1.05 / (L + 0.05)) >= 3 ? '#ffffff' : '#1c1a3a'
}
