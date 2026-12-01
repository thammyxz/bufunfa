import { describe, expect, it } from 'vitest'
import { parseNotification, parseMoney } from '../supabase/functions/_shared/parser.ts'
import { categorize, keywordCategory, merchantKey, prettyMerchant } from '../supabase/functions/_shared/categorize.ts'
import { addMonths, buildInstallments, splitInstallments } from '../supabase/functions/_shared/installments.ts'

describe('parcelas', () => {
  it('divide sem perder centavos', () => {
    expect(splitInstallments(100, 3)).toEqual([33.34, 33.33, 33.33])
    expect(splitInstallments(90, 3)).toEqual([30, 30, 30])
  })

  it('cada parcela no seu mês, com dia ajustado', () => {
    const d = addMonths(new Date(2026, 0, 31), 1)
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 1, 28])
    const parts = buildInstallments(300, 3, new Date(2026, 10, 15), 'total')
    expect(parts.map((p) => [p.number, p.amount, p.date.getMonth(), p.date.getFullYear()])).toEqual([
      [1, 100, 10, 2026],
      [2, 100, 11, 2026],
      [3, 100, 0, 2027],
    ])
  })

  it('valor informado por parcela', () => {
    expect(buildInstallments(50, 4, new Date(2026, 10, 1), 'parcela').map((p) => p.amount)).toEqual([50, 50, 50, 50])
  })
})

describe('parseMoney', () => {
  it('lê valores em reais', () => {
    expect(parseMoney('135,00')).toBe(135)
    expect(parseMoney('1.234,56')).toBe(1234.56)
    expect(parseMoney('14,9')).toBe(14.9)
    expect(parseMoney('50')).toBe(50)
  })
})

describe('notificações reais', () => {
  it('Inter: compra no crédito', () => {
    const r = parseNotification({
      app: 'Inter',
      title: 'Compra no crédito',
      body: 'Olá, Ana. Você acaba de comprar R$ 135,00 em DUBLIN SUSHI. A compra foi no crédito nacional, com o cartão final 4242.',
    })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.rule).toBe('inter-compra')
    expect(r.tx).toMatchObject({
      kind: 'expense',
      amount: 135,
      merchant: 'DUBLIN SUSHI',
      method: 'credito',
      cardLast4: '4242',
      bank: 'inter',
      isRefund: false,
      international: false,
      installments: null,
    })
  })

  it('Nubank: compra no crédito aprovada', () => {
    const r = parseNotification({
      app: 'Nubank',
      title: 'Compra no crédito aprovada',
      body: 'Compra de R$ 14,90 APROVADA em DL*helphbomaxcom para o cartão com final 7171.',
    })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.rule).toBe('nubank-compra')
    expect(r.tx).toMatchObject({
      kind: 'expense',
      amount: 14.9,
      merchant: 'DL*helphbomaxcom',
      method: 'credito',
      cardLast4: '7171',
      bank: 'nubank',
    })
  })

  it('reconhece o banco pelo texto quando o app não vem', () => {
    const inter = parseNotification({ body: 'Olá, Ana. Você acaba de comprar R$ 9,99 em PADARIA X. A compra foi no débito, com o cartão final 1111.' })
    const nu = parseNotification({ body: 'Compra de R$ 1.200,00 APROVADA em LOJA Y para o cartão com final 2222.' })
    expect(inter.status === 'parsed' && inter.tx.bank).toBe('inter')
    expect(inter.status === 'parsed' && inter.tx.method).toBe('debito')
    expect(nu.status === 'parsed' && nu.tx.bank).toBe('nubank')
    expect(nu.status === 'parsed' && nu.tx.amount).toBe(1200)
  })
})

