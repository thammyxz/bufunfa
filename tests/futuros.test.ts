import { describe, expect, it } from 'vitest'
import { futurosLine, normalizeItems, summarize } from '../supabase/functions/_shared/futuros'

const viagem = {
  month: '2027-03-01',
  items: [
    { nome: 'Passagem', valor: 1200, pago: true },
    { nome: 'Hospedagem', valor: 1000, pago: false },
    { nome: 'Alimentação', valor: 800, pago: false },
  ],
}

describe('gastos futuros', () => {
  it('desconta o que já foi pago e divide o resto pelos meses até lá', () => {
    // Dezembro → março: dezembro, janeiro e fevereiro para juntar
    const s = summarize(viagem, null, new Date(2026, 11, 1))
    expect(s).toMatchObject({ total: 3000, pago: 1200, falta: 1800, cofrinho: 0, guardar: 1800, meses: 3, porMes: 600, chegou: false })
  })

  it('o cofrinho ligado cobre parte do que falta, sem passar do que falta', () => {
    expect(summarize(viagem, 500, new Date(2026, 11, 1))).toMatchObject({ cofrinho: 500, guardar: 1300, porMes: 433.34 })
    expect(summarize(viagem, 5000, new Date(2026, 11, 1))).toMatchObject({ cofrinho: 1800, guardar: 0, porMes: 0 })
  })

  it('no mês do gasto, o que falta é para agora', () => {
    expect(summarize(viagem, null, new Date(2027, 2, 10))).toMatchObject({ meses: 1, porMes: 1800, chegou: true })
  })

  it('ignora itens vazios e valores inválidos', () => {
    expect(normalizeItems([{ nome: 'Passeio', valor: '150' }, { nome: '', valor: 0 }, null])).toEqual([{ nome: 'Passeio', valor: 150, pago: false }])
  })
})

describe('gastos futuros no Resumo', () => {
  const hoje = new Date(2026, 11, 1)
  const plano = (name: string, month: string, valor: number, extra: Partial<{ done: boolean; reserve_id: string | null }> = {}) => ({ name, month, items: [{ nome: 'Tudo', valor, pago: false }], done: false, reserve_id: null, ...extra })

  it('mostra o mais próximo e soma o que guardar este mês', () => {
    const l = futurosLine([plano('PS5', '2027-06-01', 3000), plano('Viagem', '2027-03-01', 1800), plano('Antigo', '2027-02-01', 500, { done: true })], () => null, hoje)
    expect(l).toEqual({ name: 'Viagem', month: '2027-03', porMes: 600 + 500, chegou: false, falta: 1800, outros: 1 })
  })

  it('nada quando não há plano ativo ou o cofrinho já cobre tudo', () => {
    expect(futurosLine([], () => null, hoje)).toBeNull()
    expect(futurosLine([plano('Viagem', '2027-03-01', 1800, { reserve_id: 'r' })], () => 2000, hoje)).toBeNull()
  })

  it('no mês do plano, mostra o que falta', () => {
    expect(futurosLine([plano('Viagem', '2026-12-01', 900)], () => null, hoje)).toMatchObject({ chegou: true, falta: 900, porMes: 0 })
  })
})
