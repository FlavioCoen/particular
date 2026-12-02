import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { useDataQuery } from '../data/hooks'
import { getQuote, getSettings } from '../data/repo'
import { brl, dateBR, dateTimeBR, formatCnpjCpf, formatPhone, formatPlate, validityDate } from '../lib/format'
import { PAYMENT_META, TYPE_META } from '../lib/labels'
import { quoteItemDetails, quoteTotals, unitLabel } from '../lib/pricing'
import { Button } from '../components/ui'

export default function PrintQuote() {
  const { id } = useParams()
  const quote = useDataQuery(
    () => (id ? getQuote(id) : Promise.resolve(null)),
    [id],
  )
  const settings = useDataQuery(getSettings, [])

  useEffect(() => {
    if (!quote) return
    const previous = document.title
    document.title = `Orcamento-${quote.number}`
    return () => {
      document.title = previous
    }
  }, [quote])

  if (quote === undefined || !settings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm text-slate-500">Preparando impressão…</p>
      </div>
    )
  }

  if (quote === null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100">
        <p className="text-sm text-slate-600">Orçamento não encontrado.</p>
        <Link to="/orcamentos">
          <Button variant="secondary">Voltar</Button>
        </Link>
      </div>
    )
  }

  const totals = quoteTotals(quote, settings.defaults.taxPct)
  const company = settings.company

  return (
    <div className="print-root min-h-screen bg-slate-200 px-3 py-6 sm:px-6">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-2 px-1 sm:px-4">
        <Link to={`/orcamentos/${quote.id}`}>
          <Button variant="secondary">
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Button>
        </Link>
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          Imprimir / Salvar PDF
        </Button>
      </div>

      <div className="print-sheet mx-auto max-w-[210mm] bg-white px-5 py-6 text-slate-800 shadow-xl sm:px-10 sm:py-10">
        <header className="flex flex-col gap-4 border-b-2 border-slate-800 pb-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="flex items-start gap-3">
            {company.logo ? (
              <div className="flex h-16 w-28 shrink-0 items-center justify-center sm:h-20 sm:w-36">
                <img
                  src={company.logo}
                  alt={company.name ? `Logo de ${company.name}` : 'Logo da empresa'}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : null}
            <div>
              <p className="text-lg font-bold leading-tight text-slate-900">
                {company.name || 'Minha Empresa'}
              </p>
              {company.document ? (
                <p className="text-xs text-slate-600">
                  {formatCnpjCpf(company.document)}
                </p>
              ) : null}
              {company.address ? (
                <p className="mt-1 max-w-64 text-xs text-slate-600">
                  {company.address}
                </p>
              ) : null}
              <p className="mt-1 text-xs text-slate-600">
                {[company.phone, company.email].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs font-medium uppercase tracking-widest text-slate-500">
              Orçamento
            </p>
            <p className="text-2xl font-bold text-slate-900">{quote.number}</p>
            <p className="mt-1 text-xs text-slate-600">
              Emissão: {dateBR(quote.createdAt)}
            </p>
            <p className="text-xs text-slate-600">
              Validade: {dateBR(validityDate(quote.createdAt, quote.validityDays))}
            </p>
            <p className="text-xs text-slate-600">
              {TYPE_META[quote.type].label}
            </p>
          </div>
        </header>

        <section className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Cliente
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {quote.client.name}
            </p>
            <p className="text-xs text-slate-600">
              {quote.client.phone ? formatPhone(quote.client.phone) : '—'}
            </p>
            {quote.client.document ? (
              <p className="text-xs text-slate-600">
                {formatCnpjCpf(quote.client.document)}
              </p>
            ) : null}
            {quote.client.email ? (
              <p className="text-xs text-slate-600">{quote.client.email}</p>
            ) : null}
            {quote.client.address ? (
              <p className="text-xs text-slate-600">{quote.client.address}</p>
            ) : null}
          </div>
          {quote.vehicle ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                Veículo
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {[quote.vehicle.brand, quote.vehicle.model]
                  .filter(Boolean)
                  .join(' ') || 'Veículo'}
              </p>
              <p className="text-xs text-slate-600">
                Placa {formatPlate(quote.vehicle.plate) || '—'}
              </p>
              <p className="text-xs text-slate-600">
                {[quote.vehicle.year, quote.vehicle.color]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </p>
            </div>
          ) : null}
        </section>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-y border-slate-300 bg-slate-100 text-[10px] uppercase tracking-wide text-slate-600">
              <th className="px-2 py-2 font-semibold">#</th>
              <th className="px-2 py-2 font-semibold">Descrição</th>
              <th className="px-2 py-2 font-semibold">Qtd / medidas</th>
              <th className="px-2 py-2 text-right font-semibold">Unitário</th>
              <th className="px-2 py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {quote.items.map((item, index) => (
              <tr key={item.id} className="border-b border-slate-200">
                <td className="px-2 py-2 align-top text-slate-500">
                  {index + 1}
                </td>
                <td className="px-2 py-2 align-top">
                  <p className="font-medium text-slate-900">
                    {item.description}
                    {item.variantLabel?.trim() ? (
                      <span className="font-normal text-slate-600">
                        {' '}
                        — {item.variantLabel}
                      </span>
                    ) : null}
                  </p>
                </td>
                <td className="px-2 py-2 align-top text-slate-600">
                  {quoteItemDetails(item)}
                </td>
                <td className="px-2 py-2 align-top text-right text-slate-600">
                  {item.kind === 'area'
                    ? `R$ ${item.unitPrice.toLocaleString('pt-BR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 6,
                      })}/cm²`
                    : `${brl(item.unitPrice)}${
                        item.basis === 'hour'
                          ? '/h'
                          : item.basis === 'fixed'
                            ? ''
                            : `/${unitLabel(item.basis)}`
                      }`}
                </td>
                <td className="px-2 py-2 align-top text-right font-semibold text-slate-900">
                  {brl(item.total)}
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>

        <section className="mt-5 flex justify-end">
          <div className="w-72 space-y-1 text-xs">
            <Line label="Subtotal" value={brl(totals.itemsSubtotal)} />
            {totals.discount > 0 ? (
              <Line label="Desconto" value={`- ${brl(totals.discount)}`} />
            ) : null}
            {totals.shipping > 0 ? (
              <Line label="Deslocamento" value={brl(totals.shipping)} />
            ) : null}
            {totals.cardFee > 0 ? (
              <Line
                label="Acréscimo cartão"
                value={brl(totals.cardFee)}
              />
            ) : null}
            <div className="my-1 border-t border-slate-300" />
            <div className="flex items-center justify-between gap-3 text-base">
              <span className="font-semibold text-slate-900">Total</span>
              <span className="font-bold text-slate-900">
                {brl(totals.total)}
              </span>
            </div>
            {totals.deposit > 0 ? (
              <>
                <Line label="Sinal" value={brl(totals.deposit)} />
                <Line label="Saldo" value={brl(totals.balance)} />
              </>
            ) : null}
          </div>
        </section>

        <section className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 text-xs sm:grid-cols-2 sm:gap-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Pagamento
            </p>
            <p className="mt-1 text-slate-700">
              {PAYMENT_META[quote.payment.method].label}
              {quote.payment.method === 'card' &&
              quote.payment.installments > 1
                ? ` em ${quote.payment.installments}x de ${brl(
                    totals.total / quote.payment.installments,
                  )}`
                : ''}
            </p>
            {quote.payment.deposit > 0 ? (
              <p className="text-slate-700">
                Sinal de {brl(quote.payment.deposit)} · Saldo de{' '}
                {brl(totals.balance)}
              </p>
            ) : null}
            <p className="mt-2 text-slate-700">
              Prazo de entrega:{' '}
              {quote.deliveryDays > 0
                ? `${quote.deliveryDays} dia(s)`
                : 'imediata'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Observações
            </p>
            <p className="mt-1 whitespace-pre-line text-slate-700">
              {quote.notes || '—'}
            </p>
          </div>
        </section>

        <section className="mt-8 grid grid-cols-2 gap-10 text-xs text-slate-600">
          <div className="border-t border-slate-400 pt-2 text-center">
            Assinatura do cliente
          </div>
          <div className="border-t border-slate-400 pt-2 text-center">
            {company.name || 'Responsável'}
          </div>
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-[10px] text-slate-400">
          Orçamento {quote.number} · emitido em{' '}
          {dateTimeBR(quote.createdAt)} · validade{' '}
          {dateBR(validityDate(quote.createdAt, quote.validityDays))}
        </footer>
      </div>
    </div>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-600">{label}</span>
      <span className="font-medium text-slate-800">{value}</span>
    </div>
  )
}
