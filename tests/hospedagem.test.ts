import { describe, expect, it } from 'vitest'
import { decideStayAlert, parseHotels, serpRating, withStayPrice } from '../supabase/functions/_shared/hospedagem'

const resp = {
  properties: [
    { type: 'hotel', name: 'Hotel Caro', link: 'https://a', overall_rating: 4.4, reviews: 5000, total_rate: { extracted_lowest: 2469 }, rate_per_night: { extracted_lowest: 353 } },
    { type: 'hotel', name: 'Hostel Recanto', overall_rating: 4.4, reviews: 117, total_rate: { extracted_lowest: 413 }, rate_per_night: { extracted_lowest: 59 } },
    { type: 'hotel', name: 'Express Praia', link: 'https://b', overall_rating: 4, reviews: 2865, total_rate: { extracted_lowest: 1131 }, rate_per_night: { extracted_lowest: 162 } },
    { type: 'hotel', name: 'Nota baixa', link: 'https://c', overall_rating: 3.6, reviews: 1631, total_rate: { extracted_lowest: 900 }, rate_per_night: { extracted_lowest: 130 } },
    { type: 'hotel', name: 'Novo demais', overall_rating: 5, reviews: 14, total_rate: { extracted_lowest: 485 }, rate_per_night: { extracted_lowest: 69 } },
    { type: 'hotel', name: 'Sem preço', overall_rating: 4.5, reviews: 300 },
  ],
}

describe('monitor de hospedagem', () => {
  it('fica com nota 4+, avaliações suficientes e sem hostel, do mais barato ao mais caro', () => {
    const s = parseHotels(resp, { minRating: 4, maxPerNight: null })
    expect(s.map((x) => [x.name, x.total])).toEqual([
      ['Express Praia', 1131],
      ['Hotel Caro', 2469],
    ])
    expect(s[0]).toMatchObject({ rating: 4, reviews: 2865, perNight: 162, url: 'https://b' })
  })

  it('respeita o teto por noite e a nota mínima escolhida', () => {
    expect(parseHotels(resp, { minRating: 4, maxPerNight: 200 }).map((x) => x.name)).toEqual(['Express Praia'])
    expect(parseHotels(resp, { minRating: 3.5, maxPerNight: null })[0].name).toBe('Nota baixa')
    expect(serpRating(4)).toBe('8')
    expect(serpRating(3)).toBeNull()
  })

  it('avisa na primeira busca e quando cai 5% (mínimo R$ 20)', () => {
    expect(decideStayAlert(null, 1131, 'h', '2027-03-16')?.kind).toBe('primeiro')
    expect(decideStayAlert(1131, 1100, 'h', '2027-03-16')).toBeNull()
    expect(decideStayAlert(1131, 1070, 'h', '2027-03-16')).toEqual({ kind: 'caiu', key: 'hotel:h:2027-03-16:1070' })
  })

  it('atualiza o item Hospedagem, menos se já foi pago', () => {
    const items = [
      { nome: 'Passagem', valor: 900, pago: false },
      { nome: 'Hospedagem', valor: 1500, pago: false },
    ]
    expect(withStayPrice(items, 1131)[1].valor).toBe(1131)
    expect(withStayPrice([items[0], { ...items[1], pago: true }], 1131)[1].valor).toBe(1500)
    expect(withStayPrice([items[0]], 1131)[1]).toEqual({ nome: 'Hospedagem', valor: 1131, pago: false })
  })
})
