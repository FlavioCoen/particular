import type { Quote, QuoteItem, Settings } from '../db/types'
import {
  brl,
  dateBR,
  dateTimeBR,
  formatCnpjCpf,
  formatPhone,
  formatPlate,
  validityDate,
} from '../lib/format'
import { PAYMENT_META } from '../lib/labels'
import {
  distributeCardFee,
  quoteItemDetails,
  quoteItemIsPiece,
  quoteTotals,
  round,
  unitLabel,
} from '../lib/pricing'
import { cn } from './ui'

interface QuoteDocumentProps {
  quote: Quote
  settings: Settings
  /** Quando true, força largura fixa A4 (usado na captura do arquivo PDF). */
  fixedA4?: boolean
}

function formatUnitPrice(item: QuoteItem): string {
  if (item.kind === 'area') {
    if (quoteItemIsPiece(item)) return brl(item.total)
    return `R$ ${item.unitPrice.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    })}/cm²`
  }
  const suffix =
    item.basis === 'hour'
      ? '/h'
      : item.basis === 'fixed'
        ? ''
        : `/${unitLabel(item.basis)}`
  return `${brl(item.unitPrice)}${suffix}`
}

function SectionCard({
  title,
  children,
  className,
}: {
  title: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'pdf-avoid-break flex flex-col overflow-hidden rounded-lg border border-[#1E4D8C]/40 bg-white',
        className,
      )}
    >
      <div className="shrink-0 bg-[#0B3D75] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
        {title}
      </div>
      {children}
    </div>
  )
}

function InfoLine({
  label,
  value,
  className,
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <p className={cn('text-[11px] leading-snug text-[#1E293B]', className)}>
      <span className="font-bold text-[#0F172A]">{label}:</span>{' '}
      <span className="break-words text-[#334155]">{value || '—'}</span>
    </p>
  )
}

