import { describe, expect, it } from 'vitest'
import { cardInfo, detectBank, mapPluggyTx, reserveList, reservedTotal, shiftDay, spreadInstallments, stripInstallment, type MappedTx, type PluggyAccount } from '../supabase/functions/_shared/openfinance.ts'

const card: PluggyAccount = { id: 'acc-card', type: 'CREDIT', subtype: 'CREDIT_CARD', number: '7171', name: 'Nubank Ultravioleta' }
const checking: PluggyAccount = { id: 'acc-cc', type: 'BANK', subtype: 'CHECKING_ACCOUNT', number: '12345-6', name: 'Conta Inter' }

describe('banco', () => {
  it('reconhece pelo nome', () => {
    expect(detectBank('Nubank', null)).toBe('nubank')
    expect(detectBank('Banco Inter S.A.')).toBe('inter')
    expect(detectBank('Mercado Pago')).toBe('mercadopago')
    expect(detectBank('Itaú')).toBe('outro')
  })
})

describe('cartão de crédito', () => {
  it('compra comum', () => {
    const r = mapPluggyTx({ id: '1', description: 'DUBLIN SUSHI', amount: 135, date: '2026-11-29T00:00:00.000Z', type: 'DEBIT', status: 'POSTED', creditCardMetadata: { cardNumber: '4242' } }, card)
    expect(r).toEqual({ tx: { kind: 'expense', amount: 135, merchantRaw: 'DUBLIN SUSHI', method: 'credito', day: '2026-11-29', installmentNumber: null, installmentTotal: null, cardLast4: '4242', hintCategory: null } })
  })

  it('parcela vem com número e total, sem o valor cheio', () => {
    const r = mapPluggyTx({ id: '2', description: 'LOJA P 2/6', amount: 100, date: '2027-01-10T00:00:00.000Z', type: 'DEBIT', status: 'PENDING', creditCardMetadata: { installmentNumber: 2, totalInstallments: 6 } }, card)
    expect('tx' in r && r.tx).toMatchObject({ amount: 100, merchantRaw: 'LOJA P', installmentNumber: 2, installmentTotal: 6, cardLast4: '7171' })
  })

  it('pagamento da fatura é ignorado', () => {
    expect(mapPluggyTx({ id: '3', description: 'Pagamento recebido', amount: -1500, date: '2026-11-10T00:00:00.000Z', type: 'CREDIT' }, card)).toEqual({ skip: 'pagamento da fatura' })
    expect(mapPluggyTx({ id: '4', description: 'qualquer', amount: -1500, date: '2026-11-10T00:00:00.000Z', type: 'CREDIT', operationType: 'PAGAMENTO_FATURA' }, card)).toEqual({ skip: 'pagamento da fatura' })
  })

  it('estorno abate o gasto', () => {
    const r = mapPluggyTx({ id: '5', description: 'Estorno LOJA Z', amount: -50, date: '2026-11-12T00:00:00.000Z', type: 'CREDIT' }, card)
    expect('tx' in r && r.tx).toMatchObject({ kind: 'expense', amount: -50 })
  })
})

describe('parcela futura pendente (Inter)', () => {
  it('vem com a data da compra e vai para o mês em que é cobrada', () => {
    const r = mapPluggyTx(
      { id: 'p3', description: 'LOJA EXEMPLO SAO PAULO BRA', amount: 120, date: '2026-09-15T13:00:00.000Z', type: 'DEBIT', status: 'PENDING', creditCardMetadata: { installmentNumber: 3, totalInstallments: 3, purchaseDate: '2026-09-15T13:00:00.000Z', cardNumber: '4242' } },
      card,
    )
    expect('tx' in r && r.tx).toMatchObject({ day: '2026-11-15', installmentNumber: 3, installmentTotal: 3 })
  })

  it('parcela já lançada fica na data que o banco mandou', () => {
    const r = mapPluggyTx(
      { id: 'p2', description: 'LOJA EXEMPLO SAO PAULO BRA', amount: 120, date: '2026-10-16T03:00:00.000Z', type: 'DEBIT', status: 'POSTED', creditCardMetadata: { installmentNumber: 2, totalInstallments: 3, purchaseDate: '2026-09-15T13:00:00.000Z' } },
      card,
    )
    expect('tx' in r && r.tx).toMatchObject({ day: '2026-10-16' })
  })
})

