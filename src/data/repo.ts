import { supabase } from '../lib/supabase'
import { createDefaultSettings, db } from '../db/db'
import type {
  Client,
  Product,
  Quote,
  QuoteItem,
  Settings,
  Vehicle,
} from '../db/types'
import { isSupabaseConfigured } from '../lib/supabase'
import { emitDataChange } from './store'
import {
  clientFromRow,
  clientToRow,
  productFromRow,
  productToRow,
  quoteFromRow,
  quoteItemFromRow,
  quoteItemToRow,
  quoteToRow,
  settingsFromRow,
  settingsToRow,
  vehicleFromRow,
  vehicleToRow,
  type ClientRow,
  type ProductRow,
  type QuoteItemRow,
  type QuoteRow,
  type SettingsRow,
  type VehicleRow,
} from './mappers'

/* ------------------------------------------------------------------ */
/* Infraestrutura                                                      */
/* ------------------------------------------------------------------ */

function client() {
  if (!supabase) throw new Error('Supabase não configurado.')
  return supabase
}

async function ownerId(): Promise<string> {
  const { data, error } = await client().auth.getSession()
  if (error || !data.session?.user.id) {
    throw new Error('Sessão expirada. Entre novamente.')
  }
  return data.session.user.id
}

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

async function insertChunks(
  table: string,
  rows: Array<Record<string, unknown> | object>,
  size = 500,
): Promise<void> {
  for (let index = 0; index < rows.length; index += size) {
    const { error } = await client()
      .from(table)
      .insert(rows.slice(index, index + size))
    check(error)
  }
}

/* ------------------------------------------------------------------ */
/* Produtos                                                            */
/* ------------------------------------------------------------------ */

export async function listProducts(): Promise<Product[]> {
  if (!isSupabaseConfigured) return db.products.orderBy('name').toArray()
  const owner = await ownerId()
  const { data, error } = await client()
    .from('products')
    .select('*')
    .eq('owner_id', owner)
    .order('name')
  check(error)
  return ((data ?? []) as ProductRow[]).map(productFromRow)
}

export async function saveProduct(product: Product): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.products.put(product)
    emitDataChange()
    return
  }
  const owner = await ownerId()
  const { error } = await client()
    .from('products')
    .upsert(productToRow(product, owner))
  check(error)
  emitDataChange()
}

export async function deleteProduct(id: string): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.products.delete(id)
    emitDataChange()
    return
  }
  const { error } = await client().from('products').delete().eq('id', id)
  check(error)
  emitDataChange()
}

export async function countProducts(): Promise<number> {
  if (!isSupabaseConfigured) return db.products.count()
  const owner = await ownerId()
  const { count, error } = await client()
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', owner)
  check(error)
  return count ?? 0
}

/* ------------------------------------------------------------------ */
/* Clientes                                                            */
/* ------------------------------------------------------------------ */

export async function listClients(): Promise<Client[]> {
  if (!isSupabaseConfigured) return db.clients.orderBy('name').toArray()
  const owner = await ownerId()
  const { data, error } = await client()
    .from('clients')
    .select('*')
    .eq('owner_id', owner)
    .order('name')
  check(error)
  return ((data ?? []) as ClientRow[]).map(clientFromRow)
}

export async function saveClient(item: Client): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.clients.put(item)
    emitDataChange()
    return
  }
  const owner = await ownerId()
  const { error } = await client()
    .from('clients')
    .upsert(clientToRow(item, owner))
  check(error)
  emitDataChange()
}

export async function deleteClient(id: string): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.clients.delete(id)
    emitDataChange()
    return
  }
  const { error } = await client().from('clients').delete().eq('id', id)
  check(error)
  emitDataChange()
}

export async function countClients(): Promise<number> {
  if (!isSupabaseConfigured) return db.clients.count()
  const owner = await ownerId()
  const { count, error } = await client()
    .from('clients')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', owner)
  check(error)
  return count ?? 0
}

/* ------------------------------------------------------------------ */
/* Veículos                                                            */
/* ------------------------------------------------------------------ */

export async function listVehicles(): Promise<Vehicle[]> {
  if (!isSupabaseConfigured) return db.vehicles.orderBy('plate').toArray()
  const owner = await ownerId()
  const { data, error } = await client()
    .from('vehicles')
    .select('*')
    .eq('owner_id', owner)
    .order('plate')
  check(error)
  return ((data ?? []) as VehicleRow[]).map(vehicleFromRow)
}

export async function saveVehicle(item: Vehicle): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.vehicles.put(item)
    emitDataChange()
    return
  }
  const owner = await ownerId()
  const { error } = await client()
    .from('vehicles')
    .upsert(vehicleToRow(item, owner))
  check(error)
  emitDataChange()
}

