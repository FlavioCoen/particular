import type {
  Client,
  Company,
  Defaults,
  PriceBasis,
  Product,
  ProductCategory,
  ProductKind,
  ProductOptionGroup,
  ProductVariant,
  Quote,
  QuoteClient,
  QuoteItem,
  QuoteItemOption,
  QuotePayment,
  QuoteStatus,
  QuoteType,
  QuoteVehicle,
  Roll,
  Settings,
  Vehicle,
} from '../db/types'

function num(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function optionalNum(value: unknown): number | undefined {
  const parsed = numOrNull(value)
  return parsed === null ? undefined : parsed
}

function bool(value: unknown, fallback = true): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function optionGroupsFromJson(value: unknown): ProductOptionGroup[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const group = raw as {
      id?: unknown
      name?: unknown
      options?: unknown
    }
    const id = text(group.id)
    const name = text(group.name)
    if (!id || !name.trim()) return []
    const options = Array.isArray(group.options)
      ? group.options.flatMap((rawOption) => {
          if (!rawOption || typeof rawOption !== 'object') return []
          const option = rawOption as { id?: unknown; label?: unknown }
          const optionId = text(option.id)
          const label = text(option.label)
          return optionId && label.trim() ? [{ id: optionId, label }] : []
        })
      : []
    return [{ id, name, options }]
  })
}

function variantsFromJson(value: unknown): ProductVariant[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const variant = raw as {
      id?: unknown
      selections?: unknown
      price?: unknown
      cost?: unknown
    }
    const id = text(variant.id)
    const selections: Record<string, string> = {}
    if (variant.selections && typeof variant.selections === 'object') {
      for (const [groupId, optionId] of Object.entries(variant.selections)) {
        if (typeof optionId === 'string' && optionId) {
          selections[groupId] = optionId
        }
      }
    }
    if (!id || Object.keys(selections).length === 0) return []
    return [
      {
        id,
        selections,
        price: num(variant.price),
        cost: numOrNull(variant.cost),
      },
    ]
  })
}

function quoteItemOptionsFromJson(value: unknown): QuoteItemOption[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const option = raw as {
      groupId?: unknown
      groupName?: unknown
      optionId?: unknown
      optionLabel?: unknown
    }
    const groupId = text(option.groupId)
    const optionId = text(option.optionId)
    if (!groupId || !optionId) return []
    return [
      {
        groupId,
        groupName: text(option.groupName),
        optionId,
        optionLabel: text(option.optionLabel),
      },
    ]
  })
}

function categoriesFromJson(value: unknown): ProductCategory[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const category = raw as { id?: unknown; name?: unknown; parentId?: unknown }
    const id = text(category.id)
    const name = text(category.name).trim()
    if (!id || !name) return []
    const parentId =
      typeof category.parentId === 'string' && category.parentId
        ? category.parentId
        : null
    return [{ id, name, parentId }]
  })
}

function cardFeesFromJson(value: unknown): number[] {
  const list = Array.isArray(value) ? value : []
  return Array.from({ length: 12 }, (_, index) =>
    Math.max(0, num(list[index])),
  )
}

/* ------------------------------------------------------------------ */
/* Produtos                                                            */
/* ------------------------------------------------------------------ */

export interface ProductRow {
  id: string
  owner_id: string
  name: string
  kind: ProductKind
  basis: PriceBasis
  category: string
  active: boolean
  cost: number | string
  margin_pct: number | string
  tax_pct: number | string | null
  price_override: number | string | null
  roll: Roll | null
  option_groups: unknown
  variants: unknown
  description: string
  created_at: string
  updated_at: string
}

