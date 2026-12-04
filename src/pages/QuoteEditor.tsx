import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  PackagePlus,
  Plus,
  RotateCcw,
  Save,
  Search,
  Store,
  Trash2,
  Wrench,
} from 'lucide-react'
import { ProductForm } from '../components/ProductForm'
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
  DecimalInput,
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
  const settings = useDataQuery(getSettings, [])
  const existingQuery = useDataQuery(
    () => (id ? getQuote(id) : Promise.resolve(null)),
    [id],
  )

  if (settings === undefined || existingQuery === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Carregando orçamento…</p>
      </div>
    )
  }

  if (id && !existingQuery) {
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

  return (
    <QuoteEditor
      key={id ?? 'new'}
      existing={existingQuery}
      settings={settings}
    />
  )
}

interface SavedDraftRecord {
  draft: QuoteDraft
  savedAt: string
}

function draftStorageKey(quoteId: string | null): string {
  return `orcamentos:quote-draft:${quoteId ?? 'new'}`
}

function loadSavedDraft(key: string): SavedDraftRecord | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedDraftRecord>
    if (
      !parsed?.draft ||
      !Array.isArray(parsed.draft.items) ||
      !parsed.draft.client ||
      !parsed.draft.payment
    ) {
      return null
    }
    return {
      draft: parsed.draft,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    }
  } catch {
    return null
  }
}

function clearSavedDraft(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* armazenamento indisponível */
  }
}

function draftFingerprint(draft: QuoteDraft): string {
  return JSON.stringify({
    ...draft,
    createdAt: '',
  })
}

