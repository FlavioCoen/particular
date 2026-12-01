import type {
  Client,
  Company,
  Defaults,
  PriceBasis,
  Product,
  ProductKind,
  Quote,
  QuoteClient,
  QuoteItem,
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

function bool(value: unknown, fallback = true): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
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
        }
      : null,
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
