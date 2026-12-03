import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Info,
  Plus,
  Trash2,
} from 'lucide-react'
import { newId } from '../db/db'
import { saveProduct, saveSettings } from '../data/repo'
import type {
  PriceBasis,
  Product,
  ProductCategory,
  ProductKind,
  ProductOptionGroup,
  ProductVariant,
  Settings,
} from '../db/types'
import { brl, decimal, nowIso, safeNumber } from '../lib/format'
import {
  marginFromPrice,
  productSalePrice,
  rollCostPerCm2,
  round,
} from '../lib/pricing'
import {
  productCombinations,
  variantKey,
} from '../lib/variants'
import {
  allCategoryNames,
  brandNamesForCategory,
  buildCategoryPath,
  rootCategories,
  splitCategoryPath,
} from '../lib/categories'
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  cn,
} from './ui'

interface OptionDraft {
  id: string
  label: string
}

interface GroupDraft {
  id: string
  name: string
  options: OptionDraft[]
}

interface ProductFormState {
  name: string
  category: string
  brand: string
  kind: ProductKind
  basis: PriceBasis
  active: boolean
  cost: string
  priceOverride: string
  /** Peça pronta: largura e altura em cm. */
  pieceWidthCm: string
  pieceHeightCm: string
  /** Largura do material (rolo) em cm. */
  materialWidthCm: string
  /** Custo e preço de venda do metro linear. */
  costPerMeter: string
  pricePerMeter: string
  wastePct: string
  optionGroups: GroupDraft[]
  /** Combinação (variantKey) -> preço digitado. */
  variantPrices: Record<string, string>
  /** Combinação (variantKey) -> custo digitado. */
  variantCosts: Record<string, string>
  description: string
}

function groupsFromProduct(product: Product | null): GroupDraft[] {
  return (product?.optionGroups ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    options: group.options.map((option) => ({
      id: option.id,
      label: option.label,
    })),
  }))
}

function variantMapsFromProduct(product: Product | null): {
  prices: Record<string, string>
  costs: Record<string, string>
} {
  const prices: Record<string, string> = {}
  const costs: Record<string, string> = {}
  for (const variant of product?.variants ?? []) {
    const key = variantKey(variant.selections)
    prices[key] = String(variant.price)
    if (variant.cost !== null) costs[key] = String(variant.cost)
  }
  return { prices, costs }
}

function initialState(product: Product | null): ProductFormState {
  if (!product) {
    return {
      name: '',
      category: '',
      brand: '',
      kind: 'unit',
      basis: 'unit',
      active: true,
      cost: '',
      priceOverride: '',
      pieceWidthCm: '',
      pieceHeightCm: '',
      materialWidthCm: '150',
      costPerMeter: '',
      pricePerMeter: '',
      wastePct: '10',
      optionGroups: [],
      variantPrices: {},
      variantCosts: {},
      description: '',
    }
  }
  const variantMaps = variantMapsFromProduct(product)
  const suggestedPrice =
    product.priceOverride === null ? productSalePrice(product, 0) : 0
  const parsedCategory = splitCategoryPath(product.category)
  const roll = product.roll
  const isArea = product.kind === 'area'
  const materialWidthCm = roll?.widthCm ? String(roll.widthCm) : '150'
  const costPerMeter = roll
    ? roll.lengthCm > 0
      ? String(round(roll.cost / (roll.lengthCm / 100), 2))
      : ''
    : ''
  const pricePerMeter = roll
    ? roll.pricePerMeter != null
      ? String(roll.pricePerMeter)
      : product.priceOverride != null
        ? String(round(product.priceOverride * roll.widthCm * 100, 2))
        : ''
    : ''
  return {
    name: product.name,
    category: parsedCategory.root,
    brand: parsedCategory.brand,
    kind: product.kind,
    basis: product.basis,
    active: product.active,
    cost: isArea ? '' : String(product.cost),
    priceOverride: isArea
      ? ''
      : product.priceOverride !== null
        ? String(product.priceOverride)
        : suggestedPrice > 0
          ? String(round(suggestedPrice, 2))
          : '',
    pieceWidthCm: roll?.pieceWidthCm ? String(roll.pieceWidthCm) : '',
    pieceHeightCm: roll?.pieceHeightCm ? String(roll.pieceHeightCm) : '',
    materialWidthCm,
    costPerMeter,
    pricePerMeter,
    wastePct: roll ? String(roll.wastePct) : '10',
    optionGroups: groupsFromProduct(product),
    variantPrices: variantMaps.prices,
    variantCosts: variantMaps.costs,
    description: product.description,
  }
}

