export type ProductKind = 'unit' | 'area' | 'service'

/** Como o item é cobrado. */
export type PriceBasis = 'unit' | 'cm2' | 'hour' | 'fixed'

export type QuoteType = 'counter' | 'service'

export type QuoteStatus =
  | 'draft'
  | 'sent'
  | 'approved'
  | 'rejected'
  | 'completed'
  | 'canceled'

export type PaymentMethod = 'pix' | 'cash' | 'card' | 'transfer' | 'other'

export interface Roll {
  /** Largura do material/rolo em centímetros. */
  widthCm: number
  /** Comprimento de referência em centímetros (1 metro = 100). */
  lengthCm: number
  /** Custo do metro linear (ou custo total do rolo, em produtos antigos). */
  cost: number
  /** Perda técnica em %. */
  wastePct: number
  /** Largura da peça pronta em centímetros. */
  pieceWidthCm?: number
  /** Altura da peça pronta em centímetros. */
  pieceHeightCm?: number
  /** Preço de venda do metro linear em reais. */
  pricePerMeter?: number
}

export interface ProductOption {
  id: string
  label: string
}

/** Grupo de escolha do produto: Carro, Tecnologia, Canais, Marca... */
export interface ProductOptionGroup {
  id: string
  name: string
  options: ProductOption[]
}

export interface ProductVariant {
  id: string
  /** Grupo -> opção escolhida. */
  selections: Record<string, string>
  /** Preço absoluto na mesma base do produto (un, cm², hora ou serviço). */
  price: number
  /** Custo na mesma base; null usa o custo base do produto. */
  cost: number | null
}

/** Nó da árvore Categoria > Subcategoria > Produto (profundidade livre). */
export interface ProductCategory {
  id: string
  name: string
  parentId: string | null
}

export interface Product {
  id: string
  name: string
  kind: ProductKind
  basis: PriceBasis
  /** Caminho completo da categoria, ex.: "Amplificadores > Banda". */
  category: string
  active: boolean
  /** Custo por unidade (unit), por cm² (area) ou custo interno (service). */
  cost: number
  /** Margem desejada sobre a venda (%). */
  marginPct: number
  /** Imposto específico; null usa o padrão das configurações. */
  taxPct: number | null
  /** Preço de venda por unidade/cm² ou valor do serviço. null = calculado. */
  priceOverride: number | null
  roll: Roll | null
  /** Grupos de opções (tamanho, tecnologia, marca...). */
  optionGroups: ProductOptionGroup[]
  /** Preço fechado de cada combinação de opções. */
  variants: ProductVariant[]
  description: string
  createdAt: string
  updatedAt: string
}

export interface Client {
  id: string
  name: string
  /** Somente dígitos. */
  phone: string
  document: string
  email: string
  address: string
  createdAt: string
  updatedAt: string
}

export interface Vehicle {
  id: string
  /** Placa normalizada (sem espaços/hífen, maiúscula). */
  plate: string
  brand: string
  model: string
  year: string
  color: string
  createdAt: string
  updatedAt: string
}

export interface QuoteClient {
  name: string
  phone: string
  document: string
  email: string
  address: string
}

export interface QuoteVehicle {
  plate: string
  brand: string
  model: string
  year: string
  color: string
}

/** Opção escolhida, gravada junto do item para não mudar depois. */
export interface QuoteItemOption {
  groupId: string
  groupName: string
  optionId: string
  optionLabel: string
}

export interface QuoteItem {
  id: string
  productId: string | null
  kind: ProductKind
  basis: PriceBasis
  description: string
  /** Ex.: "Médio · Cerâmico". Vazio quando o item não tem variações. */
  variantLabel?: string
  /** Detalhe de cada grupo escolhido. */
  variant?: QuoteItemOption[]
  /** Unidades, cm² ou horas, conforme a base. */
  qty: number
  widthCm: number | null
  heightCm: number | null
  /** Preço por unidade, cm² ou hora (snapshot). */
  unitPrice: number
  /** Custo por unidade, cm² ou hora (snapshot). */
  unitCost: number
  /** Desconto absoluto na linha. */
  discount: number
  total: number
  costTotal: number
}

export interface QuotePayment {
  method: PaymentMethod
  installments: number
  /** Sinal / entrada em reais. */
  deposit: number
  /** Taxa de cartão em %, aplicada sobre o total. */
  cardFeePct: number
  /** Repassar ao cliente os juros da tabela de cartão. */
  passCardFee: boolean
}

export interface Quote {
  id: string
  /** Ex.: 2026-0001 */
  number: string
  type: QuoteType
  status: QuoteStatus
  client: QuoteClient
  clientId: string | null
  vehicle: QuoteVehicle | null
  vehicleId: string | null
  items: QuoteItem[]
  deliveryDays: number
  validityDays: number
  shipping: number
  discount: number
  notes: string
  payment: QuotePayment
  createdAt: string
  updatedAt: string
  sentAt: string | null
  approvedAt: string | null
}

export interface Company {
  name: string
  document: string
  phone: string
  email: string
  address: string
  /** Data URL da logo. */
  logo: string | null
}

export interface Defaults {
  taxPct: number
  marginPct: number
  hourlyRate: number
  shippingFee: number
  validityDays: number
  /** Taxa da administradora por parcela: índice 0 = 1x, índice 1 = 2x... */
  cardFees: number[]
  /** Árvore de categorias do catálogo. */
  categories: ProductCategory[]
}

export interface Settings {
  id: 'app'
  company: Company
  defaults: Defaults
  updatedAt: string
}
