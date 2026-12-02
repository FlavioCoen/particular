import Dexie, { type Table } from 'dexie'
import { isSupabaseConfigured } from '../lib/supabase'
import type {
  Client,
  Defaults,
  Product,
  Quote,
  Settings,
  Vehicle,
} from './types'

export const DEFAULT_DEFAULTS: Defaults = {
  taxPct: 8,
  marginPct: 40,
  hourlyRate: 60,
  shippingFee: 0,
  validityDays: 7,
  cardFees: Array.from({ length: 12 }, () => 0),
  categories: [],
}

export function createDefaultSettings(): Settings {
  return {
    id: 'app',
    company: {
      name: 'Minha Empresa',
      document: '',
      phone: '',
      email: '',
      address: '',
      logo: null,
    },
    defaults: { ...DEFAULT_DEFAULTS },
    updatedAt: new Date().toISOString(),
  }
}

export class AppDatabase extends Dexie {
  products!: Table<Product, string>
  clients!: Table<Client, string>
  vehicles!: Table<Vehicle, string>
  quotes!: Table<Quote, string>
  settings!: Table<Settings, string>

  constructor() {
    super('orcamentos-db')
    this.version(1).stores({
      products: 'id, name, kind, category',
      clients: 'id, name, phone',
      vehicles: 'id, plate',
      quotes: 'id, number, status, type, createdAt',
      settings: 'id',
    })
  }
}

export const db = new AppDatabase()

export async function ensureSettings(): Promise<Settings> {
  // Na nuvem as configurações vêm do Supabase depois do login.
  if (isSupabaseConfigured) return createDefaultSettings()
  const current = await db.settings.get('app')
  if (current) return current
  const next = createDefaultSettings()
  await db.settings.put(next)
  return next
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
