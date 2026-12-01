// Teste real das chamadas de IA com dados de exemplo (não grava nada).
// deno run --allow-env --allow-net scripts/test-ai.ts
import { aiCategorize, claudeJSON, MODEL_SMART, PLAN_SCHEMA, PLAN_SYSTEM } from '../supabase/functions/_shared/ai.ts'

const cats = {
  expense: ['Alimentação', 'Mercado', 'Transporte', 'Assinaturas', 'Compras', 'Casa', 'Saúde', 'Lazer', 'Beleza', 'Educação', 'Viagem', 'Pets', 'Transferências', 'Outros'],
  income: ['Salário', 'Freelance', 'Pix e transferências', 'Rendimentos', 'Reembolsos', 'Outros ganhos'],
}
const t0 = Date.now()
const r = await aiCategorize(
  [
    { key: 'DL HELPHBOMAXCOM', raw: 'DL*helphbomaxcom', kind: 'expense' },
    { key: 'IFD BK BRASIL', raw: 'IFD*BK BRASIL', kind: 'expense' },
    { key: 'PAG JOSEDASILVA', raw: 'PAG*JoseDaSilva', kind: 'expense', method: 'pix' },
    { key: 'DROGASIL 1234', raw: 'DROGASIL 1234', kind: 'expense' },
    { key: 'EMPRESA X LTDA', raw: 'EMPRESA X LTDA', kind: 'income', method: 'transferencia' },
  ],
  cats,
)
console.log(`categorizar (${Date.now() - t0} ms):`)
for (const x of r) console.log(`  ${x.key} → "${x.name}" / ${x.category || '(sem certeza)'}`)

const t1 = Date.now()
const plan = await claudeJSON<Record<string, unknown>>({
  model: MODEL_SMART,
  system: PLAN_SYSTEM,
  schema: PLAN_SCHEMA,
  maxTokens: 6000,
  user: JSON.stringify({
    compra: 'iPhone',
    preco_a_vista: 6000,
    preco_total_parcelado: 6000,
    parcelas_maximas_oferecidas: 10,
    juros_no_parcelado: 'não',
    situacao: {
      hoje: '2026-12-01',
      dinheiro_disponivel_agora: 4000,
      origem_do_saldo: 'informado agora pela pessoa',
      reserva_minima_desejada: 2000,
      limite_de_gastos_por_mes: 3500,
      media_3_meses: { meses_com_dados: 3, ganhos: 5200, gastos_sem_parcelas: 3800, sobra_media_antes_das_parcelas: 1400 },
      mes_atual: { ganhos_ate_agora: 0, gastos_ate_agora: 100 },
      gastos_fixos_confirmados: [{ nome: 'Aluguel', valor: 1800 }],
      parcelas_futuras_por_mes: [
        { mes: '2026-12', parcelas_ja_comprometidas: 400 },
        { mes: '2027-01', parcelas_ja_comprometidas: 400 },
        { mes: '2027-02', parcelas_ja_comprometidas: 200 },
      ],
      metas: [],
    },
  }),
})
console.log(`\nposso comprar (${Date.now() - t1} ms):`)
console.log(JSON.stringify(plan, null, 2))
