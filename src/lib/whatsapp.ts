import type { Quote, Settings } from '../db/types'
import { onlyDigits } from './format'

export function whatsappLink(phone: string, text: string): string | null {
  const digits = onlyDigits(phone)
  if (digits.length < 10) return null
  const withCountry =
    digits.length <= 11
      ? `55${digits}`
      : digits.startsWith('55')
        ? digits
        : `55${digits}`
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`
}

export function quotePdfCoverMessage(quote: Quote, settings: Settings): string {
  const company =
    settings.company.name && settings.company.name !== 'Minha Empresa'
      ? ` (${settings.company.name})`
      : ''
  const clientName = quote.client.name?.trim()
  const greeting = clientName ? `Olá, ${clientName}!` : 'Olá!'
  return `${greeting} Segue em anexo o orçamento nº ${quote.number}${company} em PDF.`
}