const NEW_OPTION = '__new__'

const kindOptions: Array<{ value: ProductKind; label: string }> = [
  { value: 'unit', label: 'Produto' },
  { value: 'area', label: 'Por área (cm²)' },
  { value: 'service', label: 'Serviço' },
]

export function ProductForm({
  open,
  product,
  categories,
  products = [],
  settings,
  onClose,
}: {
  open: boolean
  product: Product | null
  categories: ProductCategory[]
  products?: Product[]
  settings: Settings | null
  onClose: () => void
}) {
  const [form, setForm] = useState<ProductFormState>(() => initialState(product))
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [creatingBrand, setCreatingBrand] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [showCosts, setShowCosts] = useState(false)
  const [showVariations, setShowVariations] = useState(false)
  const saveMode = useRef<'close' | 'next'>('close')

  useEffect(() => {
    if (open) {
      setForm(initialState(product))
      setCreatingCategory(false)
      setCreatingBrand(false)
      setShowCosts((product?.variants ?? []).some((item) => item.cost !== null))
      setShowVariations((product?.optionGroups ?? []).length > 0)
      setError('')
      setNotice('')
      saveMode.current = 'close'
    }
  }, [open, product])

  function patch(values: Partial<ProductFormState>) {
    setForm((current) => ({ ...current, ...values }))
  }

  function addGroup() {
    patch({
      optionGroups: [
        ...form.optionGroups,
        {
          id: newId(),
          name: '',
          options: [
            { id: newId(), label: '' },
            { id: newId(), label: '' },
          ],
        },
      ],
    })
  }

  function updateGroup(groupId: string, values: Partial<GroupDraft>) {
    patch({
      optionGroups: form.optionGroups.map((group) =>
        group.id === groupId ? { ...group, ...values } : group,
      ),
    })
  }

  function removeGroup(groupId: string) {
    patch({
      optionGroups: form.optionGroups.filter((group) => group.id !== groupId),
    })
  }

  function addOption(groupId: string) {
    patch({
      optionGroups: form.optionGroups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: [...group.options, { id: newId(), label: '' }],
            }
          : group,
      ),
    })
  }

  function updateOption(groupId: string, optionId: string, label: string) {
    patch({
      optionGroups: form.optionGroups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: group.options.map((option) =>
                option.id === optionId ? { ...option, label } : option,
              ),
            }
          : group,
      ),
    })
  }

  function removeOption(groupId: string, optionId: string) {
    patch({
      optionGroups: form.optionGroups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: group.options.filter((option) => option.id !== optionId),
            }
          : group,
      ),
    })
  }

  function changeKind(kind: ProductKind) {
    patch({
      kind,
      basis: kind === 'area' ? 'cm2' : kind === 'service' ? 'hour' : 'unit',
    })
  }

  const areaMeterArea = useMemo(() => {
    const materialWidth = safeNumber(form.materialWidthCm)
    return materialWidth > 0 ? materialWidth * 100 : 0
  }, [form.materialWidthCm])

  const areaCostPerCm2 = useMemo(() => {
    const usable = areaMeterArea * (1 - safeNumber(form.wastePct) / 100)
    const costPerMeter = safeNumber(form.costPerMeter)
    if (usable <= 0 || costPerMeter <= 0) return 0
    return costPerMeter / usable
  }, [areaMeterArea, form.wastePct, form.costPerMeter])

  const areaPricePerCm2 = useMemo(() => {
    const pricePerMeter = safeNumber(form.pricePerMeter)
    if (areaMeterArea <= 0 || pricePerMeter <= 0) return 0
    return pricePerMeter / areaMeterArea
  }, [areaMeterArea, form.pricePerMeter])

  const areaPieceArea = useMemo(() => {
    const width = safeNumber(form.pieceWidthCm)
    const height = safeNumber(form.pieceHeightCm)
    return width > 0 && height > 0 ? width * height : 0
  }, [form.pieceWidthCm, form.pieceHeightCm])

  const areaPiecePrice = areaPieceArea * areaPricePerCm2
  const areaPieceCost = areaPieceArea * areaCostPerCm2

  const baseCost =
    form.kind === 'area' ? areaCostPerCm2 : safeNumber(form.cost)
  const salePrice =
    form.kind === 'area' ? areaPricePerCm2 : safeNumber(form.priceOverride)
  const profitValue = salePrice - baseCost
  const profitPct = salePrice > 0 ? (profitValue / salePrice) * 100 : 0

  const priceDecimals = form.kind === 'area' ? 6 : 2
  const basePriceText =
    salePrice > 0 ? String(round(salePrice, priceDecimals)) : ''
  const variantPriceLabel =
    form.kind === 'area'
      ? 'Preço por cm² (R$)'
      : form.kind === 'service'
        ? form.basis === 'hour'
          ? 'Valor da hora (R$)'
          : 'Valor do serviço (R$)'
        : 'Preço (R$)'
  const variantPriceStep = form.kind === 'area' ? '0.000001' : '0.01'
  const variantCostPlaceholder =
    baseCost > 0 ? decimal(baseCost, priceDecimals) : '0,00'
  const comboGroups: ProductOptionGroup[] = form.optionGroups.map((group) => ({
    id: group.id,
    name: group.name,
    options: group.options,
  }))
  const combinations = productCombinations(comboGroups)

  const categoryChoices = useMemo(() => {
    const list = allCategoryNames(categories, products)
    const current = form.category.trim()
    if (
      !creatingCategory &&
      current &&
      !list.some((item) => item.toLowerCase() === current.toLowerCase())
    ) {
      return [...list, current].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    }
    return list
  }, [categories, products, creatingCategory, form.category])

  const brandChoices = useMemo(() => {
    if (!form.category.trim()) return []
    const list = brandNamesForCategory(categories, form.category, products)
    const current = form.brand.trim()
    if (
      !creatingBrand &&
      current &&
      !list.some((item) => item.toLowerCase() === current.toLowerCase())
    ) {
      return [...list, current].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    }
    return list
  }, [categories, form.category, products, creatingBrand, form.brand])

  function priceFor(key: string): string {
    return Object.prototype.hasOwnProperty.call(form.variantPrices, key)
      ? form.variantPrices[key]
      : basePriceText
  }

  function setVariantPrice(key: string, value: string) {
    patch({
      variantPrices: { ...form.variantPrices, [key]: value },
    })
  }

  function setVariantCost(key: string, value: string) {
    patch({
      variantCosts: { ...form.variantCosts, [key]: value },
    })
  }

  function fillVariantPrices() {
    if (!basePriceText) return
    const prices = { ...form.variantPrices }
    for (const combination of combinations) {
      if (!prices[combination.key]) prices[combination.key] = basePriceText
    }
    patch({ variantPrices: prices })
  }

  async function ensureCategoryAndBrand(rootName: string, brandName: string) {
    if (!settings || !rootName) return
    const currentCategories = [...(settings.defaults.categories ?? [])]
    let changed = false

    let root = rootCategories(currentCategories).find(
      (node) => node.name.toLowerCase() === rootName.toLowerCase(),
    )
    if (!root) {
      const createdRoot: ProductCategory = {
        id: newId(),
        name: rootName,
        parentId: null,
      }
      currentCategories.push(createdRoot)
      root = { ...createdRoot, path: rootName, depth: 0 }
      changed = true
    }

    if (brandName) {
      const brandExists = currentCategories.some(
        (category) =>
          category.parentId === root.id &&
          category.name.toLowerCase() === brandName.toLowerCase(),
      )
      if (!brandExists) {
        currentCategories.push({
          id: newId(),
          name: brandName,
          parentId: root.id,
        })
        changed = true
      }
    }

    if (!changed) return
    await saveSettings({
      ...settings,
      defaults: {
        ...settings.defaults,
        categories: currentCategories,
      },
      updatedAt: nowIso(),
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (form.category.trim().includes('>')) {
      setError('Não use ">" no nome da categoria.')
      return
    }
    if (form.brand.trim().includes('>')) {
      setError('Não use ">" no nome da marca.')
      return
    }
    if (!form.name.trim()) {
      setError('Informe o modelo ou nome do produto.')
      return
    }

    let normalizedGroups: ProductOptionGroup[] = []
    let variants: ProductVariant[] = []

    if (form.optionGroups.length > 0) {
      for (const group of form.optionGroups) {
        const name = group.name.trim()
        const options = group.options
          .map((option) => ({ id: option.id, label: option.label.trim() }))
          .filter((option) => option.label.length > 0)

        if (!name) {
          setError('Dê um nome para cada grupo de opções.')
          return
        }
        if (options.length < 2) {
          setError(`O grupo "${name}" precisa de pelo menos 2 opções.`)
          return
        }
        const unique = new Set(options.map((option) => option.label.toLowerCase()))
        if (unique.size !== options.length) {
          setError(`Há opções repetidas no grupo "${name}".`)
          return
        }
        normalizedGroups.push({ id: group.id, name, options })
      }

      const combinationsToSave = productCombinations(normalizedGroups)
      if (combinationsToSave.length === 0) {
        setError('Não foi possível gerar as combinações de preço.')
        return
      }
      if (combinationsToSave.length > 120) {
        setError(
          'Muitas combinações (máximo 120). Reduza a quantidade de opções.',
        )
        return
      }

      const existingByKey = new Map(
        (product?.variants ?? []).map((variant) => [
          variantKey(variant.selections),
          variant,
        ]),
      )

      for (const combination of combinationsToSave) {
        const price = safeNumber(priceFor(combination.key))
        if (price <= 0) {
          setError(
            `Defina o preço de "${combination.labels.join(' · ')}".`,
          )
          return
        }
        const costValue = form.variantCosts[combination.key]?.trim() ?? ''
        if (costValue && safeNumber(costValue) < 0) {
          setError('O custo não pode ser negativo.')
          return
        }
        variants.push({
          id: existingByKey.get(combination.key)?.id ?? newId(),
          selections: combination.selections,
          price: round(price, form.kind === 'area' ? 6 : 2),
          cost: costValue ? safeNumber(costValue) : null,
        })
      }
    }

    if (form.kind === 'area') {
      if (
        safeNumber(form.pieceWidthCm) <= 0 ||
        safeNumber(form.pieceHeightCm) <= 0
      ) {
        setError('Informe a largura e a altura da peça.')
        return
      }
      if (safeNumber(form.materialWidthCm) <= 0) {
        setError('Informe a largura do material (cm).')
        return
      }
      if (safeNumber(form.pricePerMeter) <= 0) {
        setError('Informe o valor cobrado por metro.')
        return
      }
      if (safeNumber(form.costPerMeter) < 0) {
        setError('O custo do metro não pode ser negativo.')
        return
      }
      if (safeNumber(form.wastePct) < 0 || safeNumber(form.wastePct) >= 100) {
        setError('A perda deve ficar entre 0% e 99%.')
        return
      }
    }

    if (form.optionGroups.length === 0 && salePrice <= 0) {
      setError(
        form.kind === 'service'
          ? 'Informe o preço de venda do serviço.'
          : 'Informe o preço de venda.',
      )
      return
    }

    setSaving(true)
    try {
      const now = nowIso()
      const kind = form.kind
      const basis: PriceBasis =
        kind === 'area' ? 'cm2' : kind === 'service' ? form.basis : 'unit'
      const materialWidthCm = safeNumber(form.materialWidthCm)
      const roll =
        kind === 'area'
          ? {
              widthCm: materialWidthCm,
              lengthCm: 100,
              cost: safeNumber(form.costPerMeter),
              wastePct: safeNumber(form.wastePct),
              pieceWidthCm: safeNumber(form.pieceWidthCm),
              pieceHeightCm: safeNumber(form.pieceHeightCm),
              pricePerMeter: safeNumber(form.pricePerMeter),
            }
          : null
      const finalCost = roll ? rollCostPerCm2(roll) : baseCost
      const finalPrice = roll
        ? safeNumber(form.pricePerMeter) / (materialWidthCm * 100)
        : salePrice
      const taxForMargin =
        product?.taxPct ?? settings?.defaults.taxPct ?? 0

      const rootName = form.category.trim()
      const brandName = form.brand.trim()
      const finalCategory = buildCategoryPath(rootName, brandName)

      await ensureCategoryAndBrand(rootName, brandName)

      const saved: Product = {
        id: product?.id ?? newId(),
        name: form.name.trim(),
        kind,
        basis,
        category: finalCategory,
        active: form.active,
        cost: finalCost,
        marginPct:
          Math.round(marginFromPrice(finalPrice, finalCost, taxForMargin) * 10) /
          10,
        taxPct: null,
        priceOverride: finalPrice > 0 ? finalPrice : null,
        roll,
        optionGroups: normalizedGroups,
        variants,
        description: form.description.trim(),
        createdAt: product?.createdAt ?? now,
        updatedAt: now,
      }

      await saveProduct(saved)

      if (saveMode.current === 'next' && !product) {
        saveMode.current = 'close'
        setForm((current) => ({
          ...initialState(null),
          category: current.category.trim(),
          brand: current.brand.trim(),
          kind: current.kind,
          basis: current.basis,
          active: current.active,
        }))
        setCreatingCategory(false)
        setCreatingBrand(false)
        setShowVariations(false)
        setShowCosts(false)
        setNotice(
          `Salvo! Pode digitar o próximo modelo${
            brandName ? ` de ${brandName}` : ''
          }.`,
        )
        return
      }

      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível salvar.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product ? 'Editar produto' : 'Novo produto'}
      description="Selecione a categoria, a marca e informe o modelo e o preço."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          {!product ? (
            <Button
              variant="secondary"
              type="submit"
              form="product-form"
              disabled={saving}
              onClick={() => {
                saveMode.current = 'next'
              }}
            >
              Salvar e cadastrar outro
            </Button>
          ) : null}
          <Button
            type="submit"
            form="product-form"
            disabled={saving}
            onClick={() => {
              saveMode.current = 'close'
            }}
          >
            {saving ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Tipo</p>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
            {kindOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => changeKind(option.value)}
                className={cn(
                  'rounded-md px-2 py-2 text-xs font-semibold transition',
                  form.kind === option.value
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bloco Categoria -> Marca -> Modelo em listas suspensas */}
        <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="1. Categoria" htmlFor="product-category-select">
              <Select
                id="product-category-select"
                value={
                  creatingCategory
                    ? NEW_OPTION
                    : categoryChoices.find(
                          (cat) =>
                            cat.toLowerCase() ===
                            form.category.trim().toLowerCase(),
                        ) ?? (form.category.trim() ? NEW_OPTION : '')
                }
                onChange={(event) => {
                  const value = event.target.value
                  if (value === NEW_OPTION) {
                    setCreatingCategory(true)
                    setCreatingBrand(false)
                    patch({ category: '', brand: '' })
                  } else {
                    setCreatingCategory(false)
                    setCreatingBrand(false)
                    patch({ category: value, brand: '' })
                  }
                }}
              >
                <option value="">Sem categoria</option>
                {categoryChoices.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value={NEW_OPTION}>+ Nova categoria…</option>
              </Select>
              {creatingCategory ? (
                <Input
                  id="product-category-new"
                  value={form.category}
                  onChange={(event) => patch({ category: event.target.value })}
                  placeholder="Digite o nome da nova categoria"
                  className="mt-2"
                  autoFocus
                />
              ) : null}
            </Field>

            <Field
              label="2. Marca (opcional)"
              htmlFor="product-brand-select"
            >
              <Select
                id="product-brand-select"
                value={
                  creatingBrand
                    ? NEW_OPTION
                    : brandChoices.find(
                          (brand) =>
                            brand.toLowerCase() ===
                            form.brand.trim().toLowerCase(),
                        ) ?? (form.brand.trim() ? NEW_OPTION : '')
                }
                disabled={!form.category.trim()}
                onChange={(event) => {
                  const value = event.target.value
                  if (value === NEW_OPTION) {
                    setCreatingBrand(true)
                    patch({ brand: '' })
                  } else {
                    setCreatingBrand(false)
                    patch({ brand: value })
                  }
                }}
              >
                <option value="">
                  {form.category.trim()
                    ? 'Sem marca'
                    : 'Escolha a categoria primeiro'}
                </option>
                {brandChoices.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
                {form.category.trim() ? (
                  <option value={NEW_OPTION}>+ Nova marca…</option>
                ) : null}
              </Select>
              {creatingBrand && form.category.trim() ? (
                <Input
                  id="product-brand-new"
                  value={form.brand}
                  onChange={(event) => patch({ brand: event.target.value })}
                  placeholder="Digite o nome da nova marca"
                  className="mt-2"
                  autoFocus
                />
              ) : null}
            </Field>
          </div>

          <Field
            label="3. Modelo / nome do produto"
            htmlFor="product-name"
            required
          >
            <Input
              id="product-name"
              value={form.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Ex.: 5010, Cyber EX360, 400x4"
            />
          </Field>
        </div>

        {form.kind === 'area' ? (
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Cobrança por metro e peça
              </p>
              <p className="text-[11px] text-slate-500">
                Informe as medidas da peça e os valores do metro. No orçamento
                aparece apenas o nome do serviço.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Largura da peça (cm)" required>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.pieceWidthCm}
                  onChange={(event) =>
                    patch({ pieceWidthCm: event.target.value })
                  }
                  placeholder="40"
                />
              </Field>
              <Field label="Altura da peça (cm)" required>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.pieceHeightCm}
                  onChange={(event) =>
                    patch({ pieceHeightCm: event.target.value })
                  }
                  placeholder="30"
                />
              </Field>
              <Field label="Largura do material (cm)" hint="Largura do rolo.">
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.materialWidthCm}
                  onChange={(event) =>
                    patch({ materialWidthCm: event.target.value })
                  }
                  placeholder="150"
                />
              </Field>
              <Field label="Perda (%)" hint="Margem de segurança do custo.">
                <Input
                  type="number"
                  step="0.5"
                  min="0"
                  max="99"
                  value={form.wastePct}
                  onChange={(event) =>
                    patch({ wastePct: event.target.value })
                  }
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Custo do metro (R$)"
                hint="Quanto você paga por 1 metro do material."
              >
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.costPerMeter}
                  onChange={(event) =>
                    patch({ costPerMeter: event.target.value })
                  }
                  placeholder="0,00"
                />
              </Field>
              <Field
                label="Valor cobrado por metro (R$)"
                required
                hint="Quanto você cobra por 1 metro."
              >
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.pricePerMeter}
                  onChange={(event) =>
                    patch({ pricePerMeter: event.target.value })
                  }
                  placeholder="0,00"
                />
              </Field>
            </div>

            <div className="grid gap-2 rounded-md border border-brand-100 bg-white p-3 text-xs text-slate-600 sm:grid-cols-3">
              <p>
                1 metro ={' '}
                <strong className="text-slate-800">
                  {areaMeterArea > 0
                    ? `${areaMeterArea.toLocaleString('pt-BR')} cm²`
                    : '—'}
                </strong>
              </p>
              <p>
                Peça ={' '}
                <strong className="text-slate-800">
                  {areaPieceArea > 0
                    ? `${areaPieceArea.toLocaleString('pt-BR')} cm²`
                    : '—'}
                </strong>
              </p>
              <p>
                Preço da peça ={' '}
                <strong className="text-brand-800">
                  {areaPiecePrice > 0 ? brl(areaPiecePrice) : '—'}
                </strong>
              </p>
            </div>
          </div>
        ) : null}

        {form.kind === 'area' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700">
                Preço calculado por cm²
              </p>
              <div className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                {areaPricePerCm2 > 0
                  ? `R$ ${decimal(areaPricePerCm2, 6)}`
                  : '—'}
              </div>
              <p className="text-[11px] text-slate-500">
                Calculado a partir do valor cobrado por metro.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700">
                Custo calculado por cm²
              </p>
              <div className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                {areaCostPerCm2 > 0
                  ? `R$ ${decimal(areaCostPerCm2, 6)}`
                  : '—'}
              </div>
              <p className="text-[11px] text-slate-500">
                Calculado a partir do custo do metro e da perda.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={
                form.kind === 'service'
                  ? form.basis === 'hour'
                    ? 'Valor da hora (R$)'
                    : 'Valor do serviço (R$)'
                  : 'Preço de venda (R$)'
              }
              required={form.optionGroups.length === 0}
              hint="Valor cobrado no orçamento."
            >
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.priceOverride}
                onChange={(event) =>
                  patch({ priceOverride: event.target.value })
                }
                placeholder="0,00"
              />
            </Field>

            <Field
              label={
                form.kind === 'unit'
                  ? 'Custo unitário (R$)'
                  : form.basis === 'hour'
                    ? 'Custo por hora (R$)'
                    : 'Custo do serviço (R$)'
              }
              hint="Opcional — só para calcular lucro interno."
            >
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.cost}
                onChange={(event) => patch({ cost: event.target.value })}
                placeholder="0,00"
              />
            </Field>

            {form.kind === 'service' ? (
              <Field label="Cobrança">
                <Select
                  value={form.basis}
                  onChange={(event) =>
                    patch({ basis: event.target.value as PriceBasis })
                  }
                >
                  <option value="hour">Por hora</option>
                  <option value="fixed">Valor fixo</option>
                </Select>
              </Field>
            ) : null}
          </div>
        )}

        {baseCost > 0 && salePrice > 0 ? (
          <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-brand-700">
              <Calculator className="h-3.5 w-3.5" />
              Margem estimada
            </div>
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs text-brand-900 sm:grid-cols-3">
              <div className="flex justify-between gap-2">
                <dt>Custo:</dt>
                <dd className="font-semibold">
                  {form.kind === 'area' ? brl(areaPieceCost) : brl(baseCost)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Lucro:</dt>
                <dd className="font-semibold">
                  {form.kind === 'area'
                    ? brl(areaPiecePrice - areaPieceCost)
                    : brl(profitValue)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Margem:</dt>
                <dd className="font-semibold">{decimal(profitPct, 1)}%</dd>
              </div>
            </dl>
            {form.kind === 'area' && areaPieceArea > 0 ? (
              <p className="mt-2 border-t border-brand-100 pt-2 text-[11px] text-brand-800">
                Peça de {areaPieceArea.toLocaleString('pt-BR')} cm² · preço{' '}
                {brl(areaPiecePrice)} · custo {brl(areaPieceCost)}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="rounded-lg border border-slate-200 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setShowVariations((current) => !current)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <span>
              <span className="block text-xs font-semibold text-slate-800">
                Variações de preço deste modelo (opcional)
              </span>
              <span className="block text-[11px] text-slate-500">
                {form.optionGroups.length > 0
                  ? `${form.optionGroups.length} grupo(s) configurado(s)`
                  : 'Só abra se o mesmo modelo mudar de preço por tamanho, cor ou voltagem.'}
              </span>
            </span>
            {showVariations ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            )}
          </button>

          {showVariations ? (
            <div className="border-t border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Grupos de opções
                  </p>
                  <p className="mt-0.5 max-w-lg text-[11px] text-slate-500">
                    Ex.: grupo <strong>Carro</strong> (Pequeno, Médio, Grande) ou{' '}
                    <strong>Tamanho</strong> (32", 43", 55").
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={addGroup}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar grupo
                </Button>
              </div>

              {form.optionGroups.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white/60 px-3 py-2 text-[11px] text-slate-500">
                  Sem variações: o item usa o preço de venda informado acima.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {form.optionGroups.map((group, groupIndex) => (
                    <div
                      key={group.id}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex items-end gap-2">
                        <Field
                          label={`Grupo ${groupIndex + 1}`}
                          className="flex-1"
                        >
                          <Input
                            value={group.name}
                            onChange={(event) =>
                              updateGroup(group.id, { name: event.target.value })
                            }
                            placeholder="Ex.: Tamanho, Tecnologia, Voltagem"
                          />
                        </Field>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeGroup(group.id)}
                          className="mb-0.5 shrink-0 text-red-500 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remover grupo"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="mt-3 space-y-2">
                        {group.options.map((option, optionIndex) => (
                          <div
                            key={option.id}
                            className="flex items-center gap-2"
                          >
                            <Input
                              value={option.label}
                              onChange={(event) =>
                                updateOption(
                                  group.id,
                                  option.id,
                                  event.target.value,
                                )
                              }
                              placeholder={`Opção ${optionIndex + 1}`}
                              aria-label={`Opção ${optionIndex + 1} do grupo ${group.name || groupIndex + 1}`}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => removeOption(group.id, option.id)}
                              className="shrink-0 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label="Remover opção"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => addOption(group.id)}
                        className="mt-2"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar opção
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {form.optionGroups.length > 0 ? (
                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800">
                      Preço de cada combinação
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                          checked={showCosts}
                          onChange={(event) => setShowCosts(event.target.checked)}
                        />
                        Custo por combinação
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={fillVariantPrices}
                        disabled={!basePriceText || combinations.length === 0}
                      >
                        Preencher vazios com o preço base
                      </Button>
                    </div>
                  </div>

                  {combinations.length === 0 ? (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                      Preencha o nome e as opções de todos os grupos para gerar
                      a tabela de preços.
                    </p>
                  ) : (
                    <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                      <div
                        className={cn(
                          'hidden gap-3 px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-slate-500 sm:grid',
                          showCosts
                            ? 'sm:grid-cols-[minmax(0,1fr)_120px_120px]'
                            : 'sm:grid-cols-[minmax(0,1fr)_140px]',
                        )}
                      >
                        <span>Combinação</span>
                        <span>{variantPriceLabel}</span>
                        {showCosts ? <span>Custo (opcional)</span> : null}
                      </div>
                      {combinations.map((combination) => (
                        <div
                          key={combination.key}
                          className={cn(
                            'grid gap-2 px-3 py-2.5 sm:items-end sm:gap-3',
                            showCosts
                              ? 'sm:grid-cols-[minmax(0,1fr)_120px_120px]'
                              : 'sm:grid-cols-[minmax(0,1fr)_140px]',
                          )}
                        >
                          <p className="text-xs font-medium text-slate-700">
                            {combination.labels.join(' · ')}
                          </p>
                          <Field label={variantPriceLabel}>
                            <Input
                              type="number"
                              min="0"
                              step={variantPriceStep}
                              value={priceFor(combination.key)}
                              onChange={(event) =>
                                setVariantPrice(
                                  combination.key,
                                  event.target.value,
                                )
                              }
                              placeholder="0,00"
                            />
                          </Field>
                          {showCosts ? (
                            <Field label="Custo (opcional)">
                              <Input
                                type="number"
                                min="0"
                                step={variantPriceStep}
                                value={form.variantCosts[combination.key] ?? ''}
                                onChange={(event) =>
                                  setVariantCost(
                                    combination.key,
                                    event.target.value,
                                  )
                                }
                                placeholder={variantCostPlaceholder}
                              />
                            </Field>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <Field label="Observações" htmlFor="product-description">
          <Textarea
            id="product-description"
            value={form.description}
            onChange={(event) => patch({ description: event.target.value })}
            placeholder="Detalhes que aparecem no orçamento (opcional)."
          />
        </Field>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            checked={form.active}
            onChange={(event) => patch({ active: event.target.checked })}
          />
          Item ativo no catálogo
        </label>

        {notice ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {notice}
          </p>
        ) : null}

        {error ? (
          <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  )
}