export async function deleteVehicle(id: string): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.vehicles.delete(id)
    emitDataChange()
    return
  }
  const { error } = await client().from('vehicles').delete().eq('id', id)
  check(error)
  emitDataChange()
}

/* ------------------------------------------------------------------ */
/* Orçamentos                                                          */
/* ------------------------------------------------------------------ */

async function cloudQuoteItems(
  owner: string,
  quoteIds: string[],
): Promise<Map<string, QuoteItem[]>> {
  const grouped = new Map<string, QuoteItem[]>()
  if (quoteIds.length === 0) return grouped
  const { data, error } = await client()
    .from('quote_items')
    .select('*')
    .eq('owner_id', owner)
    .in('quote_id', quoteIds)
    .order('position')
  check(error)
  for (const row of (data ?? []) as QuoteItemRow[]) {
    const list = grouped.get(row.quote_id) ?? []
    list.push(quoteItemFromRow(row))
    grouped.set(row.quote_id, list)
  }
  return grouped
}

export async function listQuotes(): Promise<Quote[]> {
  if (!isSupabaseConfigured) {
    return db.quotes.orderBy('createdAt').reverse().toArray()
  }
  const owner = await ownerId()
  const { data, error } = await client()
    .from('quotes')
    .select('*')
    .eq('owner_id', owner)
    .order('created_at', { ascending: false })
  check(error)
  const rows = (data ?? []) as QuoteRow[]
  const items = await cloudQuoteItems(
    owner,
    rows.map((row) => row.id),
  )
  return rows.map((row) => quoteFromRow(row, items.get(row.id) ?? []))
}

export async function getQuote(id: string): Promise<Quote | null> {
  if (!isSupabaseConfigured) return (await db.quotes.get(id)) ?? null
  const owner = await ownerId()
  const { data, error } = await client()
    .from('quotes')
    .select('*')
    .eq('owner_id', owner)
    .eq('id', id)
    .maybeSingle()
  check(error)
  if (!data) return null
  const items = await cloudQuoteItems(owner, [id])
  return quoteFromRow(data as QuoteRow, items.get(id) ?? [])
}

export async function saveQuote(quote: Quote): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.quotes.put(quote)
    emitDataChange()
    return
  }
  const owner = await ownerId()
  const { error } = await client()
    .from('quotes')
    .upsert(quoteToRow(quote, owner))
  check(error)

  if (quote.items.length > 0) {
    const rows = quote.items.map((item, index) =>
      quoteItemToRow(item, quote.id, owner, index),
    )
    const { error: upsertError } = await client()
      .from('quote_items')
      .upsert(rows)
    check(upsertError)

    const keepIds = `(${quote.items.map((item) => `"${item.id.replace(/"/g, '')}"`).join(',')})`
    const { error: pruneError } = await client()
      .from('quote_items')
      .delete()
      .eq('owner_id', owner)
      .eq('quote_id', quote.id)
      .not('id', 'in', keepIds)
    check(pruneError)
  } else {
    const { error: deleteError } = await client()
      .from('quote_items')
      .delete()
      .eq('owner_id', owner)
      .eq('quote_id', quote.id)
    check(deleteError)
  }

  emitDataChange()
}

export type QuotePatch = Partial<
  Pick<Quote, 'status' | 'sentAt' | 'approvedAt' | 'updatedAt'>
>

export async function updateQuote(
  id: string,
  patch: QuotePatch,
): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.quotes.update(id, patch)
    emitDataChange()
    return
  }
  const row: Record<string, unknown> = {
    updated_at: patch.updatedAt ?? new Date().toISOString(),
  }
  if (patch.status !== undefined) row.status = patch.status
  if (patch.sentAt !== undefined) row.sent_at = patch.sentAt
  if (patch.approvedAt !== undefined) row.approved_at = patch.approvedAt
  const { error } = await client().from('quotes').update(row).eq('id', id)
  check(error)
  emitDataChange()
}

export async function deleteQuote(id: string): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.quotes.delete(id)
    emitDataChange()
    return
  }
  const { error } = await client().from('quotes').delete().eq('id', id)
  check(error)
  emitDataChange()
}

export async function countQuotes(): Promise<number> {
  if (!isSupabaseConfigured) return db.quotes.count()
  const owner = await ownerId()
  const { count, error } = await client()
    .from('quotes')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', owner)
  check(error)
  return count ?? 0
}