export function productFromRow(row: ProductRow): Product {
  const roll = row.roll
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    basis: row.basis,
    category: row.category ?? '',
    active: bool(row.active),
    cost: num(row.cost),
    marginPct: num(row.margin_pct),
    taxPct: numOrNull(row.tax_pct),
    priceOverride: numOrNull(row.price_override),
    roll: roll
      ? {
          widthCm: num(roll.widthCm),
          lengthCm: num(roll.lengthCm),
          cost: num(roll.cost),
          wastePct: num(roll.wastePct),
          pieceWidthCm: optionalNum(roll.pieceWidthCm),
          pieceHeightCm: optionalNum(roll.pieceHeightCm),
          pricePerMeter: optionalNum(roll.pricePerMeter),
        }
      : null,
    optionGroups: optionGroupsFromJson(row.option_groups),
    variants: variantsFromJson(row.variants),
    description: row.description ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function productToRow(product: Product, ownerId: string): ProductRow {
  return {
    id: product.id,
    owner_id: ownerId,
    name: product.name,
    kind: product.kind,
    basis: product.basis,
    category: product.category,
    active: product.active,
    cost: product.cost,
    margin_pct: product.marginPct,
    tax_pct: product.taxPct,
    price_override: product.priceOverride,
    roll: product.roll,
    option_groups: product.optionGroups ?? [],
    variants: product.variants ?? [],
    description: product.description,
    created_at: product.createdAt,
    updated_at: product.updatedAt,
  }
}

/* ------------------------------------------------------------------ */
/* Clientes                                                            */
/* ------------------------------------------------------------------ */

export interface ClientRow {
  id: string
  owner_id: string
  name: string
  phone: string
  document: string
  email: string
  address: string
  created_at: string
  updated_at: string
}

export function clientFromRow(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? '',
    document: row.document ?? '',
    email: row.email ?? '',
    address: row.address ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function clientToRow(client: Client, ownerId: string): ClientRow {
  return {
    id: client.id,
    owner_id: ownerId,
    name: client.name,
    phone: client.phone,
    document: client.document,
    email: client.email,
    address: client.address,
    created_at: client.createdAt,
    updated_at: client.updatedAt,
  }
}

/* ------------------------------------------------------------------ */
/* Veículos                                                            */
/* ------------------------------------------------------------------ */

export interface VehicleRow {
  id: string
  owner_id: string
  plate: string
  brand: string
  model: string
  year: string
  color: string
  created_at: string
  updated_at: string
}

export function vehicleFromRow(row: VehicleRow): Vehicle {
  return {
    id: row.id,
    plate: row.plate,
    brand: row.brand ?? '',
    model: row.model ?? '',
    year: row.year ?? '',
    color: row.color ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function vehicleToRow(vehicle: Vehicle, ownerId: string): VehicleRow {
  return {
    id: vehicle.id,
    owner_id: ownerId,
    plate: vehicle.plate,
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    color: vehicle.color,
    created_at: vehicle.createdAt,
    updated_at: vehicle.updatedAt,
  }
}

/* ------------------------------------------------------------------ */
/* Orçamentos e itens                                                  */
/* ------------------------------------------------------------------ */

export interface QuoteRow {
  id: string
  owner_id: string
  number: string
  type: QuoteType
  status: QuoteStatus
  client: Partial<QuoteClient> | null
  client_id: string | null
  vehicle: Partial<QuoteVehicle> | null
  vehicle_id: string | null
  delivery_days: number | string
  validity_days: number | string
  shipping: number | string
  discount: number | string
  notes: string
  payment: Partial<QuotePayment> | null
  created_at: string
  updated_at: string
  sent_at: string | null
  approved_at: string | null
}

export interface QuoteItemRow {
  id: string
  owner_id: string
  quote_id: string
  product_id: string | null
  kind: ProductKind
  basis: PriceBasis
  description: string
  variant_label: string | null
  variant: unknown
  qty: number | string
  width_cm: number | string | null
  height_cm: number | string | null
  unit_price: number | string
  unit_cost: number | string
  discount: number | string
  total: number | string
  cost_total: number | string
  position: number
}

function clientFromJson(value: Partial<QuoteClient> | null): QuoteClient {
  return {
    name: text(value?.name),
    phone: text(value?.phone),
    document: text(value?.document),
    email: text(value?.email),
    address: text(value?.address),
  }
}

function vehicleFromJson(value: Partial<QuoteVehicle> | null): QuoteVehicle | null {
  if (!value) return null
  return {
    plate: text(value.plate),
    brand: text(value.brand),
    model: text(value.model),
    year: text(value.year),
    color: text(value.color),
  }
}

function paymentFromJson(value: Partial<QuotePayment> | null): QuotePayment {
  return {
    method: value?.method ?? 'pix',
    installments: num(value?.installments, 1),
    deposit: num(value?.deposit),
    cardFeePct: num(value?.cardFeePct),
    passCardFee:
      typeof value?.passCardFee === 'boolean' ? value.passCardFee : true,
  }
}

export function quoteFromRow(row: QuoteRow, items: QuoteItem[]): Quote {
  return {
    id: row.id,
    number: row.number,
    type: row.type,
    status: row.status,
    client: clientFromJson(row.client),
    clientId: row.client_id,
    vehicle: vehicleFromJson(row.vehicle),
    vehicleId: row.vehicle_id,
    items,
    deliveryDays: num(row.delivery_days),
    validityDays: num(row.validity_days),
    shipping: num(row.shipping),
    discount: num(row.discount),
    notes: row.notes ?? '',
    payment: paymentFromJson(row.payment),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sentAt: row.sent_at,
    approvedAt: row.approved_at,
  }
}

export function quoteToRow(quote: Quote, ownerId: string): QuoteRow {
  return {
    id: quote.id,
    owner_id: ownerId,
    number: quote.number,
    type: quote.type,
    status: quote.status,
    client: quote.client,
    client_id: quote.clientId,
    vehicle: quote.vehicle,
    vehicle_id: quote.vehicleId,
    delivery_days: quote.deliveryDays,
    validity_days: quote.validityDays,
    shipping: quote.shipping,
    discount: quote.discount,
    notes: quote.notes,
    payment: quote.payment,
    created_at: quote.createdAt,
    updated_at: quote.updatedAt,
    sent_at: quote.sentAt,
    approved_at: quote.approvedAt,
  }
}

export function quoteItemFromRow(row: QuoteItemRow): QuoteItem {
  return {
    id: row.id,
    productId: row.product_id,
    kind: row.kind,
    basis: row.basis,
    description: row.description,
    variantLabel: text(row.variant_label),
    variant: quoteItemOptionsFromJson(row.variant),
    qty: num(row.qty),
    widthCm: numOrNull(row.width_cm),
    heightCm: numOrNull(row.height_cm),
    unitPrice: num(row.unit_price),
    unitCost: num(row.unit_cost),
    discount: num(row.discount),
    total: num(row.total),
    costTotal: num(row.cost_total),
  }
}

export function quoteItemToRow(
  item: QuoteItem,
  quoteId: string,
  ownerId: string,
  position: number,
): QuoteItemRow {
  return {
    id: item.id,
    owner_id: ownerId,
    quote_id: quoteId,
    product_id: item.productId,
    kind: item.kind,
    basis: item.basis,
    description: item.description,
    variant_label: item.variantLabel ?? '',
    variant: item.variant && item.variant.length > 0 ? item.variant : null,
    qty: item.qty,
    width_cm: item.widthCm,
    height_cm: item.heightCm,
    unit_price: item.unitPrice,
    unit_cost: item.unitCost,
    discount: item.discount,
    total: item.total,
    cost_total: item.costTotal,
    position,
  }
}

/* ------------------------------------------------------------------ */
/* Configurações                                                       */
/* ------------------------------------------------------------------ */

export interface SettingsRow {
  owner_id: string
  company: Partial<Company> | null
  defaults: Partial<Defaults> | null
  updated_at: string
}

export function settingsFromRow(row: SettingsRow): Settings {
  const company = row.company ?? {}
  const defaults = row.defaults ?? {}
  return {
    id: 'app',
    company: {
      name: text(company.name),
      document: text(company.document),
      phone: text(company.phone),
      email: text(company.email),
      address: text(company.address),
      logo: typeof company.logo === 'string' ? company.logo : null,
    },
    defaults: {
      taxPct: num(defaults.taxPct),
      marginPct: num(defaults.marginPct),
      hourlyRate: num(defaults.hourlyRate),
      shippingFee: num(defaults.shippingFee),
      validityDays: num(defaults.validityDays, 7),
      cardFees: cardFeesFromJson(defaults.cardFees),
      categories: categoriesFromJson(defaults.categories),
    },
    updatedAt: row.updated_at,
  }
}

export function settingsToRow(settings: Settings, ownerId: string): SettingsRow {
  return {
    owner_id: ownerId,
    company: settings.company,
    defaults: settings.defaults,
    updated_at: settings.updatedAt,
  }
}
