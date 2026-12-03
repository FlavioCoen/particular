import type { PaymentMethod, QuoteStatus, QuoteType } from '../db/types'

export const STATUS_META: Record<
  QuoteStatus,
  { label: string; badge: string; dot: string }
> = {
  draft: {
    label: 'Rascunho',
    badge: 'bg-slate-100 text-slate-600 ring-slate-200',
    dot: 'bg-slate-400',
  },
  sent: {
    label: 'Enviado',
    badge: 'bg-brand-50 text-brand-700 ring-brand-200',
    dot: 'bg-brand-500',
  },
  approved: {
    label: 'Aprovado',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dot: 'bg-emerald-500',
  },
  rejected: {
    label: 'Recusado',
    badge: 'bg-red-50 text-red-700 ring-red-200',
    dot: 'bg-red-500',
  },
  completed: {
    label: 'Concluído',
    badge: 'bg-violet-50 text-violet-700 ring-violet-200',
    dot: 'bg-violet-500',
  },
  canceled: {
    label: 'Cancelado',
    badge: 'bg-slate-100 text-slate-400 ring-slate-200',
    dot: 'bg-slate-300',
  },
}

export const TYPE_META: Record<QuoteType, { label: string; short: string }> = {
  counter: { label: 'Venda direta', short: 'Balcão' },
  service: { label: 'Instalação / serviço', short: 'Serviço' },
}

export const PAYMENT_META: Record<PaymentMethod, { label: string }> = {
  pix: { label: 'Pix' },
  cash: { label: 'Dinheiro' },
  card: { label: 'Cartão' },
  transfer: { label: 'Transferência' },
  other: { label: 'Outro' },
}

export const QUOTE_STATUSES: QuoteStatus[] = [
  'draft',
  'sent',
  'approved',
  'rejected',
  'completed',
  'canceled',
]