function QuoteEditor({
  existing,
  settings,
}: {
  existing: Quote | null
  settings: Settings
}) {
  const navigate = useNavigate()
  const products = useDataQuery(listProducts, [])
  const clients = useDataQuery(listClients, [])
  const vehicles = useDataQuery(listVehicles, [])

  const storageKey = draftStorageKey(existing?.id ?? null)
  const baseDraft = useMemo(
    () => (existing ? fromQuote(existing) : emptyDraft(settings)),
    [existing, settings],
  )
  const [initialSaved] = useState<SavedDraftRecord | null>(() =>
    loadSavedDraft(storageKey),
  )

  const [draft, setDraft] = useState<QuoteDraft>(
    () => initialSaved?.draft ?? baseDraft,
  )
  const [restoredDraft, setRestoredDraft] = useState(
    () => initialSaved !== null,
  )
  const [catalogFormOpen, setCatalogFormOpen] = useState(false)
  const [createdCatalogItem, setCreatedCatalogItem] = useState<{
    product: Product
    seq: number
  } | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false)
  const [clientSuggestOpen, setClientSuggestOpen] = useState(false)
  const [vehicleSuggestOpen, setVehicleSuggestOpen] = useState(false)
  const [lastMatchedClientId, setLastMatchedClientId] = useState<string | null>(
    existing?.clientId ?? null,
  )
  const [lastMatchedVehicleId, setLastMatchedVehicleId] = useState<
    string | null
  >(existing?.vehicleId ?? null)
  const [lastAdded, setLastAdded] = useState<{
    id: string
    name: string
  } | null>(null)

  useEffect(() => {
    if (!lastAdded) return
    const timer = window.setTimeout(() => setLastAdded(null), 6000)
    return () => window.clearTimeout(timer)
  }, [lastAdded])

  useEffect(() => {
    const isModified = draftFingerprint(draft) !== draftFingerprint(baseDraft)
    if (!isModified) {
      clearSavedDraft(storageKey)
      return
    }
    try {
      const payload: SavedDraftRecord = {
        draft,
        savedAt: new Date().toISOString(),
      }
      localStorage.setItem(storageKey, JSON.stringify(payload))
    } catch {
      /* armazenamento indisponível ou cheio */
    }
  }, [draft, baseDraft, storageKey])

  const taxPct = settings.defaults.taxPct
  const cardFees = useMemo(
    () => settings.defaults.cardFees ?? [],
    [settings.defaults.cardFees],
  )
  const categories = useMemo(
    () => settings.defaults.categories ?? [],
    [settings.defaults.categories],
  )

  const totals = useMemo(
    () =>
      quoteTotals(
        {
          items: draft.items,
          discount: draft.discount,
          shipping: draft.shipping,
          payment: draft.payment,
        },
        taxPct,
      ),
    [draft, taxPct],
  )

  const activeProducts = useMemo(
    () => (products ?? []).filter((product) => product.active),
    [products],
  )

  const clientSuggestions = useMemo(() => {
    const term = fold(draft.client.name)
    if (!term || !clients) return []
    return clients
      .filter((client) => fold(client.name).includes(term))
      .slice(0, 6)
  }, [clients, draft.client.name])

  const vehicleSuggestions = useMemo(() => {
    const plate = normalizePlate(draft.vehicle.plate)
    const term = fold(draft.vehicle.plate)
    if ((!plate && !term) || !vehicles) return []
    return vehicles
      .filter(
        (vehicle) =>
          (plate && vehicle.plate.includes(plate)) ||
          fold(`${vehicle.brand} ${vehicle.model}`).includes(term),
      )
      .slice(0, 6)
  }, [vehicles, draft.vehicle.plate])

  function patch(values: Partial<QuoteDraft>) {
    setDraft((current) => ({ ...current, ...values }))
  }

  function patchClient(values: Partial<QuoteClient>) {
    setDraft((current) => ({
      ...current,
      client: { ...current.client, ...values },
    }))
  }

  function patchVehicle(values: Partial<QuoteVehicle>) {
    setDraft((current) => ({
      ...current,
      vehicle: { ...current.vehicle, ...values },
    }))
  }

  function patchPayment(values: Partial<QuotePayment>) {
    setDraft((current) => ({
      ...current,
      payment: { ...current.payment, ...values },
    }))
  }

  function changePaymentMethod(method: PaymentMethod) {
    setDraft((current) => ({
      ...current,
      payment: {
        ...current.payment,
        method,
        cardFeePct:
          method === 'card'
            ? cardFeePctFor(cardFees, current.payment.installments)
            : 0,
      },
    }))
  }

  function changeInstallments(installments: number) {
    setDraft((current) => ({
      ...current,
      payment: {
        ...current.payment,
        installments,
        cardFeePct:
          current.payment.method === 'card'
            ? cardFeePctFor(cardFees, installments)
            : 0,
      },
    }))
  }

  function changePassCardFee(passCardFee: boolean) {
    setDraft((current) => ({
      ...current,
      payment: {
        ...current.payment,
        passCardFee,
        cardFeePct:
          current.payment.method === 'card'
            ? cardFeePctFor(cardFees, current.payment.installments)
            : 0,
      },
    }))
  }

  function changeType(type: QuoteType) {
    setDraft((current) => {
      const hasVehicleData = Boolean(
        current.vehicle.plate ||
          current.vehicle.brand ||
          current.vehicle.model ||
          current.vehicle.year ||
          current.vehicle.color,
      )
      return {
        ...current,
        type,
        includeVehicle:
          type === 'service'
            ? true
            : hasVehicleData
              ? current.includeVehicle
              : false,
      }
    })
  }

  function addItem(item: QuoteItem) {
    setDraft((current) => ({ ...current, items: [...current.items, item] }))
    setLastAdded({ id: item.id, name: item.description })
  }

  function updateItem(itemId: string, changes: Partial<QuoteItem>) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => {
        if (item.id !== itemId) return item
        const next = { ...item, ...changes }
        if (next.kind === 'area' && next.widthCm && next.heightCm) {
          next.qty = next.widthCm * next.heightCm
        }
        next.discount = Math.max(0, next.discount)
        next.total = itemTotal(next)
        next.costTotal = itemCostTotal(next)
        return next
      }),
    }))
  }

  function removeItem(itemId: string) {
    setDraft((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== itemId),
    }))
  }

  function applyClientMatch(match: Client, forceReplace = false) {
    const switchedClient =
      lastMatchedClientId !== null && lastMatchedClientId !== match.id
    const replace = forceReplace || switchedClient
    patchClient({
      name: match.name,
      phone: replace ? match.phone : draft.client.phone || match.phone,
      document: replace
        ? match.document
        : draft.client.document || match.document,
      email: replace ? match.email : draft.client.email || match.email,
      address: replace ? match.address : draft.client.address || match.address,
    })
    setLastMatchedClientId(match.id)
    setClientSuggestOpen(false)
  }

  function fillClientFromHistory() {
    const name = draft.client.name.trim().toLowerCase()
    if (!name) return
    const match = (clients ?? []).find(
      (client) => client.name.trim().toLowerCase() === name,
    )
    if (!match) return
    applyClientMatch(match, false)
  }

  function applyVehicleMatch(match: Vehicle, forceReplace = false) {
    const switchedVehicle =
      lastMatchedVehicleId !== null && lastMatchedVehicleId !== match.id
    const replace = forceReplace || switchedVehicle
    patchVehicle({
      plate: match.plate,
      brand: replace ? match.brand : draft.vehicle.brand || match.brand,
      model: replace ? match.model : draft.vehicle.model || match.model,
      year: replace ? match.year : draft.vehicle.year || match.year,
      color: replace ? match.color : draft.vehicle.color || match.color,
    })
    setLastMatchedVehicleId(match.id)
    setVehicleSuggestOpen(false)
  }

  function fillVehicleFromHistory() {
    const plate = normalizePlate(draft.vehicle.plate)
    if (!plate) return
    const match = (vehicles ?? []).find((vehicle) => vehicle.plate === plate)
    if (!match) return
    applyVehicleMatch(match, false)
  }

  async function handleSave() {
    if (saving) return
    setError('')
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
      clearSavedDraft(storageKey)
      navigate(`/orcamentos/${saved.id}`)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível salvar.',
      )
      setSaving(false)
    }
  }

  function handleCancel() {
    clearSavedDraft(storageKey)
    navigate(existing ? `/orcamentos/${existing.id}` : '/orcamentos')
  }

  function discardRestoredDraft() {
    clearSavedDraft(storageKey)
    setDraft(baseDraft)
    setRestoredDraft(false)
  }

  return (
    <div className="space-y-6 pb-28 lg:pb-0">
      <PageHeader
        title={existing ? `Editar ${existing.number}` : 'Novo orçamento'}
        subtitle={
          existing
            ? `Criado em ${new Date(existing.createdAt).toLocaleDateString('pt-BR')}`
            : 'Preencha o cliente, os itens e as condições.'
        }
        actions={
          <div className="hidden items-center gap-2 sm:flex">
            <Button variant="secondary" onClick={handleCancel}>
              <ArrowLeft className="h-4 w-4" />
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'Salvando…' : 'Salvar orçamento'}
            </Button>
          </div>
        }
      />

      {restoredDraft ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-xs text-brand-900">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-brand-600" />
            <span>
              <strong>Rascunho automático recuperado.</strong> Suas alterações
              anteriores foram mantidas.
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={discardRestoredDraft}
            className="text-brand-700 hover:bg-brand-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Descartar rascunho
          </Button>
        </div>
      ) : null}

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
                  <div className="relative">
                    <Input
                      value={draft.client.name}
                      onFocus={() => setClientSuggestOpen(true)}
                      onChange={(event) => {
                        patchClient({ name: event.target.value })
                        setClientSuggestOpen(true)
                      }}
                      onBlur={() => {
                        window.setTimeout(() => setClientSuggestOpen(false), 120)
                        fillClientFromHistory()
                      }}
                      placeholder="Nome ou razão social"
                      autoComplete="off"
                    />
                    {clientSuggestOpen && clientSuggestions.length > 0 ? (
                      <ul
                        role="listbox"
                        aria-label="Clientes cadastrados"
                        className="absolute z-20 mt-1 max-h-56 w-full divide-y divide-slate-100 overflow-y-auto rounded-xl border border-brand-200 bg-white shadow-lg"
                      >
                        {clientSuggestions.map((client: Client) => (
                          <li key={client.id}>
                            <button
                              type="button"
                              onMouseDown={(event) => {
                                event.preventDefault()
                                applyClientMatch(client, true)
                              }}
                              className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition hover:bg-brand-50"
                            >
                              <span className="min-w-0 truncate font-medium text-slate-900">
                                {client.name}
                              </span>
                              <span className="shrink-0 text-xs text-slate-500">
                                {client.phone
                                  ? formatPhone(client.phone)
                                  : client.document || ''}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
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
                  <div className="relative">
                    <Input
                      value={formatPlate(draft.vehicle.plate)}
                      onFocus={() => setVehicleSuggestOpen(true)}
                      onChange={(event) => {
                        patchVehicle({
                          plate: normalizePlate(event.target.value),
                        })
                        setVehicleSuggestOpen(true)
                      }}
                      onBlur={() => {
                        window.setTimeout(
                          () => setVehicleSuggestOpen(false),
                          120,
                        )
                        fillVehicleFromHistory()
                      }}
                      placeholder="ABC-1D23"
                      className="uppercase"
                      autoComplete="off"
                    />
                    {vehicleSuggestOpen && vehicleSuggestions.length > 0 ? (
                      <ul
                        role="listbox"
                        aria-label="Veículos cadastrados"
                        className="absolute z-20 mt-1 max-h-52 w-full divide-y divide-slate-100 overflow-y-auto rounded-xl border border-brand-200 bg-white shadow-lg"
                      >
                        {vehicleSuggestions.map((vehicle: Vehicle) => (
                          <li key={vehicle.id}>
                            <button
                              type="button"
                              onMouseDown={(event) => {
                                event.preventDefault()
                                applyVehicleMatch(vehicle, true)
                              }}
                              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-brand-50"
                            >
                              <span className="font-semibold text-slate-900">
                                {formatPlate(vehicle.plate)}
                              </span>
                              <span className="truncate text-slate-500">
                                {[vehicle.brand, vehicle.model]
                                  .filter(Boolean)
                                  .join(' ')}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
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
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-300">
                    {draft.items.length} inserido(s)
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
                onOpenCatalogForm={() => setCatalogFormOpen(true)}
                createdProduct={createdCatalogItem}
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
                <div className="mt-5 rounded-xl border-2 border-emerald-300 bg-emerald-50/80 p-3.5 sm:p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                      Itens já inseridos no orçamento ({draft.items.length})
                    </p>
                    <span className="text-[11px] font-medium text-emerald-700">
                      Edite quantidade, preço ou desconto abaixo
                    </span>
                  </div>

                  <div className="hidden overflow-x-auto rounded-lg border border-emerald-200 bg-white md:block">
                    <table className="w-full min-w-[700px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-emerald-200 bg-emerald-100/90 text-[11px] uppercase tracking-wide text-emerald-900">
                          <th className="px-3 py-2 font-semibold">Item</th>
                          <th className="px-3 py-2 font-semibold">Qtd / medidas</th>
                          <th className="px-3 py-2 font-semibold">
                            {draft.items.some((item) => item.kind === 'area')
                              ? 'Valor'
                              : 'Preço unit.'}
                          </th>
                          <th className="px-3 py-2 font-semibold">Desconto (R$)</th>
                          <th className="px-3 py-2 text-right font-semibold">Total</th>
                          <th className="px-2 py-2" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-100">
                        {draft.items.map((item) => (
                          <tr
                            key={item.id}
                            className={cn(
                              'transition',
                              item.id === lastAdded?.id
                                ? 'bg-emerald-100/90'
                                : 'odd:bg-emerald-50/40 even:bg-white hover:bg-emerald-100/50',
                            )}
                          >
                          <td className="px-3 py-3">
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
                          <td className="px-3 py-3">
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
                                <DecimalInput
                                  min={0}
                                  decimals={2}
                                  value={item.qty}
                                  onValueChange={(qty) =>
                                    updateItem(item.id, { qty })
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
                          <td className="px-3 py-3">
                            {item.kind === 'area' ? (
                              <div>
                                <DecimalInput
                                  min={0}
                                  decimals={2}
                                  value={round(item.qty * item.unitPrice)}
                                  onValueChange={(value) => {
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
                                <DecimalInput
                                  min={0}
                                  decimals={2}
                                  value={item.unitPrice}
                                  onValueChange={(unitPrice) =>
                                    updateItem(item.id, { unitPrice })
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
                          <td className="px-3 py-3">
                            <DecimalInput
                              min={0}
                              decimals={2}
                              value={item.discount}
                              onValueChange={(discount) =>
                                updateItem(item.id, { discount })
                              }
                              className="h-8 w-20 px-2 text-xs"
                              aria-label="Desconto no item"
                            />
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-slate-900">
                            {brl(item.total)}
                          </td>
                          <td className="px-2 py-3 text-right">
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

                  <div className="space-y-3 md:hidden">
                    {draft.items.map((item) => (
                      <div
                        key={item.id}
                        className={cn(
                          'rounded-xl border p-3.5 transition',
                          item.id === lastAdded?.id
                            ? 'border-emerald-400 bg-emerald-100/90 shadow-xs'
                            : 'border-emerald-200 bg-white shadow-xs',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">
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

                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <div>
                            <p className="mb-1 text-[11px] font-medium text-slate-500">
                              Qtd / medidas
                            </p>
                            {item.kind === 'area' ? (
                              <div>
                                <p className="text-sm font-medium text-slate-700">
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
                              <div className="flex items-center gap-1.5">
                                <DecimalInput
                                  min={0}
                                  decimals={2}
                                  value={item.qty}
                                  onValueChange={(qty) =>
                                    updateItem(item.id, { qty })
                                  }
                                  className="h-10 w-full px-3 text-base"
                                  aria-label="Quantidade"
                                />
                                <span className="shrink-0 text-xs text-slate-400">
                                  {unitLabel(item.basis)}
                                </span>
                              </div>
                            )}
                          </div>

                          <div>
                            <p className="mb-1 text-[11px] font-medium text-slate-500">
                              {item.kind === 'area'
                                ? 'Valor da peça (R$)'
                                : `Preço / ${unitLabel(item.basis)}`}
                            </p>
                            {item.kind === 'area' ? (
                              <DecimalInput
                                min={0}
                                decimals={2}
                                value={round(item.qty * item.unitPrice)}
                                onValueChange={(value) => {
                                  updateItem(item.id, {
                                    unitPrice:
                                      item.qty > 0 ? value / item.qty : 0,
                                  })
                                }}
                                className="h-10 w-full px-3 text-base"
                                aria-label="Valor da peça"
                              />
                            ) : (
                              <DecimalInput
                                min={0}
                                decimals={2}
                                value={item.unitPrice}
                                onValueChange={(unitPrice) =>
                                  updateItem(item.id, { unitPrice })
                                }
                                className="h-10 w-full px-3 text-base"
                                aria-label="Preço unitário"
                              />
                            )}
                          </div>

                          <div className="col-span-2">
                            <p className="mb-1 text-[11px] font-medium text-slate-500">
                              Desconto no item (R$)
                            </p>
                            <DecimalInput
                              min={0}
                              decimals={2}
                              value={item.discount}
                              onValueChange={(discount) =>
                                updateItem(item.id, { discount })
                              }
                              className="h-10 w-full px-3 text-base"
                              aria-label="Desconto no item"
                            />
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-emerald-100 pt-2.5">
                          <span className="text-xs font-medium text-slate-500">
                            Total do item
                          </span>
                          <span className="text-base font-bold text-slate-900">
                            {brl(item.total)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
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
                <DecimalInput
                  integer
                  min={0}
                  value={draft.deliveryDays}
                  onValueChange={(deliveryDays) => patch({ deliveryDays })}
                />
              </Field>
              <Field label="Validade do orçamento (dias)">
                <DecimalInput
                  integer
                  min={1}
                  value={draft.validityDays}
                  onValueChange={(validityDays) => patch({ validityDays })}
                />
              </Field>
              <Field label="Deslocamento (R$)">
                <DecimalInput
                  min={0}
                  decimals={2}
                  value={draft.shipping}
                  onValueChange={(shipping) => patch({ shipping })}
                />
              </Field>
              <Field label="Desconto (R$)">
                <DecimalInput
                  min={0}
                  decimals={2}
                  value={draft.discount}
                  onValueChange={(discount) => patch({ discount })}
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
                <DecimalInput
                  min={0}
                  decimals={2}
                  value={draft.payment.deposit}
                  onValueChange={(deposit) => patchPayment({ deposit })}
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
              {totals.machineFee > 0 ? (
                <>
                  <SummaryRow label="Valor à vista (base)" value={brl(totals.base)} />
                  <SummaryRow
                    label="Taxa da maquininha"
                    value={`- ${brl(totals.machineFee)}`}
                    tone="text-red-600"
                  />
                  <SummaryRow
                    label="Líquido na conta"
                    value={brl(totals.netReceived)}
                    strong
                  />
                  <div className="my-1 border-t border-brand-200/60" />
                </>
              ) : null}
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

      {mobileSummaryOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileSummaryOpen(false)}
            aria-hidden="true"
          />
          <div className="pb-safe absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-sm font-semibold text-brand-900">
                  Resumo do orçamento
                </p>
                <p className="text-xs text-slate-500">
                  {draft.items.length} item(ns)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileSummaryOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Fechar
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <SummaryRow label="Subtotal" value={brl(totals.itemsSubtotal)} />
              {totals.discount > 0 ? (
                <SummaryRow
                  label="Desconto"
                  value={`- ${brl(totals.discount)}`}
                  tone="text-red-600"
                />
              ) : null}
              {totals.shipping > 0 ? (
                <SummaryRow label="Deslocamento" value={brl(totals.shipping)} />
              ) : null}
              {totals.cardFee > 0 ? (
                <SummaryRow
                  label="Juros do cartão (nos itens)"
                  value={brl(totals.cardFee)}
                />
              ) : null}
              <div className="my-2 border-t border-slate-100" />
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
                  <SummaryRow label="Sinal" value={brl(totals.deposit)} />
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

            <div className="mt-4 space-y-2 rounded-xl border border-brand-200/70 bg-brand-50/60 p-3.5 text-xs">
              <p className="font-semibold text-brand-900">
                Análise interna (não vai no PDF)
              </p>
              {totals.machineFee > 0 ? (
                <>
                  <SummaryRow label="Valor à vista (base)" value={brl(totals.base)} />
                  <SummaryRow
                    label="Taxa da maquininha"
                    value={`- ${brl(totals.machineFee)}`}
                    tone="text-red-600"
                  />
                  <SummaryRow
                    label="Líquido na conta"
                    value={brl(totals.netReceived)}
                    strong
                  />
                  <div className="my-1 border-t border-brand-200/60" />
                </>
              ) : null}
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
                tone={
                  totals.marginPct >= 0 ? 'text-emerald-700' : 'text-red-600'
                }
              />
            </div>
          </div>
        </div>
      ) : null}

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-brand-100 bg-white/95 px-4 pt-2.5 shadow-[0_-4px_20px_rgba(11,61,117,0.08)] backdrop-blur lg:hidden">
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((open) => !open)}
            className="flex min-w-0 items-center gap-1.5 text-left"
          >
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                Total ({draft.items.length}{' '}
                {draft.items.length === 1 ? 'item' : 'itens'})
              </p>
              <p className="text-base font-bold leading-tight text-brand-900">
                {brl(totals.total)}
              </p>
            </div>
            <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
              Resumo
              <ChevronUp className="h-3 w-3" />
            </span>
          </button>
          {draft.payment.method === 'card' &&
          draft.payment.installments > 1 &&
          totals.balance > 0 ? (
            <span className="shrink-0 text-[11px] font-medium text-slate-500">
              {draft.payment.installments}x de {brl(totals.installmentAmount)}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            disabled={saving}
            onClick={handleCancel}
          >
            <ArrowLeft className="h-4 w-4" />
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving} className="flex-1">
            <Save className="h-4 w-4" />
            {saving ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      </div>

      <ProductForm
        open={catalogFormOpen}
        product={null}
        categories={categories}
        products={products ?? []}
        settings={settings}
        onClose={() => setCatalogFormOpen(false)}
        onSaved={(savedProduct) => {
          setCreatedCatalogItem((current) => ({
            product: savedProduct,
            seq: (current?.seq ?? 0) + 1,
          }))
        }}
      />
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

function buildAddStateForProduct(selected: Product, taxPct: number): AddState {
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
  return {
    productId: selected.id,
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
  }
}

function AddItemPanel({
  products,
  categories,
  taxPct,
  onAdd,
  onOpenCatalogForm,
  createdProduct,
}: {
  products: Product[]
  categories: ProductCategory[]
  taxPct: number
  onAdd: (item: QuoteItem) => void
  onOpenCatalogForm: () => void
  createdProduct: { product: Product; seq: number } | null
}) {
  const [mode, setMode] = useState<'catalog' | 'custom'>(() =>
    products.length > 0 ? 'catalog' : 'custom',
  )
  const [add, setAdd] = useState<AddState>(emptyAdd)
  const [selectedCategory, setSelectedCategory] = useState('')
  const [selectedBrand, setSelectedBrand] = useState('')
  const [quickSearch, setQuickSearch] = useState('')
  const [error, setError] = useState('')
  const [handledSeq, setHandledSeq] = useState(0)

  if (createdProduct && createdProduct.seq !== handledSeq) {
    setHandledSeq(createdProduct.seq)
    const created = createdProduct.product
    if (created.active) {
      const parsed = splitCategoryPath(created.category)
      setMode('catalog')
      setSelectedCategory(parsed.root || UNBRANDED_KEY)
      setSelectedBrand(parsed.brand || '')
      setQuickSearch('')
      setError('')
      setAdd(buildAddStateForProduct(created, taxPct))
    }
  }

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
    setAdd(buildAddStateForProduct(selected, taxPct))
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
    clearCatalogSteps()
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
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onOpenCatalogForm}
            className="h-8 text-xs"
          >
            <PackagePlus className="h-3.5 w-3.5 text-brand-600" />
            Novo no catálogo
          </Button>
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
      </div>

      {mode === 'catalog' ? (
        <div className="mt-3 space-y-3">
          {products.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-center text-xs text-slate-500">
              <p>Nenhum produto cadastrado no catálogo ainda.</p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onOpenCatalogForm}
                >
                  <PackagePlus className="h-3.5 w-3.5" />
                  Cadastrar produto agora
                </Button>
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
                      Nenhum produto encontrado.{' '}
                      <button
                        type="button"
                        onClick={onOpenCatalogForm}
                        className="font-semibold text-brand-600 underline"
                      >
                        Cadastrar no catálogo
                      </button>{' '}
                      ou use a aba{' '}
                      <button
                        type="button"
                        onClick={() => setMode('custom')}
                        className="font-semibold text-brand-600 underline"
                      >
                        Item avulso
                      </button>
                      .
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
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {[
                              product.name,
                              'Capô',
                              'Para-brisa',
                              'Laterais',
                              'Para-choque',
                              'Faróis',
                              'Teto',
                            ]
                              .filter(Boolean)
                              .map((label) => (
                                <button
                                  key={label}
                                  type="button"
                                  onClick={() =>
                                    setAdd((current) => ({
                                      ...current,
                                      description:
                                        label === product.name
                                          ? product.name
                                          : `${product.name} — ${label}`,
                                    }))
                                  }
                                  className="rounded-full border border-brand-200 bg-brand-50/70 px-2.5 py-1 text-[11px] font-medium text-brand-700 transition hover:bg-brand-100"
                                >
                                  {label === product.name
                                    ? `Usar "${product.name}"`
                                    : label}
                                </button>
                              ))}
                          </div>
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