function ItemsSection({
  title,
  items,
  subtotalLabel,
  subtotal,
  descriptionHeader,
  qtyHeader,
  priceHeader,
  fixedA4,
}: {
  title: string
  items: QuoteItem[]
  subtotalLabel: string
  subtotal: number
  descriptionHeader: string
  qtyHeader: string
  priceHeader: string
  fixedA4: boolean
}) {
  return (
    <SectionCard title={title}>
      <div className={fixedA4 ? 'block' : 'hidden sm:block'}>
        <table className="w-full border-collapse text-left text-[11px]">
          <thead>
            <tr className="border-b border-[#CBD5E1] bg-[#E8F0FA] text-[10px] font-bold uppercase tracking-wide text-[#0B3D75]">
              <th className="w-11 px-2.5 py-1.5 text-center">Item</th>
              <th className="px-2.5 py-1.5">{descriptionHeader}</th>
              <th className="w-32 px-2.5 py-1.5">{qtyHeader}</th>
              <th className="w-28 px-2.5 py-1.5 text-right">{priceHeader}</th>
              <th className="w-24 px-2.5 py-1.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr
                key={item.id}
                className={cn(
                  'border-b border-[#E2E8F0]',
                  index % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white',
                )}
              >
                <td className="px-2.5 py-2 text-center align-top font-semibold text-[#475569]">
                  {index + 1}
                </td>
                <td className="px-2.5 py-2 align-top">
                  <p className="font-semibold text-[#0F172A]">
                    {item.description}
                    {item.variantLabel?.trim() ? (
                      <span className="font-normal text-[#475569]">
                        {' '}
                        — {item.variantLabel}
                      </span>
                    ) : null}
                  </p>
                  {item.discount > 0 ? (
                    <p className="text-[10px] text-[#B91C1C]">
                      Desconto no item: - {brl(item.discount)}
                    </p>
                  ) : null}
                </td>
                <td className="px-2.5 py-2 align-top text-[#334155]">
                  {quoteItemDetails(item)}
                </td>
                <td className="px-2.5 py-2 text-right align-top text-[#334155]">
                  {formatUnitPrice(item)}
                </td>
                <td className="px-2.5 py-2 text-right align-top font-bold text-[#0F172A]">
                  {brl(item.total)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#F1F5F9]">
              <td
                colSpan={4}
                className="px-2.5 py-1.5 text-right text-[11px] font-bold text-[#0B3D75]"
              >
                {subtotalLabel}:
              </td>
              <td className="px-2.5 py-1.5 text-right text-[11px] font-extrabold text-[#0F172A]">
                {brl(subtotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {!fixedA4 ? (
        <div className="divide-y divide-[#E2E8F0] sm:hidden">
          {items.map((item, index) => (
            <div key={item.id} className="px-3 py-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-semibold text-[#0F172A]">
                  <span className="mr-1.5 text-[#0B3D75]">{index + 1}.</span>
                  {item.description}
                  {item.variantLabel?.trim() ? (
                    <span className="font-normal text-[#475569]">
                      {' '}
                      — {item.variantLabel}
                    </span>
                  ) : null}
                </p>
                <span className="shrink-0 font-bold text-[#0F172A]">
                  {brl(item.total)}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                <span>
                  {quoteItemDetails(item)} × {formatUnitPrice(item)}
                </span>
                {item.discount > 0 ? (
                  <span className="text-[#B91C1C]">
                    Desc.: - {brl(item.discount)}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between gap-2 bg-[#F1F5F9] px-3 py-2 text-xs">
            <span className="font-bold text-[#0B3D75]">{subtotalLabel}:</span>
            <span className="font-extrabold text-[#0F172A]">
              {brl(subtotal)}
            </span>
          </div>
        </div>
      ) : null}
    </SectionCard>
  )
}

function ApprovalSeal() {
  return (
    <svg
      viewBox="0 0 84 96"
      className="h-16 w-14 shrink-0 text-[#0B3D75]"
      aria-hidden="true"
    >
      <path d="M28 56L20 90l14-8 8 10V58z" fill="#134A8E" opacity="0.92" />
      <path d="M56 56l8 34-14-8-8 10V58z" fill="#0B3D75" />
      <circle cx="42" cy="34" r="27" fill="#0B3D75" />
      <circle
        cx="42"
        cy="34"
        r="22"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeDasharray="3 2"
      />
      <circle cx="42" cy="34" r="18" fill="#134A8E" />
      <path
        d="M33 34.5l6.2 6.2 12.3-13.2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function QuoteDocument({
  quote,
  settings,
  fixedA4 = false,
}: QuoteDocumentProps) {
  const totals = quoteTotals(quote, settings.defaults.taxPct)
  const company = settings.company

  // O acréscimo do cartão é embutido nos itens para o cliente não ver juros.
  const displayItems = distributeCardFee(quote.items, totals.cardFee)
  const productItems = displayItems.filter((item) => item.kind !== 'service')
  const serviceItems = displayItems.filter((item) => item.kind === 'service')
  const productsSubtotal = round(
    productItems.reduce((sum, item) => sum + item.total, 0),
  )
  const servicesSubtotal = round(
    serviceItems.reduce((sum, item) => sum + item.total, 0),
  )

  const subtitle = quote.vehicle
    ? 'DE SERVIÇOS AUTOMOTIVOS'
    : quote.type === 'service'
      ? 'DE SERVIÇOS E PRODUTOS'
      : 'COMERCIAL DE PRODUTOS'

  const validUntil = dateBR(validityDate(quote.createdAt, quote.validityDays))

  const paymentText = (() => {
    const base = PAYMENT_META[quote.payment.method].label
    if (quote.payment.method === 'card' && quote.payment.installments > 1) {
      return totals.balance > 0
        ? `${base} em ${quote.payment.installments}x de ${brl(
            totals.installmentAmount,
          )}${totals.deposit > 0 ? ' (saldo após sinal)' : ''}`
        : `${base} · sinal cobre o total`
    }
    return base
  })()

  return (
    <div
      className={cn(
        'print-sheet mx-auto bg-white text-[#0F172A]',
        fixedA4
          ? 'w-[794px] px-8 py-7'
          : 'max-w-[210mm] px-4 py-5 shadow-xl sm:px-8 sm:py-7',
      )}
    >
      {/* Cabeçalho */}
      <header className="border-b-2 border-[#0B3D75] pb-4">
        <div
          className={cn(
            'flex gap-4',
            fixedA4
              ? 'flex-row items-start justify-between'
              : 'flex-col sm:flex-row sm:items-start sm:justify-between',
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-4">
            {company.logo ? (
              <div
                className={cn(
                  'flex shrink-0 items-center justify-start',
                  fixedA4
                    ? 'h-24 max-w-48'
                    : 'h-20 max-w-40 sm:h-24 sm:max-w-48',
                )}
              >
                <img
                  src={company.logo}
                  alt={company.name ? `Logo de ${company.name}` : 'Logo da empresa'}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : null}
            <div className="min-w-0">
              <h1
                className={cn(
                  'font-extrabold tracking-tight text-[#0B3D75] leading-none',
                  fixedA4 ? 'text-[28px]' : 'text-2xl sm:text-[28px]',
                )}
              >
                ORÇAMENTO
              </h1>
              <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#1E3A5F]">
                {subtitle}
              </p>
            </div>
          </div>

          <div
            className={cn(
              'shrink-0 rounded-lg border-[1.5px] border-[#0B3D75] bg-[#F8FAFC] px-4 py-2 text-center',
              fixedA4 ? 'min-w-[190px]' : 'sm:min-w-[190px]',
            )}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B3D75]">
              Nº do Orçamento
            </p>
            <p className="mt-0.5 text-xl font-extrabold tracking-wide text-[#0F172A]">
              {quote.number}
            </p>
            <p className="mt-1 text-[10px] text-[#334155]">
              <span className="font-semibold">Data:</span>{' '}
              {dateBR(quote.createdAt)} ·{' '}
              <span className="font-semibold">Validade:</span> {validUntil}
            </p>
          </div>
        </div>

        {/* Dados da empresa com rótulos explícitos */}
        <div
          className={cn(
            'mt-3 grid gap-x-6 gap-y-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2',
            fixedA4 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2',
          )}
        >
          <InfoLine label="Empresa" value={company.name || 'Minha Empresa'} />
          <InfoLine
            label="CNPJ/CPF"
            value={company.document ? formatCnpjCpf(company.document) : '—'}
          />
          <InfoLine label="Endereço" value={company.address || '—'} />
          <InfoLine
            label="Telefone/WhatsApp"
            value={company.phone ? formatPhone(company.phone) : '—'}
          />
          <InfoLine
            label="E-mail"
            value={company.email || '—'}
            className={fixedA4 ? 'col-span-2' : 'sm:col-span-2'}
          />
        </div>
      </header>

      {/* Dados do Cliente e do Veículo */}
      <section
        className={cn(
          'mt-4 grid gap-3',
          quote.vehicle
            ? fixedA4
              ? 'grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2'
            : 'grid-cols-1',
        )}
      >
        <SectionCard title="Dados do Cliente">
          <div
            className={cn(
              'p-3',
              quote.vehicle
                ? 'space-y-1'
                : fixedA4
                  ? 'grid grid-cols-2 gap-x-6 gap-y-1'
                  : 'grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2',
            )}
          >
            <InfoLine label="Nome" value={quote.client.name || '—'} />
            <InfoLine
              label="CPF/CNPJ"
              value={
                quote.client.document
                  ? formatCnpjCpf(quote.client.document)
                  : '—'
              }
            />
            <InfoLine
              label="Telefone/WhatsApp"
              value={
                quote.client.phone ? formatPhone(quote.client.phone) : '—'
              }
            />
            <InfoLine label="E-mail" value={quote.client.email || '—'} />
            <InfoLine
              label="Endereço"
              value={quote.client.address || '—'}
              className={
                !quote.vehicle ? (fixedA4 ? 'col-span-2' : 'sm:col-span-2') : ''
              }
            />
          </div>
        </SectionCard>

        {quote.vehicle ? (
          <SectionCard title="Dados do Veículo">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 p-3">
              <InfoLine label="Marca" value={quote.vehicle.brand || '—'} />
              <InfoLine label="Modelo" value={quote.vehicle.model || '—'} />
              <InfoLine label="Ano" value={quote.vehicle.year || '—'} />
              <InfoLine
                label="Placa"
                value={
                  quote.vehicle.plate ? formatPlate(quote.vehicle.plate) : '—'
                }
              />
              <InfoLine
                label="Cor"
                value={quote.vehicle.color || '—'}
                className="col-span-2"
              />
            </div>
          </SectionCard>
        ) : null}
      </section>

      {/* Tabelas separadas: Produtos/Materiais e Serviços/Mão de Obra */}
      <div className="mt-4 space-y-3.5">
        {productItems.length > 0 ? (
          <ItemsSection
            title="Produtos e Materiais"
            items={productItems}
            subtotalLabel="Subtotal de produtos e materiais"
            subtotal={productsSubtotal}
            descriptionHeader="Descrição"
            qtyHeader="Qtd."
            priceHeader="Valor unitário"
            fixedA4={fixedA4}
          />
        ) : null}

        {serviceItems.length > 0 ? (
          <ItemsSection
            title="Serviços e Mão de Obra"
            items={serviceItems}
            subtotalLabel="Subtotal de mão de obra"
            subtotal={servicesSubtotal}
            descriptionHeader="Serviço"
            qtyHeader="Tempo / Qtd."
            priceHeader="Valor"
            fixedA4={fixedA4}
          />
        ) : null}

        {quote.items.length === 0 ? (
          <SectionCard title="Itens do Orçamento">
            <p className="px-3 py-4 text-center text-xs text-[#64748B]">
              Nenhum item lançado neste orçamento.
            </p>
          </SectionCard>
        ) : null}
      </div>

      {/* Resumo + Condições */}
      <section
        className={cn(
          'mt-4 grid gap-3',
          fixedA4 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2',
        )}
      >
        <SectionCard title="Resumo">
          <div className="flex flex-1 flex-col justify-between gap-3 p-3 text-[11px]">
            <div className="space-y-1">
              {productsSubtotal > 0 || serviceItems.length === 0 ? (
                <SummaryRow
                  label="Produtos e materiais:"
                  value={brl(productsSubtotal)}
                />
              ) : null}
              {servicesSubtotal > 0 ? (
                <SummaryRow
                  label="Mão de obra:"
                  value={brl(servicesSubtotal)}
                />
              ) : null}
              {totals.shipping > 0 ? (
                <SummaryRow
                  label="Deslocamento:"
                  value={brl(totals.shipping)}
                />
              ) : null}
              {totals.discount > 0 ? (
                <SummaryRow
                  label="Desconto:"
                  value={`- ${brl(totals.discount)}`}
                  valueClassName="text-[#B91C1C]"
                />
              ) : null}
            </div>

            <div className="rounded-md border border-[#CBD5E1] bg-[#EEF4FB] px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#0B3D75]">
                  Total do Orçamento:
                </span>
                <span className="text-lg font-extrabold text-[#0F172A]">
                  {brl(totals.total)}
                </span>
              </div>
              {totals.deposit > 0 ? (
                <div className="mt-1.5 space-y-0.5 border-t border-[#CBD5E1] pt-1">
                  <SummaryRow label="Sinal / Entrada:" value={brl(totals.deposit)} />
                  <SummaryRow
                    label="Saldo restante:"
                    value={brl(totals.balance)}
                    valueClassName="font-bold text-[#0F172A]"
                  />
                </div>
              ) : null}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Condições">
          <div className="flex-1 space-y-1 p-3">
            <InfoLine label="Forma de pagamento" value={paymentText} />
            <InfoLine
              label="Validade do orçamento"
              value={`${validUntil} (${quote.validityDays} dia(s))`}
            />
            <InfoLine
              label="Prazo de entrega"
              value={
                quote.deliveryDays > 0
                  ? `${quote.deliveryDays} dia(s)`
                  : 'Imediata'
              }
            />
            <p className="pt-0.5 text-[11px] leading-snug text-[#1E293B]">
              <span className="font-bold text-[#0F172A]">Observações:</span>{' '}
              <span className="whitespace-pre-line text-[#334155]">
                {quote.notes?.trim() || '—'}
              </span>
            </p>
          </div>
        </SectionCard>
      </section>

      {/* Aprovação e Assinaturas */}
      <section className="pdf-avoid-break mt-4 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B3D75]">
              Aprovação
            </p>
            <p className="mt-0.5 text-[11px] text-[#334155]">
              Declaro estar de acordo com os produtos, serviços e valores
              apresentados neste orçamento.
            </p>

            <div
              className={cn(
                'mt-4 grid gap-x-6 gap-y-3 text-[11px] text-[#334155]',
                fixedA4
                  ? 'grid-cols-[1fr_175px]'
                  : 'grid-cols-1 sm:grid-cols-[1fr_175px]',
              )}
            >
              <div className="flex items-end gap-2">
                <span className="shrink-0 font-semibold text-[#0F172A]">
                  Cliente:
                </span>
                <span className="min-h-[16px] flex-1 border-b border-[#64748B] pb-0.5 text-[10px] text-[#475569]">
                  {quote.client.name}
                </span>
              </div>
              <div className="flex items-end gap-2">
                <span className="shrink-0 font-semibold text-[#0F172A]">
                  Data:
                </span>
                <span className="flex flex-1 items-end justify-center gap-1 pb-0.5 text-[10px] tracking-widest text-[#64748B]">
                  <span className="inline-block w-8 border-b border-[#64748B]" />
                  /
                  <span className="inline-block w-8 border-b border-[#64748B]" />
                  /
                  <span className="inline-block w-11 border-b border-[#64748B]" />
                </span>
              </div>
            </div>

            <div
              className={cn(
                'mt-4 grid gap-x-6 gap-y-3 text-[11px] text-[#334155]',
                fixedA4 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2',
              )}
            >
              <div className="flex items-end gap-2">
                <span className="shrink-0 font-semibold text-[#0F172A]">
                  Assinatura/aprovação:
                </span>
                <span className="min-h-[16px] flex-1 border-b border-[#64748B]" />
              </div>
              <div className="flex items-end gap-2">
                <span className="shrink-0 font-semibold text-[#0F172A]">
                  Responsável:
                </span>
                <span className="min-h-[16px] flex-1 border-b border-[#64748B] pb-0.5 text-[10px] text-[#475569]">
                  {company.name || ''}
                </span>
              </div>
            </div>
          </div>

          <div className={fixedA4 ? 'block' : 'hidden sm:block'}>
            <ApprovalSeal />
          </div>
        </div>
      </section>

      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#64748B]">
        <span>
          Orçamento {quote.number} · Emitido em {dateTimeBR(quote.createdAt)}
        </span>
        <span>Válido até {validUntil}</span>
      </footer>
    </div>
  )
}

function SummaryRow({
  label,
  value,
  valueClassName,
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[#334155]">{label}</span>
      <span className={cn('font-semibold text-[#0F172A]', valueClassName)}>
        {value}
      </span>
    </div>
  )
}
