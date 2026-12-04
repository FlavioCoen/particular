const currency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

export function brl(value: number): string {
  return currency.format(Number.isFinite(value) ? value : 0)
}

export function decimal(value: number, decimals = 2): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0)
}

export function percent(value: number, decimals = 1): string {
  return `${decimal(value, decimals)}%`
}

export function dateBR(iso: string | Date | null | undefined): string {
  if (!iso) return '—'
  const date = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('pt-BR')
}

export function dateTimeBR(iso: string | Date | null | undefined): string {
  if (!iso) return '—'
  const date = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export function addDays(iso: string, days: number): Date {
  const date = new Date(iso)
  date.setDate(date.getDate() + Math.max(days, 0))
  return date
}

export function validityDate(createdAt: string, validityDays: number): Date {
  return addDays(createdAt, validityDays)
}

export function isExpired(createdAt: string, validityDays: number): boolean {
  return validityDate(createdAt, validityDays).getTime() < Date.now()
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '')
}

export function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function formatPhone(value: string): string {
  const digits = onlyDigits(value)
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  }
  return value
}

export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function formatPlate(value: string): string {
  const plate = normalizePlate(value)
  if (plate.length === 7) return `${plate.slice(0, 3)}-${plate.slice(3)}`
  return plate
}

export function formatCnpjCpf(value: string): string {
  const digits = onlyDigits(value)
  if (digits.length === 14) {
    return digits.replace(
      /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
      '$1.$2.$3/$4-$5',
    )
  }
  if (digits.length === 11) {
    return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  }
  return value
}

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function safeNumber(value: string | number, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback

  const lastComma = trimmed.lastIndexOf(',')
  const lastDot = trimmed.lastIndexOf('.')
  let normalized = trimmed

  if (lastComma !== -1 && lastDot !== -1) {
    // Usa o último separador como decimal e remove o outro (milhar).
    normalized =
      lastComma > lastDot
        ? trimmed.replace(/\./g, '').replace(',', '.')
        : trimmed.replace(/,/g, '')
  } else if (lastComma !== -1) {
    normalized = trimmed.replace(',', '.')
  }

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : fallback
}
