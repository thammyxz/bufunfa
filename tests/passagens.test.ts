import { describe, expect, it } from 'vitest'
import { datesToConfirm, decideAlert, fitWindow, nightsBetween, parseSerp, parseTravelpayouts, topByDay, windowMonths, withTicketPrice } from '../supabase/functions/_shared/passagens'

const w = { depart_from: '2027-03-05', depart_to: '2027-03-20', nights: 5 }

describe('monitor de passagens', () => {
  it('lê o calendário do Aviasales e fica só com a janela e a estadia pedidas', () => {
    const offers = parseTravelpayouts({
      success: true,
      data: [
        { price: 980, departure_at: '2027-03-10T06:00:00-03:00', return_at: '2027-03-15T20:00:00-03:00', link: '/search/SAO1003SSA15031', airline: 'G3' },
        { price: 850, departure_at: '2027-03-10T09:00:00-03:00', return_at: '2027-03-25T20:00:00-03:00', link: '/x', airline: 'AD' }, // 15 noites: fora
        { price: 700, departure_at: '2027-02-28T09:00:00-03:00', return_at: '2027-03-05T20:00:00-03:00', link: '/y' }, // ida fora da janela
        { price: 1020, departure_at: '2027-03-12T09:00:00-03:00', return_at: '2027-03-16T20:00:00-03:00', link: '/z', airline: 'LA' }, // 4 noites: vale
        { price: 0, departure_at: '2027-03-11T09:00:00-03:00' },
      ],
    })
    const fit = fitWindow(offers, w)
    expect(fit.map((o) => [o.depart, o.ret, o.price])).toEqual([
      ['2027-03-10', '2027-03-15', 980],
      ['2027-03-12', '2027-03-16', 1020],
    ])
    expect(fit[0].url).toBe('https://www.aviasales.com/search/SAO1003SSA15031')
  })

  it('pega o menor preço do Google Flights', () => {
    const o = parseSerp(
      { best_flights: [{ price: 1150, flights: [{ airline: 'LATAM' }] }], other_flights: [{ price: 1090, flights: [{ airline: 'GOL' }] }], search_metadata: { google_flights_url: 'https://g/f' } },
      '2027-03-10',
      '2027-03-15',
    )
    expect(o).toEqual({ depart: '2027-03-10', ret: '2027-03-15', price: 1090, source: 'google', url: 'https://g/f', airline: 'GOL' })
    expect(parseSerp({ best_flights: [] }, '2027-03-10', '2027-03-15')).toBeNull()
  })

  it('um preço por dia de ida, do mais barato para o mais caro', () => {
    const t = topByDay([
      { depart: '2027-03-10', ret: '2027-03-15', price: 990, source: 'aviasales', url: null, airline: null },
      { depart: '2027-03-10', ret: '2027-03-16', price: 950, source: 'aviasales', url: null, airline: null },
      { depart: '2027-03-12', ret: '2027-03-17', price: 1000, source: 'aviasales', url: null, airline: null },
    ])
    expect(t.map((o) => [o.depart, o.price])).toEqual([
      ['2027-03-10', 950],
      ['2027-03-12', 1000],
    ])
  })

  it('sem calendário, confere dias espalhados pela janela', () => {
    const d = datesToConfirm([], w, 3, 100)
    expect(d).toHaveLength(3)
    for (const x of d) {
      expect(x.depart >= w.depart_from && x.depart <= w.depart_to).toBe(true)
      expect(nightsBetween(x.depart, x.ret)).toBe(5)
    }
    expect(new Set(d.map((x) => x.depart)).size).toBe(3)
  })

  it('meses da janela', () => {
    expect(windowMonths({ depart_from: '2027-02-25', depart_to: '2027-03-10', nights: 5 })).toEqual(['2027-02', '2027-03'])
  })

  it('avisa na primeira vez, quando cai R$ 10 ou mais, na meta e no domingo', () => {
    const base = { best_price: 1000, notified_price: 1000, target_price: null, target_hit: false }
    expect(decideAlert({ ...base, notified_price: null }, 1000, '2027-01-04', false, 'w')?.kind).toBe('primeiro')
    expect(decideAlert(base, 995, '2027-01-04', false, 'w')).toBeNull()
    expect(decideAlert(base, 980, '2027-01-04', false, 'w')).toEqual({ kind: 'caiu', key: 'voo:w:980' })
    expect(decideAlert({ ...base, target_price: 900 }, 890, '2027-01-04', false, 'w')?.kind).toBe('meta')
    expect(decideAlert({ ...base, target_price: 900, target_hit: true }, 890, '2027-01-04', false, 'w')?.kind).toBe('caiu')
    expect(decideAlert(base, 1005, '2027-01-03', true, 'w')?.kind).toBe('resumo')
  })

  it('atualiza o item Passagem, menos se já foi pago', () => {
    const items = [
      { nome: 'Passagem', valor: 1200, pago: false },
      { nome: 'Hospedagem', valor: 1000, pago: false },
    ]
    expect(withTicketPrice(items, 2 * 980)[0]).toEqual({ nome: 'Passagem', valor: 1960, pago: false })
    expect(withTicketPrice([{ ...items[0], pago: true }, items[1]], 980)[0].valor).toBe(1200)
    expect(withTicketPrice([items[1]], 980)[0]).toEqual({ nome: 'Passagem', valor: 980, pago: false })
  })
})