describe('parcelas na data da compra (Inter)', () => {
  const parcela = (n: number, day: string, extra: Partial<MappedTx> = {}): MappedTx => ({
    kind: 'expense',
    amount: 74.41,
    merchantRaw: 'SHEIN SHEIN.COM',
    method: 'credito',
    day,
    installmentNumber: n,
    installmentTotal: 3,
    cardLast4: '3030',
    hintCategory: null,
    ...extra,
  })

  it('cada parcela vai para o seu mês', () => {
    const list = [parcela(3, '2026-11-26'), parcela(1, '2026-11-26'), parcela(2, '2026-11-26')]
    spreadInstallments(list)
    expect(list.map((t) => [t.installmentNumber, t.day])).toEqual([
      [3, '2027-01-26'],
      [1, '2026-11-26'],
      [2, '2026-12-26'],
    ])
  })

  it('não mexe quando o banco já manda cada parcela na data dela', () => {
    const list = [parcela(2, '2026-10-23'), parcela(3, '2026-11-23'), parcela(4, '2026-10-19', { installmentTotal: 4 })]
    spreadInstallments(list)
    expect(list.map((t) => t.day)).toEqual(['2026-10-23', '2026-11-23', '2026-10-19'])
  })

  it('fim do mês não pula mês', () => {
    expect(shiftDay('2026-01-31', 1)).toBe('2026-02-28')
    expect(shiftDay('2026-11-30', 3)).toBe('2027-02-28')
    expect(shiftDay('2026-12-15', 1)).toBe('2027-01-15')
  })
})

describe('conta corrente', () => {
  it('Pix enviado usa o nome de quem recebeu', () => {
    const r = mapPluggyTx(
      { id: '6', description: 'Pix enviado', amount: -30, date: '2026-11-20T00:00:00.000Z', type: 'DEBIT', status: 'POSTED', operationType: 'PIX', paymentData: { receiver: { name: 'MARIA SILVA', documentNumber: { value: '111.111.111-11' } }, payer: { documentNumber: { value: '222.222.222-22' } } } },
      checking,
    )
    expect('tx' in r && r.tx).toMatchObject({ kind: 'expense', amount: 30, merchantRaw: 'MARIA SILVA', method: 'pix' })
  })

  it('salário vira ganho com categoria', () => {
    const r = mapPluggyTx({ id: '7', description: 'Crédito salário EMPRESA', amount: 5200, date: '2026-11-05T00:00:00.000Z', type: 'CREDIT', status: 'POSTED', operationType: 'FOLHA_PAGAMENTO' }, checking)
    expect('tx' in r && r.tx).toMatchObject({ kind: 'income', amount: 5200, hintCategory: 'Salário' })
  })

  it('transferência entre as próprias contas é ignorada', () => {
    const doc = { value: '123.456.789-00' }
    const r = mapPluggyTx({ id: '8', description: 'Pix enviado', amount: -500, date: '2026-11-05T00:00:00.000Z', type: 'DEBIT', status: 'POSTED', paymentData: { payer: { documentNumber: doc }, receiver: { documentNumber: doc } } }, checking)
    expect(r).toEqual({ skip: 'transferência entre suas contas' })
  })

  it('pagar a fatura pela conta é ignorado (as compras já contam)', () => {
    expect(mapPluggyTx({ id: '9', description: 'Pagamento de fatura', amount: -1500, date: '2026-11-10T00:00:00.000Z', type: 'DEBIT', status: 'POSTED' }, checking)).toEqual({ skip: 'pagamento da fatura' })
  })

  it('aplicação e resgate são ignorados; rendimento entra', () => {
    expect('skip' in mapPluggyTx({ id: '10', description: 'Aplicação RDB', amount: -1000, date: '2026-11-10T00:00:00.000Z', type: 'DEBIT', status: 'POSTED' }, checking)).toBe(true)
    expect('skip' in mapPluggyTx({ id: '11', description: 'Resgate Caixinha', amount: 1000, date: '2026-11-10T00:00:00.000Z', type: 'CREDIT', status: 'POSTED' }, checking)).toBe(true)
    const r = mapPluggyTx({ id: '12', description: 'Rendimento', amount: 12.3, date: '2026-11-10T00:00:00.000Z', type: 'CREDIT', status: 'POSTED', operationType: 'RENDIMENTO_APLIC_FINANCEIRA' }, checking)
    expect('tx' in r && r.tx.hintCategory).toBe('Rendimentos')
  })

  it('agendado não entra', () => {
    expect(mapPluggyTx({ id: '13', description: 'Boleto', amount: -80, date: '2026-12-10T00:00:00.000Z', type: 'DEBIT', status: 'PENDING' }, checking)).toEqual({ skip: 'agendado ou pendente' })
  })
})

describe('descrição', () => {
  it('tira o número da parcela', () => {
    expect(stripInstallment('LOJA P 2/6')).toBe('LOJA P')
    expect(stripInstallment('AMAZON PARC 02/10')).toBe('AMAZON')
    expect(stripInstallment('NETFLIX.COM')).toBe('NETFLIX.COM')
  })
})

