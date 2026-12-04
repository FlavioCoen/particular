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
  const byPhone = phone ? all.find((item) => item.phone === phone) : undefined
  const byName = !byPhone
    ? all.find((item) => {
        if (item.name.trim().toLowerCase() !== name.toLowerCase()) return false
        // Homônimo com telefone diferente não deve sobrescrever o outro cliente.
        if (phone && item.phone && item.phone !== phone) return false
        return true
      })
    : undefined
  const existing = byPhone ?? byName ?? null

  if (existing) {
    await saveClient({
      ...existing,
      name,
      phone: phone || existing.phone,
      document: client.document.trim() || existing.document,
      email: client.email.trim() || existing.email,
      address: client.address.trim() || existing.address,
      updatedAt: now,
    })
    return existing.id
  }

  const created: Client = {
    id: newId(),
    name,
    phone: phone || '',
    document: client.document.trim(),
    email: client.email.trim(),
    address: client.address.trim(),
    createdAt: now,
    updatedAt: now,
  }
  await saveClient(created)
  return created.id
}

async function upsertVehicle(vehicle: QuoteVehicle): Promise<string | null> {
  const plate = normalizePlate(vehicle.plate)
  if (!plate) return null
  const now = nowIso()

  const all = await listVehicles()
  const existing = all.find((item) => item.plate === plate) ?? null

  if (existing) {
    await saveVehicle({
      ...existing,
      plate,
      brand: vehicle.brand.trim() || existing.brand,
      model: vehicle.model.trim() || existing.model,
      year: vehicle.year.trim() || existing.year,
      color: vehicle.color.trim() || existing.color,
      updatedAt: now,
    })
    return existing.id
  }

  const created: Vehicle = {
    id: newId(),
    plate,
    brand: vehicle.brand.trim(),
    model: vehicle.model.trim(),
    year: vehicle.year.trim(),
    color: vehicle.color.trim(),
    createdAt: now,
    updatedAt: now,
  }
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
