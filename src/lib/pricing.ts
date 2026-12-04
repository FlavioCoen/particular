import type { Product, Quote, QuoteItem } from '../db/types'

export function round(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Preço de venda a partir do custo, garantindo a margem sobre a venda:
 * preço = custo / (1 - margem% - imposto%)
 */
export function priceFromCost(cost: number, marginPct: number, taxPct: number): number {
  const denominator = 1 - (marginPct + taxPct) / 100
  if (denominator <= 0.01 || cost <= 0) return 0
  return cost / denominator
}

/** Margem real (%) embutida em um preço de venda. */
export function marginFromPrice(price: number, cost: number, taxPct: number): number {
  if (price <= 0) return 0
  return ((price * (1 - taxPct / 100) - cost) / price) * 100
}

/** Taxa da tabela para a quantidade de parcelas (1x = índice 0). */
export function cardFeePctFor(
  fees: number[] | undefined,
  installments: number,
): number {
  const index = Math.max(1, Math.round(installments)) - 1
  const value = fees?.[index]
  return Number.isFinite(value) ? Math.max(0, value as number) : 0
}

export function rollCostPerCm2(roll: {
  widthCm: number
  lengthCm: number
  cost: number
  wastePct: number
}): number {
  const area = roll.widthCm * roll.lengthCm
  const usable = area * (1 - roll.wastePct / 100)
  if (usable <= 0) return 0
  return roll.cost / usable
}

export function productCostPerBasis(product: Product): number {
  if (product.kind === 'area' && product.roll) return rollCostPerCm2(product.roll)
  return product.cost
}

/** Preço de venda por unidade, cm², hora ou serviço fixo. */
export function productSalePrice(product: Product, defaultTaxPct: number): number {
  if (product.priceOverride !== null && product.priceOverride >= 0) {
    return product.priceOverride
  }
  if (product.kind === 'service') return 0
  return priceFromCost(
    productCostPerBasis(product),
    product.marginPct,
    product.taxPct ?? defaultTaxPct,
  )
}

export function unitLabel(basis: Product['basis'] | QuoteItem['basis']): string {
  switch (basis) {
    case 'cm2':
      return 'cm²'
    case 'hour':
      return 'h'
    case 'fixed':
      return 'serviço'
    default:
      return 'un'
  }
}

export function kindLabel(kind: Product['kind']): string {
  switch (kind) {
    case 'area':
      return 'Por área'
    case 'service':
      return 'Serviço'
    default:
      return 'Unitário'
  }
}

export function itemTotal(item: QuoteItem): number {
  const gross = item.qty * item.unitPrice - item.discount
  return round(Math.max(gross, 0))
}

export function itemCostTotal(item: QuoteItem): number {
  return round(item.qty * item.unitCost)
}

export interface QuoteTotalsInput {
  items: QuoteItem[]
  discount: number
  shipping: number
  payment: Quote['payment']
}

export interface QuoteTotals {
  itemsSubtotal: number
  discount: number
  shipping: number
  /** Valor à vista desejado (subtotal - desconto + deslocamento). */
  base: number
  cardFee: number
  /** Taxa estimada que a operadora desconta sobre o valor passado no cartão. */
  machineFee: number
  /** Valor líquido estimado que cai na conta após a taxa da maquininha. */
  netReceived: number
  total: number
  deposit: number
  balance: number
  /** Valor de cada parcela, já descontado o sinal. */
  installmentAmount: number
  cost: number
  tax: number
  profit: number
  marginPct: number
}

export function quoteTotals(quote: QuoteTotalsInput, taxPct: number): QuoteTotals {
  const itemsSubtotal = round(quote.items.reduce((sum, item) => sum + item.total, 0))
  const cost = round(quote.items.reduce((sum, item) => sum + item.costTotal, 0))
  const discount = round(clamp(quote.discount, 0, itemsSubtotal))
  const shipping = round(Math.max(quote.shipping, 0))
  const base = round(Math.max(itemsSubtotal - discount + shipping, 0))

  const feePct =
    quote.payment.method === 'card'
      ? clamp(quote.payment.cardFeePct, 0, 99.9)
      : 0
  const rate = feePct / 100
  const initialDeposit = round(clamp(quote.payment.deposit, 0, base))
  const cardBase = round(Math.max(base - initialDeposit, 0))

  let cardFee = 0
  if (
    quote.payment.method === 'card' &&
    quote.payment.passCardFee !== false &&
    rate > 0 &&
    cardBase > 0
  ) {
    // Cálculo "por dentro" (gross-up): garante que após o desconto da operadora
    // caia na conta exatamente o valor à vista desejado.
    const chargedOnCard = round(cardBase / (1 - rate))
    cardFee = round(Math.max(chargedOnCard - cardBase, 0))
  }

  const total = round(base + cardFee)
  const deposit = round(clamp(quote.payment.deposit, 0, total))
  const balance = round(total - deposit)
  const machineFee =
    quote.payment.method === 'card' && rate > 0 ? round(balance * rate) : 0
  const netReceived = round(total - machineFee)
  const tax = round((total * taxPct) / 100)
  const profit = round(netReceived - tax - cost)
  const installments = Math.max(1, Math.round(quote.payment.installments))
  return {
    itemsSubtotal,
    discount,
    shipping,
    base,
    cardFee,
    machineFee,
    netReceived,
    total,
    deposit,
    balance,
    installmentAmount: round(balance / installments),
    cost,
    tax,
    profit,
    marginPct: total > 0 ? round((profit / total) * 100, 1) : 0,
  }
}

/**
 * Distribui o acréscimo do cartão proporcionalmente entre os itens.
 * O PDF mostra apenas os itens com os valores já acrescidos, sem linha de juros.
 */
export function distributeCardFee(
  items: QuoteItem[],
  cardFee: number,
): QuoteItem[] {
  const subtotal = round(items.reduce((sum, item) => sum + item.total, 0))
  if (cardFee <= 0 || subtotal <= 0 || items.length === 0) return items

  const factor = (subtotal + cardFee) / subtotal
  const adjust = (item: QuoteItem, total: number): QuoteItem => {
    const unitPrice =
      item.qty > 0
        ? round(
            (total + item.discount) / item.qty,
            item.kind === 'area' ? 6 : 2,
          )
        : item.unitPrice
    return { ...item, unitPrice, total }
  }

  const adjusted = items.map((item) =>
    adjust(item, round(item.total * factor)),
  )

  const adjustedSubtotal = round(
    adjusted.reduce((sum, item) => sum + item.total, 0),
  )
  const diff = round(subtotal + cardFee - adjustedSubtotal)
  if (diff !== 0) {
    let target = 0
    for (let index = 1; index < adjusted.length; index += 1) {
      if (adjusted[index].total > adjusted[target].total) target = index
    }
    adjusted[target] = adjust(
      adjusted[target],
      round(adjusted[target].total + diff),
    )
  }

  return adjusted
}

/** Item de área com peça cadastrada: mostra só o nome, sem medidas no PDF. */
export function quoteItemIsPiece(item: QuoteItem): boolean {
  return item.kind === 'area' && Boolean(item.widthCm && item.heightCm)
}

export function quoteItemDetails(item: QuoteItem): string {
  if (item.kind === 'area') {
    if (quoteItemIsPiece(item)) return '1 peça'
    return `${round(item.qty).toLocaleString('pt-BR')} cm²`
  }
  if (item.basis === 'hour') return `${item.qty} h`
  if (item.basis === 'fixed') return 'valor fixo'
  return `${item.qty} ${unitLabel(item.basis)}`
}
