import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarDays,
  Car,
  Check,
  CircleDollarSign,
  Copy,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  Pencil,
  Printer,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { newId } from '../db/db'
import { useDataQuery } from '../data/hooks'
import {
  deleteQuote,
  getQuote,
  getSettings,
  updateQuote,
} from '../data/repo'
import type { Quote, QuoteItem, QuoteStatus, Settings } from '../db/types'
import {
  brl,
  dateBR,
  dateTimeBR,
  formatCnpjCpf,
  formatPhone,
  formatPlate,
  isExpired,
  nowIso,
  percent,
  validityDate,
} from '../lib/format'
import { PAYMENT_META, STATUS_META, TYPE_META } from '../lib/labels'
import { useConfirm } from '../lib/confirm'
import {
  quoteItemDetails,
  quoteItemIsPiece,
  quoteTotals,
  unitLabel,
} from '../lib/pricing'
import { nextQuoteNumber, persistQuote } from '../lib/quotes'
import { useQuotePdfActions } from '../lib/useQuotePdf'
import { CompanyLogo } from '../components/CompanyLogo'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  PageHeader,
  cn,
} from '../components/ui'

function itemUnitPriceLabel(item: QuoteItem): string {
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

export default function QuoteView() {
  const { id } = useParams()
  const navigate = useNavigate()
  const quote = useDataQuery(
    () => (id ? getQuote(id) : Promise.resolve(null)),
    [id],
  )
  const settings = useDataQuery(getSettings, [])

  if (quote === undefined || !settings) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Carregando orçamento…</p>
      </div>
    )
  }

  if (quote === null) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-900">
          Orçamento não encontrado
        </p>
        <Link to="/orcamentos" className="mt-4">
          <Button variant="secondary">
            <ArrowLeft className="h-4 w-4" />
            Voltar para a lista
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <QuoteDetail
      quote={quote}
      settings={settings}
      onNavigate={navigate}
    />
  )
}