export async function nextQuoteNumber(date = new Date()): Promise<string> {
  const year = date.getFullYear()
  const prefix = `${year}-`
  let numbers: string[]

  if (!isSupabaseConfigured) {
    const quotes = await db.quotes
      .where('number')
      .startsWith(prefix)
      .toArray()
    numbers = quotes.map((quote) => quote.number)
  } else {
    const owner = await ownerId()
    const { data, error } = await client()
      .from('quotes')
      .select('number')
      .eq('owner_id', owner)
      .like('number', `${prefix}%`)
    check(error)
    numbers = ((data ?? []) as Array<{ number: string }>).map(
      (row) => row.number,
    )
  }

  let max = 0
  for (const number of numbers) {
    const sequence = Number.parseInt(number.slice(prefix.length), 10)
    if (Number.isFinite(sequence) && sequence > max) max = sequence
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`
}

/* ------------------------------------------------------------------ */
/* Configurações                                                       */
/* ------------------------------------------------------------------ */

export async function getSettings(): Promise<Settings> {
  if (!isSupabaseConfigured) {
    return (await db.settings.get('app')) ?? createDefaultSettings()
  }
  const owner = await ownerId()
  const { data, error } = await client()
    .from('settings')
    .select('*')
    .eq('owner_id', owner)
    .maybeSingle()
  check(error)
  if (!data) return createDefaultSettings()
  return settingsFromRow(data as SettingsRow)
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.settings.put(settings)
    emitDataChange()
    return
  }
  const owner = await ownerId()
  const { error } = await client()
    .from('settings')
    .upsert(settingsToRow(settings, owner))
  check(error)
  emitDataChange()
}

/* ------------------------------------------------------------------ */
/* Backup / restauração                                                */
/* ------------------------------------------------------------------ */

export interface DataSnapshot {
  settings: Settings
  products: Product[]
  clients: Client[]
  vehicles: Vehicle[]
  quotes: Quote[]
}

const DATA_TABLES = [
  'quote_items',
  'quotes',
  'products',
  'clients',
  'vehicles',
  'settings',
] as const

export async function clearAllData(): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.transaction(
      'rw',
      db.products,
      db.clients,
      db.vehicles,
      db.quotes,
      db.settings,
      async () => {
        await Promise.all([
          db.products.clear(),
          db.clients.clear(),
          db.vehicles.clear(),
          db.quotes.clear(),
          db.settings.clear(),
        ])
        await db.settings.put(createDefaultSettings())
      },
    )
    emitDataChange()
    return
  }

  const owner = await ownerId()
  for (const table of DATA_TABLES) {
    const { error } = await client().from(table).delete().eq('owner_id', owner)
    check(error)
  }
  const { error } = await client()
    .from('settings')
    .upsert(settingsToRow(createDefaultSettings(), owner))
  check(error)
  emitDataChange()
}

export async function replaceAllData(snapshot: DataSnapshot): Promise<void> {
  if (!isSupabaseConfigured) {
    await db.transaction(
      'rw',
      db.products,
      db.clients,
      db.vehicles,
      db.quotes,
      db.settings,
      async () => {
        await Promise.all([
          db.products.clear(),
          db.clients.clear(),
          db.vehicles.clear(),
          db.quotes.clear(),
          db.settings.clear(),
        ])
        await db.settings.put({ ...snapshot.settings, id: 'app' })
        if (snapshot.products.length) {
          await db.products.bulkPut(snapshot.products)
        }
        if (snapshot.clients.length) {
          await db.clients.bulkPut(snapshot.clients)
        }
        if (snapshot.vehicles.length) {
          await db.vehicles.bulkPut(snapshot.vehicles)
        }
        if (snapshot.quotes.length) {
          await db.quotes.bulkPut(snapshot.quotes)
        }
      },
    )
    emitDataChange()
    return
  }

  const owner = await ownerId()
  for (const table of DATA_TABLES) {
    const { error } = await client().from(table).delete().eq('owner_id', owner)
    check(error)
  }

  const { error: settingsError } = await client()
    .from('settings')
    .upsert(settingsToRow(snapshot.settings, owner))
  check(settingsError)

  await insertChunks(
    'products',
    snapshot.products.map((product) => productToRow(product, owner)),
  )
  await insertChunks(
    'clients',
    snapshot.clients.map((item) => clientToRow(item, owner)),
  )
  await insertChunks(
    'vehicles',
    snapshot.vehicles.map((item) => vehicleToRow(item, owner)),
  )
  await insertChunks(
    'quotes',
    snapshot.quotes.map((quote) => quoteToRow(quote, owner)),
  )

  const itemRows = snapshot.quotes.flatMap((quote) =>
    quote.items.map((item, index) =>
      quoteItemToRow(item, quote.id, owner, index),
    ),
  )
  await insertChunks('quote_items', itemRows)

  emitDataChange()
}
