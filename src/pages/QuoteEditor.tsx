import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Info,
  Plus,
  Save,
  Search,
  Store,
  Trash2,
  Wrench,
} from 'lucide-react'
import { newId } from '../db/db'
import { useDataQuery } from '../data/hooks'
import {
  getQuote,
  getSettings,
  listClients,
  listProducts,
  listVehicles,
} from '../data/repo'
import type {
  Client,
  PaymentMethod,
  PriceBasis,
  Product,
  ProductCategory,
  Quote,
  QuoteClient,
  QuoteItem,
  QuotePayment,
  QuoteType,
  QuoteVehicle,
  Settings,
  Vehicle,
} from '../db/types'
import {
  brl,
  decimal,
  formatCnpjCpf,
  formatPhone,
  formatPlate,
  normalizePlate,
  nowIso,
  onlyDigits,
  percent,
  safeNumber,
} from '../lib/format'
import { PAYMENT_META } from '../lib/labels'
import {
  cardFeePctFor,
  itemCostTotal,
  itemTotal,
  productCostPerBasis,
  productSalePrice,
  quoteTotals,
  round,
  unitLabel,
} from '../lib/pricing'
import {
  allCategoryNames,
  brandNamesForCategory,
  hasUnbrandedInCategory,
  hasUncategorizedProducts,
  productsInCategoryAndBrand,
  splitCategoryPath,
  UNBRANDED_KEY,
} from '../lib/categories'
import { fold } from '../lib/format'
import { nextQuoteNumber, persistQuote } from '../lib/quotes'
import {
  findVariant,
  productHasVariants,
  variantLabelFromSelections,
  variantOptionsFromSelections,
} from '../lib/variants'
import {
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  Select,
  Textarea,
  cn,
} from '../components/ui'

interface QuoteDraft {
  type: QuoteType
  client: QuoteClient
  vehicle: QuoteVehicle
  includeVehicle: boolean
  items: QuoteItem[]
  deliveryDays: number
  validityDays: number
  shipping: number
  discount: number
  notes: string
  payment: QuotePayment
  createdAt: string
}

function emptyClient(): QuoteClient {
  return { name: '', phone: '', document: '', email: '', address: '' }
}

function emptyVehicle(): QuoteVehicle {
  return { plate: '', brand: '', model: '', year: '', color: '' }
}

function emptyDraft(settings: Settings): QuoteDraft {
  return {
    type: 'counter',
    client: emptyClient(),
    vehicle: emptyVehicle(),
    includeVehicle: false,
    items: [],
    deliveryDays: 0,
    validityDays: settings.defaults.validityDays,
    shipping: settings.defaults.shippingFee,
    discount: 0,
    notes: '',
    payment: {
      method: 'pix',
      installments: 1,
      deposit: 0,
      cardFeePct: 0,
      passCardFee: true,
    },
    createdAt: nowIso(),
  }
}

function fromQuote(quote: Quote): QuoteDraft {
  return {
    type: quote.type,
    client: { ...quote.client },
    vehicle: quote.vehicle ? { ...quote.vehicle } : emptyVehicle(),
    includeVehicle: Boolean(quote.vehicle),
    items: quote.items.map((item) => ({ ...item })),
    deliveryDays: quote.deliveryDays,
    validityDays: quote.validityDays,
    shipping: quote.shipping,
    discount: quote.discount,
    notes: quote.notes,
    payment: { ...quote.payment },
    createdAt: quote.createdAt,
  }
}

export default function QuoteEditorPage() {
  const { id } = useParams()
  return <QuoteEditor key={id ?? 'new'} id={id ?? null} />
}