function QuoteDetail({
  quote,
  settings,
  onNavigate,
}: {
  quote: Quote
  settings: Settings
  onNavigate: (path: string) => void
}) {
  const confirm = useConfirm()
  const taxPct = settings.defaults.taxPct
  const companyName = settings.company.name
  const companyLogo = settings.company.logo
  const totals = quoteTotals(quote, taxPct)
  const displayItems = quote.items
  const status = STATUS_META[quote.status]
  const expired =
    (quote.status === 'draft' || quote.status === 'sent') &&
    isExpired(quote.createdAt, quote.validityDays)
  const { busy, notice, error, downloadPdf, sendWhatsAppPdf } =
    useQuotePdfActions()

  async function updateStatus(next: QuoteStatus) {
    const now = nowIso()
    await updateQuote(quote.id, {
      status: next,
      updatedAt: now,
      ...(next === 'approved' ? { approvedAt: now } : {}),
      ...(next === 'sent' ? { sentAt: now } : {}),
    })
  }

  async function markSentIfDraft() {
    if (quote.status !== 'draft') return
    await updateQuote(quote.id, {
      status: 'sent',
      sentAt: nowIso(),
      updatedAt: nowIso(),
    })
  }

  async function handleWhatsApp() {
    await sendWhatsAppPdf(quote, settings, markSentIfDraft)
  }

  async function handleDuplicate() {
    const now = nowIso()
    const copy: Quote = {
      ...quote,
      id: newId(),
      number: await nextQuoteNumber(),
      status: 'draft',
      clientId: null,
      vehicleId: null,
      items: quote.items.map((item) => ({ ...item, id: newId() })),
      createdAt: now,
      updatedAt: now,
      sentAt: null,
      approvedAt: null,
    }
    const saved = await persistQuote(copy)
    onNavigate(`/orcamentos/${saved.id}/editar`)
  }

  async function handleDelete() {
    const confirmed = await confirm({
      title: 'Excluir orçamento',
      message: `Excluir o orçamento ${quote.number}?\n\nEssa ação não pode ser desfeita.`,
    })
    if (!confirmed) return
    await deleteQuote(quote.id)
    onNavigate('/orcamentos')
  }

  const canApprove = quote.status === 'draft' || quote.status === 'sent'
  const canReject = quote.status === 'draft' || quote.status === 'sent'
  const canComplete = quote.status === 'approved'
  const canReopen =
    quote.status === 'rejected' ||
    quote.status === 'canceled' ||
    quote.status === 'completed'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          to="/orcamentos"
          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Orçamentos
        </Link>
        <span className="text-slate-300">/</span>
        <span className="font-medium text-slate-700">{quote.number}</span>
      </div>

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {quote.client.name}
            <Badge className={status.badge}>{status.label}</Badge>
            {expired ? (
              <Badge className="bg-red-50 text-red-700 ring-red-200">
                Vencido
              </Badge>
            ) : null}
          </span>
        }
        subtitle={`${quote.number} · ${TYPE_META[quote.type].label} · criado em ${dateTimeBR(quote.createdAt)}`}
        actions={
          <>
            <Link to={`/orcamentos/${quote.id}/editar`}>
              <Button variant="secondary">
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
            </Link>
            <Link to={`/orcamentos/${quote.id}/imprimir`} target="_blank">
              <Button variant="secondary">
                <Printer className="h-4 w-4" />
                Ver / Imprimir
              </Button>
            </Link>
            <Button
              variant="secondary"
              disabled={busy !== null}
              onClick={() => void downloadPdf(quote, settings)}
            >
              {busy === 'download' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Baixar PDF
            </Button>
            <Button
              variant="success"
              disabled={busy !== null}
              onClick={() => void handleWhatsApp()}
            >
              {busy === 'whatsapp' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4" />
              )}
              Enviar PDF no WhatsApp
            </Button>
          </>
        }
      />

      {notice ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Status:</span>
            <Badge className={status.badge}>{status.label}</Badge>
            {quote.sentAt ? (
              <span className="text-xs text-slate-400">
                enviado em {dateBR(quote.sentAt)}
              </span>
            ) : null}
            {quote.approvedAt ? (
              <span className="text-xs text-slate-400">
                aprovado em {dateBR(quote.approvedAt)}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {quote.status === 'draft' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => updateStatus('sent')}
              >
                <FileText className="h-3.5 w-3.5" />
                Marcar enviado
              </Button>
            ) : null}
            {canApprove ? (
              <Button
                variant="success"
                size="sm"
                onClick={() => updateStatus('approved')}
              >
                <Check className="h-3.5 w-3.5" />
                Aprovar
              </Button>
            ) : null}
            {canReject ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => updateStatus('rejected')}
              >
                <X className="h-3.5 w-3.5" />
                Recusar
              </Button>
            ) : null}
            {canComplete ? (
              <Button
                variant="success"
                size="sm"
                onClick={() => updateStatus('completed')}
              >
                <Check className="h-3.5 w-3.5" />
                Concluir
              </Button>
            ) : null}
            {canReopen ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => updateStatus('draft')}
              >
                Reabrir
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={handleDuplicate}>
              <Copy className="h-3.5 w-3.5" />
              Duplicar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDelete}
              className="text-red-500 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <div className="grid gap-6 sm:grid-cols-2">
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <User className="h-4 w-4 text-slate-400" />
                    Cliente
                  </span>
                }
              />
              <div className="space-y-1.5 p-5 text-sm">
                <p className="font-semibold text-slate-900">
                  {quote.client.name}
                </p>
                <p className="text-slate-600">
                  {quote.client.phone
                    ? formatPhone(quote.client.phone)
                    : 'Sem telefone'}
                </p>
                {quote.client.document ? (
                  <p className="text-slate-500">
                    {formatCnpjCpf(quote.client.document)}
                  </p>
                ) : null}
                {quote.client.email ? (
                  <p className="break-all text-slate-500">
                    {quote.client.email}
                  </p>
                ) : null}
                {quote.client.address ? (
                  <p className="text-slate-500">{quote.client.address}</p>
                ) : null}
              </div>
            </Card>

            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <Car className="h-4 w-4 text-slate-400" />
                    Veículo
                  </span>
                }
              />
              <div className="p-5 text-sm">
                {quote.vehicle ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-slate-900">
                      {[quote.vehicle.brand, quote.vehicle.model]
                        .filter(Boolean)
                        .join(' ') || 'Veículo'}
                    </p>
                    <p className="text-slate-600">
                      Placa {formatPlate(quote.vehicle.plate) || '—'}
                    </p>
                    <p className="text-slate-500">
                      {[quote.vehicle.year, quote.vehicle.color]
                        .filter(Boolean)
                        .join(' · ') || 'Sem ano/cor'}
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-500">
                    Sem veículo — venda direta no balcão.
                  </p>
                )}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Itens"
              description={`${quote.items.length} item(ns)`}
            />
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-brand-200 bg-brand-100 text-[11px] uppercase tracking-wide text-brand-700">
                    <th className="px-5 py-2.5 font-medium">Descrição</th>
                    <th className="px-5 py-2.5 font-medium">Detalhes</th>
                    <th className="px-5 py-2.5 text-right font-medium">
                      Preço
                    </th>
                    <th className="px-5 py-2.5 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-100/80">
                  {displayItems.map((item) => (
                    <tr
                      key={item.id}
                      className="odd:bg-white even:bg-brand-50/50"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {item.description}
                          {item.variantLabel?.trim() ? (
                            <span className="font-normal text-slate-600">
                              {' '}
                              — {item.variantLabel}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.kind === 'area'
                            ? quoteItemIsPiece(item)
                              ? 'Peça'
                              : 'Material por área'
                            : item.kind === 'service'
                              ? 'Serviço'
                              : 'Produto'}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {quoteItemDetails(item)}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600">
                        {itemUnitPriceLabel(item)}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900">
                        {brl(item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-brand-100/80 md:hidden">
              {displayItems.map((item) => (
                <div key={item.id} className="px-4 py-3">
                  <p className="text-sm font-medium text-slate-900">
                    {item.description}
                    {item.variantLabel?.trim() ? (
                      <span className="font-normal text-slate-600">
                        {' '}
                        — {item.variantLabel}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-slate-500">
                    {quoteItemDetails(item)}
                  </p>
                  <div className="mt-1 flex items-end justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      {itemUnitPriceLabel(item)}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {brl(item.total)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {quote.notes ? (
              <div className="border-t border-slate-100 px-5 py-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Observações
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-600">
                  {quote.notes}
                </p>
              </div>
            ) : null}
          </Card>
        </div>

        <aside className="space-y-4 self-start xl:sticky xl:top-6">
          <Card>
            <CardHeader title="Resumo" />
            <div className="space-y-2 p-5">
              <Row label="Subtotal" value={brl(totals.itemsSubtotal)} />
              {totals.discount > 0 ? (
                <Row
                  label="Desconto"
                  value={`- ${brl(totals.discount)}`}
                  tone="text-red-600"
                />
              ) : null}
              {totals.shipping > 0 ? (
                <Row label="Deslocamento" value={brl(totals.shipping)} />
              ) : null}
              {totals.cardFee > 0 ? (
                <Row
                  label="Juros do cartão (nos itens)"
                  value={brl(totals.cardFee)}
                />
              ) : null}
              <div className="my-3 border-t border-slate-100" />
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-slate-900">
                  Total
                </span>
                <span className="text-xl font-bold text-slate-900">
                  {brl(totals.total)}
                </span>
              </div>
              {totals.deposit > 0 ? (
                <>
                  <Row label="Sinal" value={brl(totals.deposit)} />
                  <Row label="Saldo" value={brl(totals.balance)} strong />
                </>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <CircleDollarSign className="h-4 w-4 text-slate-400" />
                  Pagamento
                </span>
              }
            />
            <div className="space-y-2 p-5 text-sm">
              <Row
                label="Forma"
                value={PAYMENT_META[quote.payment.method].label}
              />
              {quote.payment.method === 'card' &&
              quote.payment.installments > 1 ? (
                <Row
                  label="Parcelas"
                  value={
                    totals.balance > 0
                      ? `${quote.payment.installments}x de ${brl(
                          totals.installmentAmount,
                        )}${
                          totals.deposit > 0 ? ' (saldo após o sinal)' : ''
                        }`
                      : 'Sinal cobre o total'
                  }
                />
              ) : null}
              {totals.deposit > 0 ? (
                <Row label="Sinal" value={brl(totals.deposit)} />
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-slate-400" />
                  Prazos
                </span>
              }
            />
            <div className="space-y-2 p-5 text-sm">
              <Row
                label="Entrega"
                value={
                  quote.deliveryDays > 0
                    ? `${quote.deliveryDays} dia(s)`
                    : 'Imediata'
                }
              />
              <Row
                label="Validade"
                value={dateBR(
                  validityDate(quote.createdAt, quote.validityDays),
                )}
              />
            </div>
          </Card>

          <Card className="border-brand-200/70 bg-brand-50/60">
            <CardHeader title="Análise interna" description="Não vai no PDF." />
            <div className="space-y-2 p-5">
              {totals.machineFee > 0 ? (
                <>
                  <Row label="Valor à vista (base)" value={brl(totals.base)} />
                  <Row
                    label="Taxa da maquininha"
                    value={`- ${brl(totals.machineFee)}`}
                    tone="text-red-600"
                  />
                  <Row
                    label="Líquido na conta"
                    value={brl(totals.netReceived)}
                    strong
                  />
                  <div className="my-1 border-t border-brand-200/60" />
                </>
              ) : null}
              <Row label="Custo dos itens" value={brl(totals.cost)} />
              <Row
                label={`Imposto (${percent(taxPct)})`}
                value={brl(totals.tax)}
              />
              <Row
                label="Lucro estimado"
                value={brl(totals.profit)}
                tone={totals.profit >= 0 ? 'text-emerald-700' : 'text-red-600'}
                strong
              />
              <Row
                label="Margem"
                value={percent(totals.marginPct)}
                tone={
                  totals.marginPct >= 0 ? 'text-emerald-700' : 'text-red-600'
                }
              />
            </div>
          </Card>

          <div className="flex items-center justify-center gap-2">
            <CompanyLogo
              logo={companyLogo}
              name={companyName}
              className="h-5 max-w-16 opacity-80"
            />
            <p className="text-center text-[11px] text-slate-400">
              {companyName}
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  tone,
  strong,
}: {
  label: string
  value: string
  tone?: string
  strong?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-slate-500">{label}</span>
      <span
        className={cn(
          'text-sm text-slate-700',
          tone,
          strong ? 'font-semibold' : 'font-medium',
        )}
      >
        {value}
      </span>
    </div>
  )
}
