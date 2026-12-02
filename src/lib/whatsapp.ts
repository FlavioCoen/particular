import type { Quote, Settings } from '../db/types'
import { brl, dateBR, formatPlate, onlyDigits, validityDate } from './format'
import { PAYMENT_META } from './labels'
import { quoteItemDetails, quoteTotals } from './pricing'

export function whatsappLink(phone: string, text: string): string | null {
  const digits = onlyDigits(phone)
  if (digits.length < 10) return null
  const withCountry =
    digits.length <= 11 ? `55${digits}` : digits.startsWith('55') ? digits : `55${digits}`
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`
}

export function quoteMessage(quote: Quote, settings: Settings): string {
  const totals = quoteTotals(quote, settings.defaults.taxPct)
  const lines: string[] = []

  lines.push(`*Orçamento ${quote.number}*`)
  if (settings.company.name && settings.company.name !== 'Minha Empresa') {
    lines.push(settings.company.name)
  }
  lines.push('')
  lines.push(`*Cliente:* ${quote.client.name}`)
  if (quote.vehicle) {
    const vehicle = [
      [quote.vehicle.brand, quote.vehicle.model].filter(Boolean).join(' '),
      formatPlate(quote.vehicle.plate),
    ]
      .filter(Boolean)
      .join(' · ')
    if (vehicle) lines.push(`*Veículo:* ${vehicle}`)
  }
  lines.push('')
  lines.push('*Itens:*')
  for (const item of quote.items) {
    const details = quoteItemDetails(item)
    const variant = item.variantLabel?.trim()
    lines.push(
      `• ${item.description}${variant ? ` — ${variant}` : ''}${
        details ? ` — ${details}` : ''
      } — ${brl(item.total)}`,
    )
  }
  lines.push('')
  lines.push(`Subtotal: ${brl(totals.itemsSubtotal)}`)
  if (totals.discount > 0) lines.push(`Desconto: -${brl(totals.discount)}`)
  if (totals.shipping > 0) lines.push(`Deslocamento: ${brl(totals.shipping)}`)
  if (totals.cardFee > 0) lines.push(`Acréscimo cartão: ${brl(totals.cardFee)}`)
  lines.push(`*Total: ${brl(totals.total)}*`)
  if (totals.deposit > 0) {
    lines.push(`Sinal: ${brl(totals.deposit)} · Saldo: ${brl(totals.balance)}`)
  }
  const payment = PAYMENT_META[quote.payment.method].label
  const installments =
    quote.payment.method === 'card' && quote.payment.installments > 1
      ? ` em ${quote.payment.installments}x de ${brl(totals.total / quote.payment.installments)}`
      : ''
  lines.push(`Pagamento: ${payment}${installments}`)
  lines.push('')
  if (quote.deliveryDays > 0) lines.push(`Prazo de entrega: ${quote.deliveryDays} dia(s)`)
  lines.push(
    `Validade do orçamento: ${dateBR(validityDate(quote.createdAt, quote.validityDays))}`,
  )
  if (quote.notes.trim()) {
    lines.push('')
    lines.push(quote.notes.trim())
  }
  if (settings.company.phone) {
    lines.push('')
    lines.push(`Dúvidas: ${settings.company.phone}`)
  }
  return lines.join('\n')
}
