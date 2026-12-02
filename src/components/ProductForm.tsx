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
  productSalePrice,
  rollCostPerCm2,
  round,
} from '../lib/pricing'
import {
  productCombinations,
  variantKey,
} from '../lib/variants'
import {
  brandNamesForCategory,
  CATEGORY_SEPARATOR,
  flattenCategories,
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
  useRoll: boolean
  rollWidthM: string
  rollLengthM: string
  rollCost: string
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

function initialState(
  product: Product | null,
  categories: ProductCategory[],
): ProductFormState {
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
      useRoll: false,
      rollWidthM: '',
      rollLengthM: '',
      rollCost: '',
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
  const rootPaths = new Set(rootCategories(categories).map((node) => node.path))
  const knownRoot = rootPaths.has(parsedCategory.root)
  return {
    name: product.name,
    category: knownRoot ? parsedCategory.root : product.category,
    brand: knownRoot ? parsedCategory.brand : '',
    kind: product.kind,
    basis: product.basis,
    active: product.active,
    cost: product.kind === 'area' && product.roll ? '' : String(product.cost),
    priceOverride:
      product.priceOverride !== null
        ? String(product.priceOverride)
        : suggestedPrice > 0
          ? String(round(suggestedPrice, product.kind === 'area' ? 4 : 2))
          : '',
    useRoll: product.kind === 'area' && Boolean(product.roll),
    rollWidthM: product.roll ? String(product.roll.widthCm / 100) : '',
    rollLengthM: product.roll ? String(product.roll.lengthCm / 100) : '',
    rollCost: product.roll ? String(product.roll.cost) : '',
    wastePct: product.roll ? String(product.roll.wastePct) : '10',
    optionGroups: groupsFromProduct(product),
    variantPrices: variantMaps.prices,
    variantCosts: variantMaps.costs,
    description: product.description,
  }
}

const kindOptions: Array<{ value: ProductKind; label: string; hint: string }> = [
  { value: 'unit', label: 'Unitário', hint: 'un, caixa, peça' },
  { value: 'area', label: 'Por área', hint: 'película por cm²' },
  { value: 'service', label: 'Serviço', hint: 'hora ou valor fixo' },
]

export function ProductForm({
  open,
  product,
  categories,
  settings,
  onClose,
}: {
  open: boolean
  product: Product | null
  categories: ProductCategory[]
  settings: Settings | null
  onClose: () => void
}) {
  const [form, setForm] = useState<ProductFormState>(() =>
    initialState(product, categories),
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [showCosts, setShowCosts] = useState(false)
  const [showVariations, setShowVariations] = useState(false)
  const saveMode = useRef<'close' | 'next'>('close')

  useEffect(() => {
    if (open) {
      const initial = initialState(product, categories)
      setForm(initial)
      setShowCosts((product?.variants ?? []).some((item) => item.cost !== null))
      setShowVariations((product?.optionGroups ?? []).length > 0)
      setError('')
      setNotice('')
      saveMode.current = 'close'
    }
    // A lista de categorias é lida só ao abrir; recarregar no meio do
    // cadastro apagaria o que o usuário digitou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const rollCost = useMemo(() => {
    if (!form.useRoll) return 0
    return rollCostPerCm2({
      widthCm: safeNumber(form.rollWidthM) * 100,
      lengthCm: safeNumber(form.rollLengthM) * 100,
      cost: safeNumber(form.rollCost),
      wastePct: safeNumber(form.wastePct),
    })
  }, [form.useRoll, form.rollWidthM, form.rollLengthM, form.rollCost, form.wastePct])

  const baseCost =
    form.kind === 'area' && form.useRoll
      ? rollCost
      : safeNumber(form.cost)

  const salePrice = safeNumber(form.priceOverride)
  const profitValue = salePrice - baseCost
  const profitPct = salePrice > 0 ? (profitValue / salePrice) * 100 : 0

  const priceDecimals = form.kind === 'area' ? 4 : 2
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
  const variantPriceStep = form.kind === 'area' ? '0.0001' : '0.01'
  const variantCostPlaceholder =
    baseCost > 0 ? decimal(baseCost, priceDecimals) : '0,00'
  const comboGroups: ProductOptionGroup[] = form.optionGroups.map((group) => ({
    id: group.id,
    name: group.name,
    options: group.options,
  }))
  const combinations = productCombinations(comboGroups)
  const rootCategoryNodes = rootCategories(categories)
  const legacyCategory =
    form.category &&
    !rootCategoryNodes.some((node) => node.path === form.category)
      ? form.category
      : ''
  const brandOptions =
    form.category && !legacyCategory
      ? brandNamesForCategory(categories, form.category)
      : []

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

  async function ensureBrandCategory(rootPath: string, brandName: string) {
    if (!settings || !rootPath || !brandName) return
    const currentCategories = settings.defaults.categories ?? []
    const root = flattenCategories(currentCategories).find(
      (node) => node.depth === 0 && node.path === rootPath,
    )
    if (!root) return
    const exists = currentCategories.some(
      (category) =>
        category.parentId === root.id &&
        category.name.toLowerCase() === brandName.toLowerCase(),
    )
    if (exists) return
    await saveSettings({
      ...settings,
      defaults: {
        ...settings.defaults,
        categories: [
          ...currentCategories,
          { id: newId(), name: brandName, parentId: root.id },
        ],
      },
      updatedAt: nowIso(),
    })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (!form.name.trim()) {
      setError('Informe o modelo ou nome do produto.')
      return
    }
    if (form.brand.trim().includes('>')) {
      setError('Não use ">" no nome da marca.')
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

    if (form.kind === 'area' && form.useRoll) {
      if (
        safeNumber(form.rollWidthM) <= 0 ||
        safeNumber(form.rollLengthM) <= 0 ||
        safeNumber(form.rollCost) <= 0
      ) {
        setError('Preencha as medidas e o custo do rolo.')
        return
      }
      if (safeNumber(form.wastePct) < 0 || safeNumber(form.wastePct) >= 100) {
        setError('A perda deve ficar entre 0% e 99%.')
        return
      }
    }

    if (form.optionGroups.length === 0) {
      if (salePrice <= 0) {
        setError(
          form.kind === 'service'
            ? 'Informe o preço de venda do serviço.'
            : 'Informe o preço de venda.',
        )
        return
      }
    }

    setSaving(true)
    try {
      const now = nowIso()
      const kind = form.kind
      const basis: PriceBasis =
        kind === 'area' ? 'cm2' : kind === 'service' ? form.basis : 'unit'
      const roll =
        kind === 'area' && form.useRoll
          ? {
              widthCm: safeNumber(form.rollWidthM) * 100,
              lengthCm: safeNumber(form.rollLengthM) * 100,
              cost: safeNumber(form.rollCost),
              wastePct: safeNumber(form.wastePct),
            }
          : null

      const rootPath = form.category.trim()
      const brand = form.brand.trim()
      const finalCategory = !rootPath
        ? ''
        : legacyCategory
          ? rootPath
          : brand
            ? `${rootPath}${CATEGORY_SEPARATOR}${brand}`
            : rootPath

      if (!legacyCategory) {
        await ensureBrandCategory(rootPath, brand)
      }

      const saved: Product = {
        id: product?.id ?? newId(),
        name: form.name.trim(),
        kind,
        basis,
        category: finalCategory,
        active: form.active,
        cost: kind === 'area' && roll ? rollCostPerCm2(roll) : baseCost,
        marginPct: Math.round(profitPct * 10) / 10,
        taxPct: null,
        priceOverride: salePrice > 0 ? salePrice : null,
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
          ...initialState(null, categories),
          category: current.category,
          brand: current.brand,
          kind: current.kind,
          basis: current.basis,
          active: current.active,
        }))
        setShowVariations(false)
        setShowCosts(false)
        setNotice('Modelo salvo. Adicione o próximo.')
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
      description="Categoria → marca → modelo. Informe também custo e preço de venda."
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
              Salvar e adicionar outro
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
      <form id="product-form" onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Tipo de item</p>
          <div className="grid grid-cols-3 gap-2">
            {kindOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => changeKind(option.value)}
                className={cn(
                  'rounded-lg border px-3 py-2 text-left transition',
                  form.kind === option.value
                    ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-100'
                    : 'border-slate-200 hover:border-slate-300',
                )}
              >
                <span className="block text-xs font-semibold text-slate-800">
                  {option.label}
                </span>
                <span className="block text-[11px] text-slate-500">
                  {option.hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Categoria"
            htmlFor="product-category"
            hint="Ex.: Amplificador, TV, Película."
          >
            <Select
              id="product-category"
              value={form.category}
              onChange={(event) =>
                patch({ category: event.target.value, brand: '' })
              }
            >
              <option value="">Sem categoria</option>
              {legacyCategory ? (
                <option value={legacyCategory}>
                  {legacyCategory} (categoria antiga)
                </option>
              ) : null}
              {rootCategoryNodes.map((node) => (
                <option key={node.id} value={node.path}>
                  {node.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Marca"
            htmlFor="product-brand"
            hint={
              legacyCategory
                ? 'Selecione uma categoria nova para usar marca.'
                : 'A marca vira uma subcategoria automaticamente.'
            }
          >
            <Input
              id="product-brand"
              value={form.brand}
              onChange={(event) => patch({ brand: event.target.value })}
              placeholder="Ex.: Taramps, Banda, JBL"
              list="product-brand-options"
              disabled={!form.category || Boolean(legacyCategory)}
            />
            <datalist id="product-brand-options">
              {brandOptions.map((brand) => (
                <option key={brand} value={brand} />
              ))}
            </datalist>
          </Field>
          <Field
            label="Modelo / nome"
            htmlFor="product-name"
            required
            className="sm:col-span-2"
          >
            <Input
              id="product-name"
              value={form.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Ex.: 400x4 3.000W ou G20"
              autoFocus
            />
          </Field>
        </div>

        {form.kind === 'area' ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Custo pelo rolo
                </p>
                <p className="text-[11px] text-slate-500">
                  Calcula o custo por cm² já com a perda.
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={form.useRoll}
                  onChange={(event) =>
                    patch({ useRoll: event.target.checked })
                  }
                />
                Usar rolo
              </label>
            </div>

            {form.useRoll ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <Field label="Largura (m)">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.rollWidthM}
                    onChange={(event) =>
                      patch({ rollWidthM: event.target.value })
                    }
                    placeholder="1,52"
                  />
                </Field>
                <Field label="Comprimento (m)">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.rollLengthM}
                    onChange={(event) =>
                      patch({ rollLengthM: event.target.value })
                    }
                    placeholder="30"
                  />
                </Field>
                <Field label="Custo do rolo (R$)">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.rollCost}
                    onChange={(event) =>
                      patch({ rollCost: event.target.value })
                    }
                    placeholder="900,00"
                  />
                </Field>
                <Field label="Perda (%)">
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
            ) : (
              <div className="mt-4">
                <Field
                  label="Custo por cm² (R$)"
                  hint="Use quando você já sabe o custo do material por cm²."
                >
                  <Input
                    type="number"
                    step="0.0001"
                    min="0"
                    value={form.cost}
                    onChange={(event) => patch({ cost: event.target.value })}
                    placeholder="0,0022"
                  />
                </Field>
              </div>
            )}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {form.kind === 'area' ? (
            form.useRoll ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-700">
                  Custo por cm²
                </p>
                <div className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                  {rollCost > 0 ? `R$ ${decimal(rollCost, 4)}` : '—'}
                </div>
              </div>
            ) : (
              <Field label="Custo por cm² (R$)">
                <Input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={form.cost}
                  onChange={(event) => patch({ cost: event.target.value })}
                  placeholder="0,0022"
                />
              </Field>
            )
          ) : (
            <Field
              label={
                form.kind === 'unit'
                  ? 'Custo unitário (R$)'
                  : form.basis === 'hour'
                    ? 'Custo por hora (R$)'
                    : 'Custo do serviço (R$)'
              }
              hint={form.kind === 'service' ? 'Opcional' : undefined}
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
          )}

          <Field
            label={
              form.kind === 'area'
                ? 'Preço de venda por cm² (R$)'
                : form.kind === 'service'
                  ? form.basis === 'hour'
                    ? 'Valor da hora (R$)'
                    : 'Valor do serviço (R$)'
                  : 'Preço de venda (R$)'
            }
            hint="Preço cobrado do cliente."
          >
            <Input
              type="number"
              step={form.kind === 'area' ? '0.0001' : '0.01'}
              min="0"
              value={form.priceOverride}
              onChange={(event) =>
                patch({ priceOverride: event.target.value })
              }
              placeholder={form.kind === 'area' ? '0,0000' : '0,00'}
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

        <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-blue-700">
            <Calculator className="h-3.5 w-3.5" />
            Resultado
          </div>
          <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs text-blue-900 sm:grid-cols-2">
            <div className="flex justify-between gap-3">
              <dt>{form.kind === 'area' ? 'Venda por cm²' : 'Preço de venda'}</dt>
              <dd className="font-semibold">
                {form.kind === 'area'
                  ? `R$ ${decimal(salePrice, 4)}`
                  : brl(salePrice)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Custo</dt>
              <dd className="font-semibold">
                {form.kind === 'area'
                  ? `R$ ${decimal(baseCost, 4)}`
                  : brl(baseCost)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Lucro</dt>
              <dd className="font-semibold">{brl(profitValue)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Lucro sobre a venda</dt>
              <dd className="font-semibold">{decimal(profitPct, 1)}%</dd>
            </div>
            {form.kind === 'area' ? (
              <div className="flex justify-between gap-3 sm:col-span-2">
                <dt>Equivalente por m²</dt>
                <dd className="font-semibold">{brl(salePrice * 10000)}</dd>
              </div>
            ) : null}
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setShowVariations((current) => !current)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <span>
              <span className="block text-xs font-semibold text-slate-800">
                Variações (opcional)
              </span>
              <span className="block text-[11px] text-slate-500">
                {form.optionGroups.length > 0
                  ? `${form.optionGroups.length} grupo(s) de opções`
                  : 'Tamanho, cor, tecnologia… deixe fechado se não usar.'}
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
                Ex.: grupo <strong>Carro</strong> (Pequeno, Médio, Grande) e
                grupo <strong>Tecnologia</strong> (Tintado, Cerâmico). O cliente
                escolhe uma opção de cada grupo e o preço vem da combinação.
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
                      hint="Ex.: Carro, Tecnologia, Canais, Marca"
                    >
                      <Input
                        value={group.name}
                        onChange={(event) =>
                          updateGroup(group.id, { name: event.target.value })
                        }
                        placeholder="Nome do grupo"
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
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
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
                  Preencha o nome e as opções de todos os grupos para gerar a
                  tabela de preços.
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

              <p className="mt-2 text-[11px] text-slate-500">
                No orçamento, o preço da combinação escolhida substitui o preço
                base. O custo em branco usa o custo do produto.
              </p>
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
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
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