describe('outros formatos', () => {
  it('Pix enviado', () => {
    const r = parseNotification({ title: 'Pix enviado', body: 'Você enviou um Pix de R$ 30,00 para MARIA SILVA.' })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.tx).toMatchObject({ kind: 'expense', amount: 30, merchant: 'MARIA SILVA', method: 'pix' })
  })

  it('Pix recebido vira ganho', () => {
    const r = parseNotification({ title: 'Pix recebido', body: 'Você recebeu um Pix de R$ 250,00 de JOAO SOUZA.' })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.tx).toMatchObject({ kind: 'income', amount: 250, merchant: 'JOAO SOUZA', method: 'pix' })
  })

  it('transferência recebida', () => {
    const r = parseNotification({ title: 'Transferência recebida', body: 'Você recebeu uma transferência de R$ 3.500,00 de EMPRESA LTDA.' })
    expect(r.status === 'parsed' && r.tx.kind).toBe('income')
    expect(r.status === 'parsed' && r.tx.amount).toBe(3500)
  })

  it('estorno reduz o gasto', () => {
    const r = parseNotification({ title: 'Estorno', body: 'Estorno de R$ 50,00 da compra em LOJA Z.' })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.tx).toMatchObject({ kind: 'expense', isRefund: true, amount: 50, merchant: 'LOJA Z' })
  })

  it('compra parcelada com valor da parcela', () => {
    const r = parseNotification({ body: 'Compra de R$ 600,00 APROVADA em LOJA P em 3x de R$ 200,00 para o cartão com final 7171.' })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.tx.merchant).toBe('LOJA P')
    expect(r.tx.installments).toEqual({ count: 3, perInstallment: 200 })
  })

  it('compra parcelada sem valor da parcela', () => {
    const r = parseNotification({ body: 'Olá. Você acaba de comprar R$ 900,00 em LOJA Q. A compra foi no crédito nacional, parcelada em 6x, com o cartão final 4242.' })
    expect(r.status === 'parsed' && r.tx.installments).toEqual({ count: 6, perInstallment: null })
  })

  it('compra genérica', () => {
    const r = parseNotification({ app: 'Mercado Pago', title: 'Compra aprovada', body: 'Sua compra de R$ 42,50 em POSTO SHELL foi aprovada.' })
    expect(r.status).toBe('parsed')
    if (r.status !== 'parsed') return
    expect(r.tx.amount).toBe(42.5)
    expect(r.tx.bank).toBe('mercadopago')
  })
})

describe('o que deve ser ignorado', () => {
  it.each([
    ['Compra negada', 'Compra de R$ 99,00 NEGADA em LOJA para o cartão com final 7171.'],
    ['Código', 'Seu código de verificação é 123456.'],
    ['Fatura fechada', 'Sua fatura de R$ 1.234,00 fechou e vence dia 10.'],
    ['Limite', 'Seu limite disponível agora é R$ 2.000,00.'],
    ['Promoção', 'Aproveite 10% de desconto em compras acima de R$ 100,00!'],
    ['Pix agendado', 'Seu Pix de R$ 100,00 foi agendado para amanhã.'],
  ])('%s', (title, body) => {
    expect(parseNotification({ title, body }).status).toBe('ignored')
  })

  it('moeda estrangeira fica para revisão', () => {
    const r = parseNotification({ body: 'Compra de USD 10,00 APROVADA em STEAM para o cartão com final 7171.' })
    expect(r.status).toBe('unrecognized')
  })

  it('texto desconhecido com valor fica para revisão', () => {
    expect(parseNotification({ body: 'Movimentação de R$ 10,00 na conta.' }).status).toBe('unrecognized')
  })
})

describe('categorização', () => {
  const cats = { 'Alimentação': 'c-alim', 'Assinaturas': 'c-ass', 'Mercado': 'c-merc', 'Compras': 'c-comp', 'Transporte': 'c-transp', 'Saúde': 'c-saude' }

  it('chave e nome da loja', () => {
    expect(merchantKey('DL*helphbomaxcom')).toBe('DL HELPHBOMAXCOM')
    expect(prettyMerchant('DL*helphbomaxcom')).toBe('Helphbomaxcom')
    expect(prettyMerchant('DUBLIN SUSHI')).toBe('Dublin Sushi')
  })

  it('palavras-chave', () => {
    expect(keywordCategory('DUBLIN SUSHI')).toBe('Alimentação')
    expect(keywordCategory('DL*helphbomaxcom')).toBe('Assinaturas')
    expect(keywordCategory('IFD*IFOOD CLUB')).toBe('Alimentação')
    expect(keywordCategory('UBER *TRIP')).toBe('Transporte')
    expect(keywordCategory('UBER EATS')).toBe('Alimentação')
    expect(keywordCategory('MERCADOLIVRE*LOJA')).toBe('Compras')
    expect(keywordCategory('SUPERMERCADO BH')).toBe('Mercado')
    expect(keywordCategory('DROGARIA SAO PAULO')).toBe('Saúde')
    expect(keywordCategory('PRAIA BAR')).toBe('Alimentação')
    expect(keywordCategory('MARIA SILVA')).toBeNull()
  })

  it('regra aprendida vence a palavra-chave', () => {
    const r = categorize('DUBLIN SUSHI', { merchant_key: 'DUBLIN SUSHI', category_id: 'c-outra', display_name: 'Dublin' }, cats)
    expect(r).toEqual({ categoryId: 'c-outra', displayName: 'Dublin', via: 'aprendida' })
  })

  it('sem regra fica a categorizar', () => {
    expect(categorize('MARIA SILVA', null, cats)).toEqual({ categoryId: null, displayName: 'Maria Silva', via: 'nenhuma' })
  })
})
