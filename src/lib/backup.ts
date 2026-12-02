import { createDefaultSettings } from '../db/db'
import type { Client, Product, Quote, Settings, Vehicle } from '../db/types'
import {
  clearAllData as repositoryClearAllData,
  getSettings,
  listClients,
  listProducts,
  listQuotes,
  listVehicles,
  replaceAllData,
} from '../data/repo'

export interface BackupFile {
  app: 'orcamentos'
  version: 1
  exportedAt: string
  settings: Settings
  products: Product[]
  clients: Client[]
  vehicles: Vehicle[]
  quotes: Quote[]
}

export async function buildBackup(): Promise<BackupFile> {
  const [settings, products, clients, vehicles, quotes] = await Promise.all([
    getSettings(),
    listProducts(),
    listClients(),
    listVehicles(),
    listQuotes(),
  ])
  return {
    app: 'orcamentos',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: settings ?? createDefaultSettings(),
    products,
    clients,
    vehicles,
    quotes,
  }
}

export async function downloadBackup(): Promise<void> {
  const data = await buildBackup()
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const stamp = new Date().toISOString().slice(0, 10)
  link.href = url
  link.download = `orcamentos-backup-${stamp}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function assertArray(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`Backup inválido: "${field}" não é uma lista.`)
  }
  return value
}

export async function importBackup(file: File): Promise<BackupFile> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('O arquivo não é um JSON válido.')
  }

  const data = parsed as Partial<BackupFile>
  if (data.app !== 'orcamentos') {
    throw new Error('Este arquivo não é um backup do aplicativo de orçamentos.')
  }

  const fallbackSettings = createDefaultSettings()
  const rawSettings = (data.settings ?? fallbackSettings) as Partial<Settings>
  const settings: Settings = {
    id: 'app',
    company: {
      ...fallbackSettings.company,
      ...(rawSettings.company ?? {}),
    },
    defaults: {
      ...fallbackSettings.defaults,
      ...(rawSettings.defaults ?? {}),
      cardFees: Array.from({ length: 12 }, (_, index) =>
        Number(rawSettings.defaults?.cardFees?.[index] ?? 0) || 0,
      ),
      categories: Array.isArray(rawSettings.defaults?.categories)
        ? rawSettings.defaults.categories
        : [],
    },
    updatedAt: rawSettings.updatedAt ?? new Date().toISOString(),
  }

  const products = (assertArray(data.products, 'products') as Product[]).map(
    (product) => ({
      ...product,
      optionGroups: Array.isArray(product.optionGroups)
        ? product.optionGroups
        : [],
      variants: Array.isArray(product.variants) ? product.variants : [],
    }),
  )
  const clients = assertArray(data.clients, 'clients') as Client[]
  const vehicles = assertArray(data.vehicles, 'vehicles') as Vehicle[]
  const quotes = (assertArray(data.quotes, 'quotes') as Quote[]).map(
    (quote) => ({
      ...quote,
      payment: {
        ...quote.payment,
        passCardFee: quote.payment?.passCardFee !== false,
      },
      items: Array.isArray(quote.items) ? quote.items : [],
    }),
  )

  await replaceAllData({ settings, products, clients, vehicles, quotes })

  return {
    app: 'orcamentos',
    version: 1,
    exportedAt: data.exportedAt ?? new Date().toISOString(),
    settings,
    products,
    clients,
    vehicles,
    quotes,
  }
}

export async function clearAllData(): Promise<void> {
  await repositoryClearAllData()
}
