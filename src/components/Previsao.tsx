import { useState } from 'react'
import { Sheet } from './ui'
import { ForecastChart } from './Charts'
import { money } from '../lib/format'
import type { Forecast } from '../lib/forecast'

const DM = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })

function signed(v: number) {
  return `${v > 0 ? '+' : '−'}${money(Math.abs(v))}`
}

function isToday(d: Date) {
  const t = new Date()
  return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate()
}

/** "Próximos 30 dias": o que vai sair e entrar, e o saldo livre previsto. */
export function Previsao({ forecast, toConfirm, onOpenFixos }: { forecast: Forecast; toConfirm: number; onOpenFixos: () => void }) {
  const [open, setOpen] = useState(false)
  const neg = forecast.firstNegative
  const negBalance = neg ? forecast.points.find((p) => p.date.getTime() === neg.getTime())?.balance ?? forecast.min.balance : 0
  const last = forecast.points[forecast.points.length - 1]?.date

  return (
    <div className="section panel">
      <div className="section-head">
        <h2>Próximos 30 dias</h2>
        <span className="aside">saldo livre previsto</span>
      </div>
      {neg && forecast.move ? (
        <div className="callout bad">
          {isToday(neg) ? 'Hoje' : `No dia ${DM.format(neg)}`} a conta livre fica em <b className="num">{money(negBalance)}</b>
          {forecast.min.balance < negBalance - 0.5 && (
            <>
              {' '}
              e chega a <b className="num">{money(forecast.min.balance)}</b> no dia {DM.format(forecast.min.date)}
            </>
          )}
          . Passe uns <b className="num">{money(forecast.move)}</b> do cofrinho {forecast.moveBy && !isToday(forecast.moveBy) ? `até o dia ${DM.format(forecast.moveBy)}` : 'hoje'}.
        </div>
      ) : (
        <div className="callout ok">
          Dá para pagar tudo o que vence até {last ? DM.format(last) : 'o fim do período'} sem mexer nos cofrinhos. O menor saldo previsto é{' '}
          <b className="num">{money(forecast.min.balance)}</b>
          {isToday(forecast.min.date) ? ', hoje' : `, no dia ${DM.format(forecast.min.date)}`}.
        </div>
      )}

      <ForecastChart forecast={forecast} />

      {forecast.events.length > 0 ? (
        <div className="chips" style={{ marginTop: 8 }}>
          {forecast.events.map((e, i) => (
            <button type="button" key={i} className="chip" onClick={() => setOpen(true)}>
              {DM.format(e.date)} {e.label}{' '}
              <span className="num" style={{ color: e.amount > 0 ? 'var(--income)' : undefined }}>
                {signed(e.amount)}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="small muted">Nada previsto para sair ou entrar. Confirme suas contas fixas para a previsão ficar completa.</p>
      )}

      <div className="row" style={{ marginTop: 10, gap: 8 }}>
        <button type="button" className="btn small" onClick={() => setOpen(true)}>
          Ver detalhes
        </button>
        {toConfirm > 0 && (
          <button type="button" className="btn small" onClick={onOpenFixos}>
            Confirmar {toConfirm} {toConfirm === 1 ? 'conta fixa' : 'contas fixas'}
          </button>
        )}
      </div>

      {open && (
        <Sheet title="Próximos 30 dias" onClose={() => setOpen(false)}>
          <p className="small muted" style={{ marginTop: 0 }}>
            Começa com o que está livre nas contas hoje (<span className="num">{money(forecast.start)}</span>), sem contar os cofrinhos. Compras no cartão já estão dentro das faturas.
          </p>
          <div className="list">
            {(() => {
              let bal = forecast.start
              return forecast.events.map((e, i) => {
                bal += e.amount
                return (
                  <div key={i} className="set-row">
                    <span className="grow">
                      {e.label}
                      <div className="sub">
                        {WEEKDAY.format(e.date)}
                        {e.estimated > 0 && <> · inclui <span className="num">{money(e.estimated)}</span> estimados até a fatura fechar</>}
                      </div>
                    </span>
                    <span style={{ textAlign: 'right' }}>
                      <span className="num" style={{ fontWeight: 650, color: e.amount > 0 ? 'var(--income)' : undefined }}>
                        {signed(e.amount)}
                      </span>
                      <div className="sub num" style={{ color: bal < 0 ? 'var(--danger)' : undefined }}>
                        fica {money(bal)}
                      </div>
                    </span>
                  </div>
                )
              })
            })()}
          </div>
          <p className="small muted">A estimativa da fatura usa a sua média de compras no cartão nos últimos 60 dias. Contas que se repetem todo mês (como Unimed e salário) entram sozinhas; em Planejar, Fixos, você confirma, corrige ou tira.</p>
          <button
            type="button"
            className="btn"
            style={{ marginTop: 8 }}
            onClick={() => {
              setOpen(false)
              onOpenFixos()
            }}
          >
            Ajustar contas fixas
          </button>
        </Sheet>
      )}
    </div>
  )
}