describe('movimentações que não são ganho nem gasto (formato real)', () => {
  const base = { id: 'x', date: '2026-11-27T00:00:00.000Z', status: 'POSTED' }
  it('cofrinho do Mercado Pago: guardar e retirar', () => {
    expect(mapPluggyTx({ ...base, description: 'Dinheiro reservado', amount: 3100, type: 'CREDIT', operationType: 'OUTROS', category: 'Investments' }, checking)).toEqual({ skip: 'cofrinho ou reserva' })
    expect(mapPluggyTx({ ...base, description: 'Dinheiro reservado Cofrinho da viagem', amount: -3100, type: 'DEBIT', operationType: 'TRANSFERENCIA_SALDO_RESERVADO', category: 'Transfer - Internal' }, checking)).toHaveProperty('skip')
    expect(mapPluggyTx({ ...base, description: 'Dinheiro retirado', amount: -1000, type: 'DEBIT', operationType: 'OUTROS', category: 'Same person transfer - CASH' }, checking)).toHaveProperty('skip')
    expect(mapPluggyTx({ ...base, description: 'Dinheiro retirado Emergências', amount: 4622.86, type: 'CREDIT', operationType: 'TRANSFERENCIA_SALDO_RESERVADO', category: 'Same person transfer' }, checking)).toHaveProperty('skip')
  })
  it('pagamento da fatura do Inter aparece no cartão como "PAGAMENTO ON LINE"', () => {
    expect(mapPluggyTx({ ...base, status: 'PENDING', description: 'PAGAMENTO ON LINE', amount: -1977.56, type: 'CREDIT', operationType: 'PAGAMENTO', category: 'Shopping' }, card)).toEqual({ skip: 'pagamento da fatura' })
  })
  it('Pix para a própria pessoa pela categoria da Pluggy, mesmo sem documento', () => {
    expect(mapPluggyTx({ ...base, description: 'Transferência Recebida|Ana', amount: 1200, type: 'CREDIT', operationType: 'PIX', category: 'Same person transfer' }, checking)).toHaveProperty('skip')
  })
  it('Pix de outra pessoa continua contando', () => {
    const r = mapPluggyTx({ ...base, description: 'Pix recebido Elias', amount: 276, type: 'CREDIT', operationType: 'PIX', category: 'Transfer - PIX', paymentData: { payer: { name: 'Elias', documentNumber: { value: '085.705.775-83' } }, receiver: { documentNumber: { value: '054.922.155-74' } } } }, checking)
    expect(r).toHaveProperty('tx.kind', 'income')
  })
  it('estorno de verdade no cartão continua abatendo', () => {
    expect(mapPluggyTx({ ...base, description: 'Estorno Loja X', amount: -50, type: 'CREDIT', operationType: 'PAGAMENTO', category: 'Shopping' }, card)).toHaveProperty('tx.amount', -50)
  })
})

describe('cartão: limite e última fatura', () => {
  it('pega a fatura mais recente e os dias', () => {
    const info = cardInfo({ ...card, creditData: { creditLimit: 4510, availableCreditLimit: 3427.01 } }, [
      { dueDate: '2026-10-15T00:00:00.000Z', billClosingDate: '2026-10-08T00:00:00.000Z', totalAmount: 900, payments: [{ amount: 900 }] },
      { dueDate: '2026-11-15T00:00:00.000Z', billClosingDate: '2026-11-08T00:00:00.000Z', totalAmount: 1977.56, payments: [] },
    ])
    expect(info).toMatchObject({ credit_limit: 4510, available_limit: 3427.01, bill_total: 1977.56, bill_due: '2026-11-15', bill_paid: false, closing_day: 8, due_day: 15 })
  })
  it('soma os cofrinhos da conta', () => {
    expect(reservedTotal({ ...checking, bankData: { reservedBalances: [{ availableAmounts: [{ amount: 0 }] }, { availableAmounts: [{ amount: 5200, currencyCode: 'BRL' }] }] } })).toBe(5200)
  })
})

describe('cofrinhos', () => {
  it('lista cada cofrinho com nome e valor', () => {
    const acc = { ...checking, bankData: { reservedBalances: [{ name: 'Férias', identification: 'f1', availableAmounts: [{ amount: 0 }] }, { name: 'Cofrinho da viagem', identification: 'v1', availableAmounts: [{ amount: 5200, currencyCode: 'BRL' }] }] } }
    expect(reserveList(acc)).toEqual([
      { external_id: 'f1', name: 'Férias', amount: 0 },
      { external_id: 'v1', name: 'Cofrinho da viagem', amount: 5200 },
    ])
  })
})