function QuoteEditor({ id }: { id: string | null }) {
  const navigate = useNavigate()
  const settings = useDataQuery(getSettings, [])
  const existingQuery = useDataQuery(
    () => (id ? getQuote(id) : Promise.resolve(null)),
    [id],
  )
  const products = useDataQuery(listProducts, [])
  const clients = useDataQuery(listClients, [])
  const vehicles = useDataQuery(listVehicles, [])

  const [draft, setDraft] = useState<QuoteDraft | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [lastAdded, setLastAdded] = useState<{
    id: string
    name: string
  } | null>(null)

  const existing = existingQuery ?? null

  useEffect(() => {
    if (!settings) return
    if (existingQuery === undefined) return
    if (draft !== null) return
    if (id && !existing) {
      setNotFound(true)
      return
    }
    setDraft(existing ? fromQuote(existing) : emptyDraft(settings))
  }, [settings, existingQuery, existing, id, draft])

  useEffect(() => {
    if (!lastAdded) return
    const timer = window.setTimeout(() => setLastAdded(null), 6000)
    return () => window.clearTimeout(timer)
  }, [lastAdded])

  const taxPct = settings?.defaults.taxPct ?? 0
  const cardFees = settings?.defaults.cardFees ?? []
  const categories = settings?.defaults.categories ?? []

  const totals = useMemo(() => {
    if (!draft) return null
    return quoteTotals(
      {
        items: draft.items,
        discount: draft.discount,
        shipping: draft.shipping,
        payment: draft.payment,
      },
      taxPct,
    )
  }, [draft, taxPct])

  const activeProducts = useMemo(
    () => (products ?? []).filter((product) => product.active),
    [products],
  )

  if (notFound) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-900">
          Orçamento não encontrado
        </p>
        <p className="mt-1 text-sm text-slate-500">
          Ele pode ter sido excluído ou o link está incorreto.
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

  if (!draft || !settings || !totals) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Carregando orçamento…</p>
      </div>
    )
  }

  function patch(values: Partial<QuoteDraft>) {
    setDraft((current) => (current ? { ...current, ...values } : current))
  }

  function patchClient(values: Partial<QuoteClient>) {
    setDraft((current) =>
      current ? { ...current, client: { ...current.client, ...values } } : current,
    )
  }

  function patchVehicle(values: Partial<QuoteVehicle>) {
    setDraft((current) =>
      current
        ? { ...current, vehicle: { ...current.vehicle, ...values } }
        : current,
    )
  }

  function patchPayment(values: Partial<QuotePayment>) {
    setDraft((current) =>
      current
        ? { ...current, payment: { ...current.payment, ...values } }
        : current,
    )
  }

  function changePaymentMethod(method: PaymentMethod) {
    setDraft((current) => {
      if (!current) return current
      const pass = current.payment.passCardFee !== false
      return {
        ...current,
        payment: {
          ...current.payment,
          method,
          cardFeePct:
            method === 'card' && pass
              ? cardFeePctFor(cardFees, current.payment.installments)
              : 0,
        },
      }
    })
  }

  function changeInstallments(installments: number) {
    setDraft((current) => {
      if (!current) return current
      return {
        ...current,
        payment: {
          ...current.payment,
          installments,
          cardFeePct:
            current.payment.method === 'card' &&
            current.payment.passCardFee !== false
              ? cardFeePctFor(cardFees, installments)
              : 0,
        },
      }
    })
  }

  function changePassCardFee(passCardFee: boolean) {
    setDraft((current) => {
      if (!current) return current
      return {
        ...current,
        payment: {
          ...current.payment,
          passCardFee,
          cardFeePct:
            passCardFee && current.payment.method === 'card'
              ? cardFeePctFor(cardFees, current.payment.installments)
              : 0,
        },
      }
    })
  }

  function changeType(type: QuoteType) {
    patch({ type, includeVehicle: type === 'service' })
  }

  function addItem(item: QuoteItem) {
    setDraft((current) =>
      current ? { ...current, items: [...current.items, item] } : current,
    )
    setLastAdded({ id: item.id, name: item.description })
  }

  function updateItem(itemId: string, changes: Partial<QuoteItem>) {
    setDraft((current) => {
      if (!current) return current
      return {
        ...current,
        items: current.items.map((item) => {
          if (item.id !== itemId) return item
          const next = { ...item, ...changes }
          if (
            next.kind === 'area' &&
            next.widthCm &&
            next.heightCm
          ) {
            next.qty = next.widthCm * next.heightCm
          }
          next.total = itemTotal(next)
          next.costTotal = itemCostTotal(next)
          return next
        }),
      }
    })
  }

  function removeItem(itemId: string) {
    setDraft((current) =>
      current
        ? {
            ...current,
            items: current.items.filter((item) => item.id !== itemId),
          }
        : current,
    )
  }

  function fillClientFromHistory() {
    const name = draft?.client.name.trim().toLowerCase() ?? ''
    if (!name) return
    const match = (clients ?? []).find(
      (client) => client.name.trim().toLowerCase() === name,
    )
    if (!match || !draft) return
    patchClient({
      name: match.name,
      phone: draft.client.phone || match.phone,
      document: draft.client.document || match.document,
      email: draft.client.email || match.email,
      address: draft.client.address || match.address,
    })
  }

  function fillVehicleFromHistory() {
    const plate = normalizePlate(draft?.vehicle.plate ?? '')
    if (!plate) return
    const match = (vehicles ?? []).find((vehicle) => vehicle.plate === plate)
    if (!match || !draft) return
    patchVehicle({
      plate: match.plate,
      brand: draft.vehicle.brand || match.brand,
      model: draft.vehicle.model || match.model,
      year: draft.vehicle.year || match.year,
      color: draft.vehicle.color || match.color,
    })
  }

  async function handleSave() {
    if (saving) return
    setError('')
    if (!draft) return
    if (!draft.client.name.trim()) {
      setError('Informe o nome do cliente.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    if (draft.items.length === 0) {
      setError('Adicione pelo menos um item ao orçamento.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    setSaving(true)
    try {
      const now = nowIso()
      const number = existing?.number ?? (await nextQuoteNumber())
      const vehicleEmpty =
        !draft.vehicle.plate &&
        !draft.vehicle.brand &&
        !draft.vehicle.model &&
        !draft.vehicle.year &&
        !draft.vehicle.color

      const quote: Quote = {
        id: existing?.id ?? newId(),
        number,
        type: draft.type,
        status: existing?.status ?? 'draft',
        client: {
          ...draft.client,
          name: draft.client.name.trim(),
          phone: onlyDigits(draft.client.phone),
        },
        clientId: existing?.clientId ?? null,
        vehicle:
          draft.includeVehicle && !vehicleEmpty
            ? {
                ...draft.vehicle,
                plate: normalizePlate(draft.vehicle.plate),
              }
            : null,
        vehicleId: existing?.vehicleId ?? null,
        items: draft.items,
        deliveryDays: Math.max(0, Math.round(draft.deliveryDays)),
        validityDays: Math.max(1, Math.round(draft.validityDays)),
        shipping: Math.max(0, draft.shipping),
        discount: Math.max(0, draft.discount),
        notes: draft.notes.trim(),
        payment: {
          ...draft.payment,
          installments: Math.max(1, Math.round(draft.payment.installments)),
          deposit: Math.max(0, draft.payment.deposit),
          cardFeePct: Math.max(0, draft.payment.cardFeePct),
          passCardFee: draft.payment.passCardFee !== false,
        },
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        sentAt: existing?.sentAt ?? null,
        approvedAt: existing?.approvedAt ?? null,
      }

      const saved = await persistQuote(quote)
      navigate(`/orcamentos/${saved.id}`)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível salvar.',
      )
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={existing ? `Editar ${existing.number}` : 'Novo orçamento'}
        subtitle={
          existing
            ? `Criado em ${new Date(existing.createdAt).toLocaleDateString('pt-BR')}`
            : 'Preencha o cliente, os itens e as condições.'
        }
        actions={
          <div className="hidden items-center gap-2 sm:flex">
            <Link to={existing ? `/orcamentos/${existing.id}` : '/orcamentos'}>
              <Button variant="secondary">
                <ArrowLeft className="h-4 w-4" />
                Cancelar
              </Button>
            </Link>
            <Button onClick={handleSave} disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Salvando…' : 'Salvar orçamento'}
            </Button>
          </div>
        }
      />

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Tipo e cliente"
              description="Escolha como o atendimento será feito."
            />
            <div className="space-y-5 p-5">
              <div className="grid gap-2 sm:grid-cols-2">
                <TypeButton
                  active={draft.type === 'counter'}
                  onClick={() => changeType('counter')}
                  icon={<Store className="h-4 w-4" />}
                  title="Venda direta"
                  description="Balcão, sem veículo"
                />
                <TypeButton
                  active={draft.type === 'service'}
                  onClick={() => changeType('service')}
                  icon={<Wrench className="h-4 w-4" />}
                  title="Instalação / serviço"
                  description="Com veículo, prazo e mão de obra"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-6">
                <Field label="Nome do cliente" required className="sm:col-span-4">
                  <Input
                    value={draft.client.name}
                    onChange={(event) =>
                      patchClient({ name: event.target.value })
                    }
                    onBlur={fillClientFromHistory}
                    list="quote-clients"
                    placeholder="Nome ou razão social"
                  />
                  <datalist id="quote-clients">
                    {(clients ?? []).map((client: Client) => (
                      <option key={client.id} value={client.name}>
                        {formatPhone(client.phone)}
                      </option>
                    ))}
                  </datalist>
                </Field>
                <Field label="Telefone / WhatsApp" className="sm:col-span-2">
                  <Input
                    value={formatPhone(draft.client.phone)}
                    onChange={(event) =>
                      patchClient({ phone: onlyDigits(event.target.value) })
                    }
                    placeholder="(11) 99999-9999"
                    inputMode="tel"
                  />
                </Field>
                <Field label="CPF / CNPJ" className="sm:col-span-2">
                  <Input
                    value={draft.client.document}
                    onChange={(event) =>
                      patchClient({ document: event.target.value })
                    }
                    onBlur={() =>
                      patchClient({
                        document: formatCnpjCpf(draft.client.document),
                      })
                    }
                    placeholder="Opcional"
                  />
                </Field>
                <Field label="E-mail" className="sm:col-span-2">
                  <Input
                    type="email"
                    value={draft.client.email}
                    onChange={(event) =>
                      patchClient({ email: event.target.value })
                    }
                    placeholder="Opcional"
                  />
                </Field>
                <Field label="Endereço" className="sm:col-span-2">
                  <Input
                    value={draft.client.address}
                    onChange={(event) =>
                      patchClient({ address: event.target.value })
                    }
                    placeholder="Opcional"
                  />
                </Field>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Veículo"
              description="Opcional. Use para instalações e vendas com o carro do cliente."
              action={
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    checked={draft.includeVehicle}
                    onChange={(event) =>
                      patch({ includeVehicle: event.target.checked })
                    }
                  />
                  Incluir veículo
                </label>
              }
            />
            {draft.includeVehicle ? (
              <div className="grid gap-4 p-5 sm:grid-cols-6">
                <Field label="Placa" className="sm:col-span-2">
                  <Input
                    value={formatPlate(draft.vehicle.plate)}
                    onChange={(event) =>
                      patchVehicle({ plate: normalizePlate(event.target.value) })
                    }
                    onBlur={fillVehicleFromHistory}
                    list="quote-vehicles"
                    placeholder="ABC-1D23"
                    className="uppercase"
                  />
                  <datalist id="quote-vehicles">
                    {(vehicles ?? []).map((vehicle: Vehicle) => (
                      <option key={vehicle.id} value={formatPlate(vehicle.plate)}>
                        {vehicle.brand} {vehicle.model}
                      </option>
                    ))}
                  </datalist>
                </Field>
                <Field label="Marca" className="sm:col-span-2">
                  <Input
                    value={draft.vehicle.brand}
                    onChange={(event) =>
                      patchVehicle({ brand: event.target.value })
                    }
                    placeholder="Ex.: Fiat"
                  />
                </Field>
                <Field label="Modelo" className="sm:col-span-2">
                  <Input
                    value={draft.vehicle.model}
                    onChange={(event) =>
                      patchVehicle({ model: event.target.value })
                    }
                    placeholder="Ex.: Argo"
                  />
                </Field>
                <Field label="Ano" className="sm:col-span-2">
                  <Input
                    value={draft.vehicle.year}
                    onChange={(event) =>
                      patchVehicle({ year: event.target.value })
                    }
                    placeholder="2022"
                  />
                </Field>
                <Field label="Cor" className="sm:col-span-2">
                  <Input
                    value={draft.vehicle.color}
                    onChange={(event) =>
                      patchVehicle({ color: event.target.value })
                    }
                    placeholder="Prata"
                  />
                </Field>
              </div>
            ) : (
              <p className="px-5 py-4 text-xs text-slate-500">
                Nenhum veículo vinculado. Marque “Incluir veículo” para
                preencher placa, marca e modelo.
              </p>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Itens do orçamento"
              description="Produtos, películas e serviços. O preço fica salvo no orçamento."
              action={
                draft.items.length > 0 ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                    {draft.items.length} já adicionado(s)
                  </span>
                ) : null
              }
            />
            <div className="p-5">
              <AddItemPanel
                products={activeProducts}
                categories={categories}
                taxPct={taxPct}
                onAdd={addItem}
              />

              {lastAdded ? (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  Item adicionado ao orçamento: {lastAdded.name}
                </p>
              ) : null}

              {draft.items.length === 0 ? (
                <div className="mt-4 rounded-lg border border-dashed border-brand-200 bg-brand-50/50 px-4 py-8 text-center text-sm text-slate-500">
                  Nenhum item adicionado. Escolha um item do catálogo acima.
                </div>
              ) : (
                <>
                <div className="mt-5 hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-amber-200 text-[11px] uppercase tracking-wide text-amber-800">
                        <th className="pb-2 font-medium">Item</th>
                        <th className="pb-2 font-medium">Qtd / medidas</th>
                        <th className="pb-2 font-medium">
                          {draft.items.some((item) => item.kind === 'area')
                            ? 'Valor'
                            : 'Preço unit.'}
                        </th>
                        <th className="pb-2 text-right font-medium">Total</th>
                        <th className="pb-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-200/60">
                      {draft.items.map((item) => (
                        <tr
                          key={item.id}
                          className={cn(
                            'transition',
                            item.id === lastAdded?.id
                              ? 'bg-amber-100'
                              : 'bg-amber-50 hover:bg-amber-100/70',
                          )}
                        >
                          <td className="py-3 pr-3">
                            <p className="font-medium text-slate-900">
                              {item.description}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.variantLabel?.trim()
                                ? item.variantLabel
                                : item.kind === 'area'
                                  ? 'Peça por cm²'
                                  : item.kind === 'service'
                                    ? 'Serviço'
                                    : 'Produto'}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            {item.kind === 'area' ? (
                              <div>
                                <p className="text-xs font-medium text-slate-700">
                                  {decimal(item.qty, 0)} cm²
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  {item.widthCm && item.heightCm
                                    ? `${decimal(item.widthCm, 1)} × ${decimal(item.heightCm, 1)} cm`
                                    : 'área calculada'}
                                </p>
                              </div>
                            ) : item.basis === 'fixed' ? (
                              <span className="text-xs text-slate-500">
                                valor fixo
                              </span>
                            ) : (
                              <div className="flex items-center gap-1">
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.5"
                                  value={item.qty}
                                  onChange={(event) =>
                                    updateItem(item.id, {
                                      qty: safeNumber(event.target.value),
                                    })
                                  }
                                  className="h-8 w-16 px-2 text-xs"
                                  aria-label="Quantidade"
                                />
                                <span className="text-xs text-slate-400">
                                  {unitLabel(item.basis)}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            {item.kind === 'area' ? (
                              <div>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={item.total}
                                  onChange={(event) => {
                                    const value = safeNumber(event.target.value)
                                    updateItem(item.id, {
                                      unitPrice:
                                        item.qty > 0 ? value / item.qty : 0,
                                    })
                                  }}
                                  className="h-8 w-24 px-2 text-xs"
                                  aria-label="Valor da peça"
                                />
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  valor da peça
                                </p>
                              </div>
                            ) : (
                              <div>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={item.unitPrice}
                                  onChange={(event) =>
                                    updateItem(item.id, {
                                      unitPrice: safeNumber(event.target.value),
                                    })
                                  }
                                  className="h-8 w-24 px-2 text-xs"
                                  aria-label="Preço unitário"
                                />
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  por {unitLabel(item.basis)}
                                </p>
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-right font-semibold text-slate-900">
                            {brl(item.total)}
                          </td>
                          <td className="py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeItem(item.id)}
                              className="text-red-500 hover:bg-red-50 hover:text-red-600"
                              aria-label="Remover item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                  <div className="mt-5 space-y-3 md:hidden">
                    {draft.items.map((item) => (
                      <div
                        key={item.id}
                        className={cn(
                          'rounded-xl border p-3 transition',
                          item.id === lastAdded?.id
                            ? 'border-amber-300 bg-amber-100'
                            : 'border-amber-200 bg-amber-50',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900">
                              {item.description}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {item.variantLabel?.trim()
                                ? item.variantLabel
                                : item.kind === 'area'
                                  ? 'Peça por cm²'
                                  : item.kind === 'service'
                                    ? 'Serviço'
                                    : 'Produto'}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeItem(item.id)}
                            className="shrink-0 text-red-500 hover:bg-red-50 hover:text-red-600"
                            aria-label="Remover item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>

                        <div className="mt-3 space-y-3">
                          <div>
                            <p className="mb-1 text-[11px] font-medium text-slate-500">
                              Qtd / medidas
                            </p>
                            {item.kind === 'area' ? (
                              <div>
                                <p className="text-sm text-slate-700">
                                  {decimal(item.qty, 0)} cm²
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  {item.widthCm && item.heightCm
                                    ? `${decimal(item.widthCm, 1)} × ${decimal(item.heightCm, 1)} cm`
                                    : 'área calculada'}
                                </p>
                              </div>
                            ) : item.basis === 'fixed' ? (
                              <p className="text-sm text-slate-600">Valor fixo</p>
                            ) : (
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.5"
                                  value={item.qty}
                                  onChange={(event) =>
                                    updateItem(item.id, {
                                      qty: safeNumber(event.target.value),
                                    })
                                  }
                                  className="h-11 w-24 px-3 text-base"
                                  aria-label="Quantidade"
                                />
                                <span className="text-xs text-slate-400">
                                  {unitLabel(item.basis)}
                                </span>
                              </div>
                            )}
                          </div>

                          <div>
                            <p className="mb-1 text-[11px] font-medium text-slate-500">
                              {item.kind === 'area'
                                ? 'Valor da peça'
                                : 'Preço unitário'}
                            </p>
                            {item.kind === 'area' ? (
                              <Input
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.total}
                                onChange={(event) => {
                                  const value = safeNumber(event.target.value)
                                  updateItem(item.id, {
                                    unitPrice:
                                      item.qty > 0 ? value / item.qty : 0,
                                  })
                                }}
                                className="h-11 w-full px-3 text-base"
                                aria-label="Valor da peça"
                              />
                            ) : (
                              <>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={item.unitPrice}
                                  onChange={(event) =>
                                    updateItem(item.id, {
                                      unitPrice: safeNumber(event.target.value),
                                    })
                                  }
                                  className="h-11 w-full px-3 text-base"
                                  aria-label="Preço unitário"
                                />
                                <p className="mt-1 text-[11px] text-slate-400">
                                  por {unitLabel(item.basis)}
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-amber-200/70 pt-2">
                          <span className="text-xs text-slate-500">Total</span>
                          <span className="text-base font-semibold text-slate-900">
                            {brl(item.total)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Condições e pagamento"
              description="Prazo, validade, deslocamento e forma de pagamento."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Prazo de entrega (dias)">
                <Input
                  type="number"
                  min="0"
                  value={draft.deliveryDays}
                  onChange={(event) =>
                    patch({ deliveryDays: safeNumber(event.target.value) })
                  }
                />
              </Field>
              <Field label="Validade do orçamento (dias)">
                <Input
                  type="number"
                  min="1"
                  value={draft.validityDays}
                  onChange={(event) =>
                    patch({ validityDays: safeNumber(event.target.value) })
                  }
                />
              </Field>
              <Field label="Deslocamento (R$)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={draft.shipping}
                  onChange={(event) =>
                    patch({ shipping: safeNumber(event.target.value) })
                  }
                />
              </Field>
              <Field label="Desconto (R$)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={draft.discount}
                  onChange={(event) =>
                    patch({ discount: safeNumber(event.target.value) })
                  }
                />
              </Field>

              <Field label="Forma de pagamento">
                <Select
                  value={draft.payment.method}
                  onChange={(event) =>
                    changePaymentMethod(event.target.value as PaymentMethod)
                  }
                >
                  {Object.entries(PAYMENT_META).map(([value, meta]) => (
                    <option key={value} value={value}>
                      {meta.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Parcelas"
                hint={
                  draft.payment.method === 'card'
                    ? 'O saldo após o sinal é dividido pelas parcelas.'
                    : undefined
                }
              >
                <Select
                  value={draft.payment.installments}
                  onChange={(event) =>
                    changeInstallments(safeNumber(event.target.value, 1))
                  }
                  disabled={draft.payment.method !== 'card'}
                >
                  {Array.from({ length: 12 }, (_, index) => index + 1).map(
                    (count) => (
                      <option key={count} value={count}>
                        {count}x
                      </option>
                    ),
                  )}
                </Select>
              </Field>
              <Field
                label="Sinal / entrada (R$)"
                hint="Abatido do saldo antes de parcelar."
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={draft.payment.deposit}
                  onChange={(event) =>
                    patchPayment({ deposit: safeNumber(event.target.value) })
                  }
                />
              </Field>

              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 sm:col-span-2">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  checked={draft.payment.passCardFee !== false}
                  onChange={(event) =>
                    changePassCardFee(event.target.checked)
                  }
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">
                    Repassar juros do cartão ao cliente
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Desmarcado: valor normal (à vista). Marcado: aplica
                    automaticamente a tabela de taxas conforme as parcelas. O
                    PDF mostra apenas a forma de pagamento.
                  </span>
                </span>
              </label>

              {draft.payment.method === 'card' ? (
                <p className="text-[11px] text-slate-500 sm:col-span-2">
                  Taxa da tabela para {draft.payment.installments}x:{' '}
                  <strong className="text-slate-700">
                    {decimal(
                      cardFeePctFor(
                        cardFees,
                        draft.payment.installments,
                      ),
                      2,
                    )}
                    %
                  </strong>
                  {draft.payment.installments > 1 &&
                  cardFeePctFor(cardFees, draft.payment.installments) === 0 ? (
                    <> — cadastre a taxa em Configurações › Taxas do cartão.</>
                  ) : null}
                  {draft.payment.passCardFee === false
                    ? ' (não repassada ao cliente)'
                    : null}
                </p>
              ) : null}
              <Field label="Observações" className="sm:col-span-2">
                <Textarea
                  value={draft.notes}
                  onChange={(event) => patch({ notes: event.target.value })}
                  placeholder="Condições, garantia, detalhes do serviço…"
                />
              </Field>
            </div>
          </Card>
        </div>

        <aside className="space-y-4 self-start xl:sticky xl:top-6">
          <Card>
            <CardHeader title="Resumo" />
            <div className="space-y-2 p-5 text-sm">
              <SummaryRow label="Subtotal" value={brl(totals.itemsSubtotal)} />
              {totals.discount > 0 ? (
                <SummaryRow
                  label="Desconto"
                  value={`- ${brl(totals.discount)}`}
                  tone="text-red-600"
                />
              ) : null}
              {totals.shipping > 0 ? (
                <SummaryRow
                  label="Deslocamento"
                  value={brl(totals.shipping)}
                />
              ) : null}
              {totals.cardFee > 0 ? (
                <SummaryRow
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
                  <SummaryRow
                    label="Sinal"
                    value={brl(totals.deposit)}
                  />
                  <SummaryRow
                    label="Saldo"
                    value={brl(totals.balance)}
                    strong
                  />
                </>
              ) : null}
              {draft.payment.method === 'card' &&
              draft.payment.installments > 1 &&
              totals.balance > 0 ? (
                <SummaryRow
                  label={`Parcela (${draft.payment.installments}x)`}
                  value={brl(totals.installmentAmount)}
                />
              ) : null}
            </div>
          </Card>

          <Card className="border-brand-200/70 bg-brand-50/60">
            <CardHeader title="Análise interna" description="Não vai no PDF." />
            <div className="space-y-2 p-5 text-xs">
              <SummaryRow label="Custo dos itens" value={brl(totals.cost)} />
              <SummaryRow
                label={`Imposto (${decimal(taxPct, 1)}%)`}
                value={brl(totals.tax)}
              />
              <SummaryRow
                label="Lucro estimado"
                value={brl(totals.profit)}
                tone={totals.profit >= 0 ? 'text-emerald-700' : 'text-red-600'}
                strong
              />
              <SummaryRow
                label="Margem"
                value={percent(totals.marginPct)}
                tone={totals.marginPct >= 0 ? 'text-emerald-700' : 'text-red-600'}
              />
            </div>
          </Card>

          <Button
            className="w-full"
            size="lg"
            onClick={handleSave}
            disabled={saving}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Salvando…' : 'Salvar orçamento'}
          </Button>
          <p className="px-1 text-center text-[11px] text-slate-500">
            O orçamento fica como rascunho até você enviar ou aprovar.
          </p>
        </aside>
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-4 pt-3 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden">
        <Link
          to={existing ? `/orcamentos/${existing.id}` : '/orcamentos'}
          className="flex-1"
        >
          <Button variant="secondary" className="w-full" disabled={saving}>
            <ArrowLeft className="h-4 w-4" />
            Cancelar
          </Button>
        </Link>
        <Button onClick={handleSave} disabled={saving} className="flex-1">
          <Save className="h-4 w-4" />
          {saving ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>
    </div>
  )
}

function TypeButton({
  active,
  onClick,
  icon,
  title,
  description,
}: {
  active: boolean
  onClick: () => void
  icon: ReactNode
  title: string
  description: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition',
        active
          ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100'
          : 'border-slate-200 bg-white hover:border-slate-300',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          active ? 'bg-brand-100 text-brand-600' : 'bg-slate-100 text-slate-500',
        )}
      >
        {icon}
      </span>
      <span>
        <span className="block text-sm font-semibold text-slate-900">
          {title}
        </span>
        <span className="block text-xs text-slate-500">{description}</span>
      </span>
    </button>
  )
}

function SummaryRow({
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

interface AddState {
  productId: string
  /** Usado apenas no modo avulso: 'unit' ou 'service'. */
  customKind: 'unit' | 'service'
  /** Grupo de opção -> opção escolhida. */
  selections: Record<string, string>
  description: string
  qty: string
  width: string
  height: string
  price: string
}

const emptyAdd: AddState = {
  productId: '',
  customKind: 'unit',
  selections: {},
  description: '',
  qty: '1',
  width: '',
  height: '',
  price: '',
}

function AddItemPanel({
  products,
  categories,
  taxPct,
  onAdd,
}: {
  products: Product[]
  categories: ProductCategory[]
  taxPct: number
  onAdd: (item: QuoteItem) => void
}) {
  const [mode, setMode] = useState<'catalog' | 'custom'>(() =>
    products.length > 0 ? 'catalog' : 'custom',
  )
  const [add, setAdd] = useState<AddState>(emptyAdd)
  const [selectedCategory, setSelectedCategory] = useState('')
  const [selectedBrand, setSelectedBrand] = useState('')
  const [quickSearch, setQuickSearch] = useState('')
  const [error, setError] = useState('')

  const categoryNames = useMemo(
    () => allCategoryNames(categories, products),
    [categories, products],
  )
  const showUncategorized = useMemo(
    () => hasUncategorizedProducts(products),
    [products],
  )
  const brands = useMemo(() => {
    if (!selectedCategory || selectedCategory === UNBRANDED_KEY) return []
    return brandNamesForCategory(categories, selectedCategory, products)
  }, [categories, selectedCategory, products])
  const showUnbrandedInCat = useMemo(
    () =>
      Boolean(
        selectedCategory &&
          selectedCategory !== UNBRANDED_KEY &&
          brands.length > 0 &&
          hasUnbrandedInCategory(products, selectedCategory),
      ),
    [products, selectedCategory, brands.length],
  )

  const searchTerm = fold(quickSearch)
  const searchMatches = useMemo(() => {
    if (!searchTerm) return []
    return products.filter(
      (item) =>
        fold(item.name).includes(searchTerm) ||
        fold(item.category).includes(searchTerm),
    )
  }, [products, searchTerm])

  const needsBrandStep =
    Boolean(selectedCategory) &&
    selectedCategory !== UNBRANDED_KEY &&
    brands.length > 0
  const readyForModels =
    Boolean(selectedCategory) && (!needsBrandStep || Boolean(selectedBrand))

  const visibleModels = useMemo(() => {
    if (!readyForModels) return []
    return productsInCategoryAndBrand(
      products,
      selectedCategory,
      selectedBrand,
    )
  }, [products, readyForModels, selectedCategory, selectedBrand])

  function resetSelection() {
    setAdd(emptyAdd)
    setError('')
  }

  function pickCategory(category: string) {
    setSelectedCategory(category)
    setSelectedBrand('')
    setQuickSearch('')
    resetSelection()
  }

  function pickBrand(brand: string) {
    setSelectedBrand(brand)
    resetSelection()
  }

  function clearCatalogSteps() {
    setSelectedCategory('')
    setSelectedBrand('')
    setQuickSearch('')
    resetSelection()
  }

  const product = products.find((item) => item.id === add.productId) ?? null
  const isArea = mode === 'catalog' && product?.kind === 'area'
  const isFixed =
    mode === 'catalog'
      ? product?.basis === 'fixed'
      : add.customKind === 'service'
  const area = safeNumber(add.width) * safeNumber(add.height)
  const price = safeNumber(add.price)
  const qty = isArea ? area : isFixed ? 1 : safeNumber(add.qty)
  const preview = qty * price
  const optionGroups = (product?.optionGroups ?? []).filter(
    (group) => group.options.length > 0,
  )
  const hasVariants = Boolean(product && productHasVariants(product))
  const allOptionsSelected =
    hasVariants && optionGroups.every((group) => Boolean(add.selections[group.id]))
  const chosenLabel =
    hasVariants && allOptionsSelected && product
      ? variantLabelFromSelections(optionGroups, add.selections)
      : ''

  function selectProduct(productId: string) {
    setError('')
    if (!productId) {
      setAdd(emptyAdd)
      return
    }
    const selected = products.find((item) => item.id === productId)
    if (!selected) {
      setAdd(emptyAdd)
      return
    }
    const salePrice = productSalePrice(selected, taxPct)
    const parsed = splitCategoryPath(selected.category)
    const brandName = parsed.brand
    const description =
      brandName &&
      !selected.name
        .toLocaleLowerCase('pt-BR')
        .startsWith(brandName.toLocaleLowerCase('pt-BR'))
        ? `${brandName} ${selected.name}`
        : selected.name
    setAdd({
      productId,
      customKind: 'unit',
      selections: {},
      description: selected.kind === 'area' ? '' : description,
      qty: '1',
      width: '',
      height: '',
      price:
        salePrice > 0
          ? String(round(salePrice, selected.kind === 'area' ? 6 : 2))
          : '',
    })
  }

  function selectOption(groupId: string, optionId: string) {
    setAdd((current) => {
      const selections = { ...current.selections, [groupId]: optionId }
      const selected = products.find((item) => item.id === current.productId)
      let nextPrice = current.price
      if (selected && productHasVariants(selected)) {
        const groups = selected.optionGroups.filter(
          (group) => group.options.length > 0,
        )
        const complete = groups.every((group) => Boolean(selections[group.id]))
        if (complete) {
          const variant = findVariant(selected, selections)
          if (variant) {
            nextPrice = String(
              round(variant.price, selected.kind === 'area' ? 6 : 2),
            )
          }
        }
      }
      return { ...current, selections, price: nextPrice }
    })
  }

  function handleAdd() {
    setError('')
    if (mode === 'catalog' && !product) {
      setError('Escolha um modelo no catálogo ou mude para "Item avulso".')
      return
    }
    if (!add.description.trim()) {
      setError('Informe a descrição do item.')
      return
    }
    if (mode === 'catalog' && product?.kind === 'area' && (!area || area <= 0)) {
      setError('Informe as medidas da peça para calcular a área.')
      return
    }
    if (qty <= 0) {
      setError('A quantidade precisa ser maior que zero.')
      return
    }
    if (price < 0) {
      setError('O preço não pode ser negativo.')
      return
    }

    let variantLabel = ''
    let variantOptions: QuoteItem['variant'] = undefined
    let unitCost = mode === 'catalog' && product ? productCostPerBasis(product) : 0

    if (mode === 'catalog' && product && hasVariants) {
      for (const group of optionGroups) {
        if (!add.selections[group.id]) {
          setError(`Escolha ${group.name || 'uma opção'}.`)
          return
        }
      }
      const variant = findVariant(product, add.selections)
      if (!variant) {
        setError('Esta combinação não tem preço cadastrado.')
        return
      }
      variantLabel = variantLabelFromSelections(optionGroups, add.selections)
      variantOptions = variantOptionsFromSelections(
        optionGroups,
        add.selections,
      )
      unitCost = variant.cost ?? productCostPerBasis(product)
    }

    const kind =
      mode === 'catalog'
        ? (product?.kind ?? 'unit')
        : add.customKind === 'service'
          ? 'service'
          : 'unit'
    const basis: PriceBasis =
      mode === 'catalog'
        ? (product?.basis ?? 'unit')
        : add.customKind === 'service'
          ? 'fixed'
          : 'unit'
    const widthCm = kind === 'area' ? safeNumber(add.width) : null
    const heightCm = kind === 'area' ? safeNumber(add.height) : null

    const item: QuoteItem = {
      id: newId(),
      productId: mode === 'catalog' ? (product?.id ?? null) : null,
      kind,
      basis,
      description: add.description.trim(),
      variantLabel,
      variant: variantOptions,
      qty: kind === 'area' ? (widthCm ?? 0) * (heightCm ?? 0) : qty,
      widthCm,
      heightCm,
      unitPrice: price,
      unitCost,
      discount: 0,
      total: 0,
      costTotal: 0,
    }
    item.total = itemTotal(item)
    item.costTotal = itemCostTotal(item)
    onAdd(item)
    setAdd(emptyAdd)
    setQuickSearch('')
  }

  function displayPrice(item: Product): string {
    const hasVar = productHasVariants(item)
    const value = hasVar
      ? Math.min(...item.variants.map((variant) => variant.price))
      : productSalePrice(item, taxPct)
    if (item.kind === 'area') {
      const formatted = `R$ ${decimal(value, 6)}/cm²`
      return hasVar ? `a partir de ${formatted}` : formatted
    }
    return hasVar ? `a partir de ${brl(value)}` : brl(value)
  }

  return (
    <div className="rounded-xl border border-brand-200/70 bg-brand-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-800">
          <Plus className="h-3.5 w-3.5" />
          Adicionar item ao orçamento
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('catalog')
              resetSelection()
            }}
            className={cn(
              'rounded-md px-3 py-1 text-xs font-medium transition',
              mode === 'catalog'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            Do catálogo
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('custom')
              resetSelection()
            }}
            className={cn(
              'rounded-md px-3 py-1 text-xs font-medium transition',
              mode === 'custom'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            Item avulso
          </button>
        </div>
      </div>

      {mode === 'catalog' ? (
        <div className="mt-3 space-y-3">
          {products.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-xs text-slate-500">
              <p>Nenhum produto cadastrado no catálogo ainda.</p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Link to="/produtos">
                  <Button variant="secondary" size="sm">
                    Ir para Catálogo
                  </Button>
                </Link>
                <Button size="sm" onClick={() => setMode('custom')}>
                  Lançar item avulso
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Busca rápida opcional */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={quickSearch}
                  onChange={(event) => {
                    setQuickSearch(event.target.value)
                    setError('')
                  }}
                  placeholder="Busca rápida por modelo ou marca (ou navegue abaixo por categoria)…"
                  className="bg-white pl-9"
                />
              </div>

              {searchTerm ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {searchMatches.length} resultado(s) para "{quickSearch}"
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickSearch('')}
                      className="font-medium text-brand-600 hover:underline"
                    >
                      Limpar busca
                    </button>
                  </div>
                  {searchMatches.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3 text-center text-xs text-slate-500">
                      Nenhum produto encontrado. Use a aba{' '}
                      <button
                        type="button"
                        onClick={() => setMode('custom')}
                        className="font-semibold text-brand-600 underline"
                      >
                        Item avulso
                      </button>{' '}
                      se quiser lançar na hora.
                    </p>
                  ) : (
                    <div className="grid max-h-56 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2 lg:grid-cols-3">
                      {searchMatches.map((item) => {
                        const isSelected = add.productId === item.id
                        const parsed = splitCategoryPath(item.category)
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => selectProduct(item.id)}
                            className={cn(
                              'flex flex-col items-start justify-between rounded-lg border bg-white p-3 text-left transition',
                              isSelected
                                ? 'border-brand-600 ring-2 ring-brand-100'
                                : 'border-slate-200 hover:border-brand-300',
                            )}
                          >
                            <div className="w-full">
                              <p className="text-[11px] font-medium text-slate-500">
                                {parsed.root || 'Geral'}
                                {parsed.brand ? ` · ${parsed.brand}` : ''}
                              </p>
                              <p className="mt-0.5 text-sm font-semibold text-slate-900">
                                {item.name}
                              </p>
                            </div>
                            <p className="mt-1.5 text-xs font-bold text-brand-700">
                              {displayPrice(item)}
                            </p>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3.5 sm:grid-cols-12">
                  {/* 1. Categoria (lista suspensa) */}
                  <Field
                    label="1. Categoria"
                    htmlFor="catalog-category-select"
                    className={
                      !selectedCategory
                        ? 'sm:col-span-12'
                        : needsBrandStep
                          ? 'sm:col-span-4'
                          : 'sm:col-span-5'
                    }
                  >
                    <Select
                      id="catalog-category-select"
                      value={selectedCategory}
                      onChange={(event) =>
                        event.target.value
                          ? pickCategory(event.target.value)
                          : clearCatalogSteps()
                      }
                    >
                      <option value="">Selecione a categoria…</option>
                      {categoryNames.map((cat) => {
                        const count = productsInCategoryAndBrand(
                          products,
                          cat,
                        ).length
                        return (
                          <option key={cat} value={cat}>
                            {cat} ({count})
                          </option>
                        )
                      })}
                      {showUncategorized ? (
                        <option value={UNBRANDED_KEY}>
                          Sem categoria (
                          {
                            productsInCategoryAndBrand(products, UNBRANDED_KEY)
                              .length
                          }
                          )
                        </option>
                      ) : null}
                    </Select>
                  </Field>

                  {/* 2. Marca (lista suspensa que aparece só após escolher a categoria) */}
                  {needsBrandStep ? (
                    <Field
                      label="2. Marca"
                      htmlFor="catalog-brand-select"
                      className="sm:col-span-4"
                    >
                      <Select
                        id="catalog-brand-select"
                        value={selectedBrand}
                        onChange={(event) => pickBrand(event.target.value)}
                      >
                        <option value="">Selecione a marca…</option>
                        {brands.map((brandName) => {
                          const count = productsInCategoryAndBrand(
                            products,
                            selectedCategory,
                            brandName,
                          ).length
                          return (
                            <option key={brandName} value={brandName}>
                              {brandName} ({count})
                            </option>
                          )
                        })}
                        {showUnbrandedInCat ? (
                          <option value={UNBRANDED_KEY}>
                            Sem marca (
                            {
                              productsInCategoryAndBrand(
                                products,
                                selectedCategory,
                                UNBRANDED_KEY,
                              ).length
                            }
                            )
                          </option>
                        ) : null}
                      </Select>
                    </Field>
                  ) : null}

                  {/* 3. Modelo / Produto (lista suspensa só da categoria/marca escolhida) */}
                  {readyForModels ? (
                    <Field
                      label={needsBrandStep ? '3. Modelo / produto' : '2. Modelo / produto'}
                      htmlFor="catalog-model-select"
                      className={needsBrandStep ? 'sm:col-span-4' : 'sm:col-span-7'}
                    >
                      <Select
                        id="catalog-model-select"
                        value={add.productId}
                        onChange={(event) => selectProduct(event.target.value)}
                      >
                        <option value="">Selecione o modelo…</option>
                        {visibleModels.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} — {displayPrice(item)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                </div>
              )}

              {/* Detalhes do modelo escolhido para lançar no orçamento */}
              {product ? (
                <div className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <p className="text-xs font-semibold text-brand-700">
                        Modelo selecionado
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        {product.name}
                        {chosenLabel ? (
                          <span className="font-normal text-slate-500">
                            {' '}
                            · {chosenLabel}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={resetSelection}
                    >
                      Trocar modelo
                    </Button>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-12">
                    {!isArea ? (
                      <Field
                        label="Descrição no orçamento"
                        htmlFor="add-catalog-description"
                        className="sm:col-span-12"
                      >
                        <Input
                          id="add-catalog-description"
                          value={add.description}
                          onChange={(event) =>
                            setAdd((current) => ({
                              ...current,
                              description: event.target.value,
                            }))
                          }
                        />
                      </Field>
                    ) : null}

                    {hasVariants
                      ? optionGroups.map((group) => (
                          <Field
                            key={group.id}
                            label={group.name || 'Opção'}
                            className="sm:col-span-4"
                          >
                            <Select
                              value={add.selections[group.id] ?? ''}
                              onChange={(event) =>
                                selectOption(group.id, event.target.value)
                              }
                            >
                              <option value="">Escolher…</option>
                              {group.options.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.label}
                                </option>
                              ))}
                            </Select>
                          </Field>
                        ))
                      : null}

                    {isArea ? (
                      <>
                        <Field label="Largura (cm)" className="sm:col-span-3">
                          <Input
                            type="number"
                            min="0"
                            step="0.1"
                            value={add.width}
                            onChange={(event) =>
                              setAdd((current) => ({
                                ...current,
                                width: event.target.value,
                              }))
                            }
                            placeholder="100"
                          />
                        </Field>
                        <Field label="Altura (cm)" className="sm:col-span-3">
                          <Input
                            type="number"
                            min="0"
                            step="0.1"
                            value={add.height}
                            onChange={(event) =>
                              setAdd((current) => ({
                                ...current,
                                height: event.target.value,
                              }))
                            }
                            placeholder="60"
                          />
                        </Field>
                        <div className="flex items-end sm:col-span-6">
                          <div className="w-full rounded-lg border border-brand-100 bg-white px-3 py-2 text-xs text-slate-600">
                            <p>
                              Área calculada:{' '}
                              <strong className="text-slate-800">
                                {area > 0
                                  ? `${decimal(area, 0)} cm²`
                                  : '—'}
                              </strong>
                            </p>
                            <p>
                              Valor:{' '}
                              <strong className="text-brand-800">
                                {brl(preview)}
                              </strong>
                            </p>
                          </div>
                        </div>
                        <Field
                          label="O que será feito"
                          className="sm:col-span-12"
                          hint="Este nome aparece no orçamento."
                        >
                          <Input
                            value={add.description}
                            onChange={(event) =>
                              setAdd((current) => ({
                                ...current,
                                description: event.target.value,
                              }))
                            }
                            placeholder="Ex.: PPF capô, película farol, insulfilm..."
                          />
                        </Field>
                      </>
                    ) : (
                      <>
                        <Field
                          label={
                            isFixed
                              ? 'Quantidade'
                              : product.basis === 'hour'
                                ? 'Horas'
                                : 'Quantidade'
                          }
                          htmlFor="add-catalog-qty"
                          className="sm:col-span-3"
                        >
                          <Input
                            id="add-catalog-qty"
                            type="number"
                            min="0"
                            step="0.5"
                            value={isFixed ? '1' : add.qty}
                            onChange={(event) =>
                              setAdd((current) => ({
                                ...current,
                                qty: event.target.value,
                              }))
                            }
                            disabled={isFixed}
                          />
                        </Field>
                        <Field
                          label={
                            product.kind === 'service'
                              ? product.basis === 'hour'
                                ? 'Valor da hora (R$)'
                                : 'Valor do serviço (R$)'
                              : 'Preço unitário (R$)'
                          }
                          htmlFor="add-catalog-price"
                          className="sm:col-span-4"
                        >
                          <Input
                            id="add-catalog-price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={add.price}
                            onChange={(event) =>
                              setAdd((current) => ({
                                ...current,
                                price: event.target.value,
                              }))
                            }
                          />
                        </Field>
                      </>
                    )}

                    <div className="flex items-end sm:col-span-5">
                      <Button className="w-full" onClick={handleAdd}>
                        <Plus className="h-4 w-4" />
                        Adicionar ({brl(preview)})
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-12">
          <Field label="Tipo" className="sm:col-span-4">
            <Select
              value={add.customKind}
              onChange={(event) =>
                setAdd((current) => ({
                  ...current,
                  customKind: event.target.value as 'unit' | 'service',
                }))
              }
            >
              <option value="unit">Produto / peça</option>
              <option value="service">Serviço / mão de obra</option>
            </Select>
          </Field>
          <Field label="Descrição no orçamento" className="sm:col-span-8">
            <Input
              value={add.description}
              onChange={(event) =>
                setAdd((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              placeholder="Ex.: Cabo RCA 5m ou Instalação elétrica"
            />
          </Field>
          <Field label="Quantidade" className="sm:col-span-3">
            <Input
              type="number"
              min="0"
              step="0.5"
              value={isFixed ? '1' : add.qty}
              onChange={(event) =>
                setAdd((current) => ({
                  ...current,
                  qty: event.target.value,
                }))
              }
              disabled={isFixed}
            />
          </Field>
          <Field
            label={
              add.customKind === 'service'
                ? 'Valor do serviço (R$)'
                : 'Preço unitário (R$)'
            }
            className="sm:col-span-4"
          >
            <Input
              type="number"
              min="0"
              step="0.01"
              value={add.price}
              onChange={(event) =>
                setAdd((current) => ({
                  ...current,
                  price: event.target.value,
                }))
              }
              placeholder="0,00"
            />
          </Field>
          <div className="flex items-end sm:col-span-5">
            <Button className="w-full" onClick={handleAdd}>
              <Plus className="h-4 w-4" />
              Adicionar ({brl(preview)})
            </Button>
          </div>
        </div>
      )}

      {error ? (
        <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          <Info className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  )
}
