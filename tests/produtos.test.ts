import { describe, expect, it } from 'vitest'
import { candidates, decideProductAlert, matches, parseKabum, parseShopping, topByStore, withProductPrice, type ProductOffer } from '../supabase/functions/_shared/produtos'

const o = (title: string, store: string, price: number): ProductOffer => ({ title, store, price, url: null, source: 'google' })

// Do teste real (Google Shopping, "console playstation 5 slim")
const google = [
  o('Sony PlayStation 5 Slim 1TB cor branco', 'Mercado Livre', 4590.9),
  o('PlayStation 4 Pro Semi Novo 1TB+ 2 Controles + Jogo Aleatório', 'Shopee', 2483.08),
  o('Playstation 5 Slim Digital Edition', 'LG Importados', 4511.62),
  o('Sony Console Playstation 5 Digital', 'Mercado Livre', 4717.78),
  o('Console Playstation 5 Pro Sony SSD 2TB', 'Amazon.com.br - Retail', 7999),
  o('PlayStation 5 Slim Disk 1TB 1 Controle Branco Sony', 'Amazon', 4859.02),
  o('Playstation 5 Slim', 'eBay', 6683.88),
  o('Tampa para Console PlayStation 5 Slim, Techno Red', 'Kabum!', 449.1),
  o('Sony Playstation 5 Slim Digital Edition de 1 TB', 'Mercado Livre', 5441.39),
  o('Console Playstation 5 Slim Digital Edição 30o Aniversário', 'Game Games', 8728.2),
]

describe('monitor de produto', () => {
  it('primeira busca: só PS5 Slim novo de loja brasileira, sem acessório', () => {
    expect(candidates(google, 'playstation 5 slim').map((x) => x.store + ' ' + x.price)).toEqual([
      'LG Importados 4511.62',
      'Mercado Livre 4590.9',
      'Amazon 4859.02',
      'Mercado Livre 5441.39',
      'Game Games 8728.2',
    ])
  })

  it('depois de escolher o de disco: digital fica de fora, e preço fora da faixa também', () => {
    const ref = { query: 'playstation 5 slim', ref_title: 'Sony PlayStation 5 Slim 1TB cor branco', ref_price: 4590.9, stores: [] }
    expect(google.filter((x) => matches(x, ref)).map((x) => x.price)).toEqual([4590.9, 4859.02])
  })

  it('escolhendo o digital, só os digitais; e o filtro de lojas', () => {
    const ref = { query: 'playstation 5 slim', ref_title: 'Playstation 5 Slim Digital Edition', ref_price: 4511.62, stores: [] }
    expect(google.filter((x) => matches(x, ref)).map((x) => x.price)).toEqual([4511.62, 5441.39])
    expect(google.filter((x) => matches(x, { ...ref, stores: ['Mercado Livre'] })).map((x) => x.price)).toEqual([5441.39])
  })

  it('lê o Google Shopping sem usados e a Kabum! com o preço no Pix', () => {
    expect(parseShopping({ shopping_results: [{ title: 'PS5', source: 'Loja', extracted_price: 10, product_link: 'u' }, { title: 'PS5', source: 'eBay', extracted_price: 9, second_hand_condition: 'usado' }] })).toHaveLength(1)
    const k = parseKabum({
      data: [
        { id: 1050570, attributes: { title: 'Console Sony PlayStation 5 Edição Digital Slim', price: 4699, price_with_discount: 4370.07, available: true } },
        { id: 2, attributes: { title: 'Fora de estoque', price: 10, available: false } },
        { id: 3, attributes: { title: 'Open box', price: 10, available: true, is_openbox: true } },
      ],
    })
    expect(k).toEqual([{ title: 'Console Sony PlayStation 5 Edição Digital Slim', store: 'Kabum!', price: 4370.07, url: 'https://www.kabum.com.br/produto/1050570', source: 'kabum', pix: true }])
  })

  it('um por loja, do mais barato', () => {
    expect(topByStore([o('a', 'ML', 10), o('b', 'ML', 9), o('c', 'Amazon', 11)]).map((x) => x.price)).toEqual([9, 11])
  })

  it('avisa na primeira vez, quando cai 2% (mínimo R$ 10), na meta e no domingo', () => {
    const s = { notified_price: 4590, target_price: null, target_hit: false }
    expect(decideProductAlert({ ...s, notified_price: null }, 4590, '2026-12-01', false, 'p')?.kind).toBe('primeiro')
    expect(decideProductAlert(s, 4550, '2026-12-01', false, 'p')).toBeNull()
    expect(decideProductAlert(s, 4490, '2026-12-01', false, 'p')?.kind).toBe('caiu')
    expect(decideProductAlert({ ...s, target_price: 4500 }, 4499, '2026-12-01', false, 'p')?.kind).toBe('meta')
    expect(decideProductAlert(s, 4600, '2026-12-06', true, 'p')?.kind).toBe('resumo')
  })

  it('atualiza o item do produto', () => {
    expect(withProductPrice([{ nome: 'PS5', valor: 5000, pago: false }], 'playstation 5 slim', 4590)[0].valor).toBe(4590)
    expect(withProductPrice([{ nome: 'Controle extra', valor: 400, pago: false }, { nome: 'Playstation', valor: 5000, pago: false }], 'playstation 5 slim', 4590)[1].valor).toBe(4590)
    expect(withProductPrice([], 'playstation 5 slim', 4590)).toEqual([{ nome: 'playstation 5 slim', valor: 4590, pago: false }])
  })
})
