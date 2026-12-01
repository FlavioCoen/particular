import { newId } from '../db/db'
import type { Client, Quote, QuoteClient, QuoteVehicle, Vehicle } from '../db/types'
import {
  listClients,
  listVehicles,
  nextQuoteNumber as repositoryNextQuoteNumber,
  saveClient,
  saveQuote,
  saveVehicle,
} from '../data/repo'
import { normalizePlate, nowIso, onlyDigits } from './format'

export async function nextQuoteNumber(date = new Date()): Promise<string> {
  return repositoryNextQuoteNumber(date)
}

async function upsertClient(client: QuoteClient): Promise<string | null> {
  const name = client.name.trim()
  if (!name) return null
  const phone = onlyDigits(client.phone)
  const now = nowIso()

  const all = await listClients()
  const existing =
    (phone ? all.find((item) => item.phone === phone) : undefined) ??
    all.find((item) => item.name.trim().toLowerCase() === name.toLowerCase()) ??
    null

  const data = {
    name,
    phone: phone || '',
    document: client.document.trim(),
    email: client.email.trim(),
    address: client.address.trim(),
    updatedAt: now,
  }

  if (existing) {
    await saveClient({ ...existing, ...data })
    return existing.id
  }

  const created: Client = { id: newId(), ...data, createdAt: now }
  await saveClient(created)
  return created.id
}

async function upsertVehicle(vehicle: QuoteVehicle): Promise<string | null> {
  const plate = normalizePlate(vehicle.plate)
  if (!plate) return null
  const now = nowIso()

  const all = await listVehicles()
  const existing = all.find((item) => item.plate === plate) ?? null
  const data = {
    plate,
    brand: vehicle.brand.trim(),
    model: vehicle.model.trim(),
    year: vehicle.year.trim(),
    color: vehicle.color.trim(),
    updatedAt: now,
  }

  if (existing) {
    await saveVehicle({ ...existing, ...data })
    return existing.id
  }

  const created: Vehicle = { id: newId(), ...data, createdAt: now }
  await saveVehicle(created)
  return created.id
}

export async function persistQuote(quote: Quote): Promise<Quote> {
  const saved: Quote = {
    ...quote,
    items: quote.items.map((item) => ({ ...item })),
  }
  saved.clientId = await upsertClient(saved.client)
  saved.vehicleId = saved.vehicle ? await upsertVehicle(saved.vehicle) : null
  await saveQuote(saved)
  return saved
}

export function emptyClient(): QuoteClient {
  return { name: '', phone: '', document: '', email: '', address: '' }
}

export function emptyVehicle(): QuoteVehicle {
  return { plate: '', brand: '', model: '', year: '', color: '' }
}
