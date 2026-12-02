import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Calculator, Info, Plus, Trash2 } from 'lucide-react'
import { newId } from '../db/db'
import { saveProduct } from '../data/repo'
import type {
  Defaults,
  PriceBasis,
  Product,
  ProductKind,
  ProductOptionGroup,
  ProductVariant,
} from '../db/types'
import { brl, decimal, nowIso, safeNumber } from '../lib/format'
import {
  marginFromPrice,
  priceFromCost,
  rollCostPerCm2,
  round,
} from '../lib/pricing'
import {
  productCombinations,
  variantKey,
} from '../lib/variants'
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
  kind: ProductKind
  basis: PriceBasis
  active: boolean
  cost: string
  marginPct: string
  taxPct: string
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
  defaults: Defaults,
): ProductFormState {
  if (!product) {
    return {
      name: '',
      category: '',
      kind: 'unit',
      basis: 'unit',
      active: true,
      cost: '',
      marginPct: String(defaults.marginPct),
      taxPct: '',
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
  return {
    name: product.name,
    category: product.category,
    kind: product.kind,
    basis: product.basis,
    active: product.active,
    cost: product.kind === 'area' && product.roll ? '' : String(product.cost),
    marginPct: String(product.marginPct),
    taxPct: product.taxPct === null ? '' : String(product.taxPct),
    priceOverride:
      product.priceOverride === null ? '' : String(product.priceOverride),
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
  defaults,
  onClose,
}: {
  open: boolean
  product: Product | null
  defaults: Defaults
  onClose: () => void
}) {
  const [form, setForm] = useState<ProductFormState>(() =>
    initialState(product, defaults),
  )
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [showCosts, setShowCosts] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(initialState(product, defaults))
      setShowCosts((product?.variants ?? []).some((item) => item.cost !== null))
      setError('')
    }
  }, [open, product, defaults])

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

  const taxPct = form.taxPct === '' ? defaults.taxPct : safeNumber(form.taxPct)
  const marginPct = safeNumber(form.marginPct)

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

  const computedPrice =
    form.kind === 'service'
      ? 0
      : priceFromCost(baseCost, marginPct, taxPct)

  const salePrice =
    form.priceOverride === ''
      ? computedPrice
      : safeNumber(form.priceOverride)

  const realMargin = marginFromPrice(salePrice, baseCost, taxPct)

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

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')

    if (!form.name.trim()) {
      setError('Informe o nome do produto ou serviço.')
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
      if (form.kind !== 'service' && form.priceOverride === '') {
        if (marginPct + taxPct >= 100) {
          setError('Margem + imposto precisam ser menores que 100%.')
          return
        }
        if (baseCost <= 0) {
          setError('Informe o custo para calcular o preço de venda.')
          return
        }
      }

      if (form.kind === 'service' && salePrice <= 0) {
        setError('Informe o preço de venda do serviço.')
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

      const saved: Product = {
        id: product?.id ?? newId(),
        name: form.name.trim(),
        kind,
        basis,
        category: form.category.trim(),
        active: form.active,
        cost: kind === 'area' && roll ? rollCostPerCm2(roll) : baseCost,
        marginPct:
          kind === 'service'
            ? Math.round(realMargin * 10) / 10
            : marginPct,
        taxPct: form.taxPct === '' ? null : safeNumber(form.taxPct),
        priceOverride:
          form.priceOverride === '' ? null : safeNumber(form.priceOverride),
        roll,
        optionGroups: normalizedGroups,
        variants,
        description: form.description.trim(),
        createdAt: product?.createdAt ?? now,
        updatedAt: now,
      }

      await saveProduct(saved)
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
      title={product ? 'Editar item' : 'Novo item'}
      description="Produto, película ou serviço do catálogo."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="product-form" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar item'}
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
          <Field label="Nome" htmlFor="product-name" required>
            <Input
              id="product-name"
              value={form.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Ex.: Película automotiva G20"
              autoFocus
            />
          </Field>
          <Field label="Categoria" htmlFor="product-category" hint="Opcional">
            <Input
              id="product-category"
              value={form.category}
              onChange={(event) => patch({ category: event.target.value })}
              placeholder="Ex.: Películas"
              list="product-categories"
            />
            <datalist id="product-categories">
              <option value="Películas" />
              <option value="Instalação" />
              <option value="Acessórios" />
              <option value="Serviços" />
            </datalist>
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

        <div className="grid gap-4 sm:grid-cols-3">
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
            ) : null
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

          {form.kind !== 'service' ? (
            <Field label="Margem desejada (%)">
              <Input
                type="number"
                step="0.5"
                min="0"
                max="99"
                value={form.marginPct}
                onChange={(event) =>
                  patch({ marginPct: event.target.value })
                }
              />
            </Field>
          ) : (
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
          )}

          <Field
            label="Imposto (%)"
            hint={form.taxPct === '' ? `Padrão: ${defaults.taxPct}%` : undefined}
          >
            <Input
              type="number"
              step="0.5"
              min="0"
              max="99"
              value={form.taxPct}
              onChange={(event) => patch({ taxPct: event.target.value })}
              placeholder={String(defaults.taxPct)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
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
            hint={
              form.kind === 'service'
                ? 'Preço cobrado do cliente.'
                : 'Deixe vazio para calcular automaticamente.'
            }
          >
            <Input
              type="number"
              step="0.0001"
              min="0"
              value={form.priceOverride}
              onChange={(event) =>
                patch({ priceOverride: event.target.value })
              }
              placeholder={
                form.kind === 'service'
                  ? '0,00'
                  : computedPrice > 0
                    ? decimal(computedPrice, form.kind === 'area' ? 4 : 2)
                    : '0,00'
              }
            />
          </Field>

          <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-blue-700">
              <Calculator className="h-3.5 w-3.5" />
              Resultado
            </div>
            <dl className="mt-2 space-y-1 text-xs text-blue-900">
              {form.kind === 'area' ? (
                <>
                  <div className="flex justify-between gap-3">
                    <dt>Venda por cm²</dt>
                    <dd className="font-semibold">
                      R$ {decimal(salePrice, 4)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Equivalente por m²</dt>
                    <dd className="font-semibold">
                      {brl(salePrice * 10000)}
                    </dd>
                  </div>
                </>
              ) : (
                <div className="flex justify-between gap-3">
                  <dt>Preço de venda</dt>
                  <dd className="font-semibold">{brl(salePrice)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt>Margem real</dt>
                <dd className="font-semibold">{decimal(realMargin, 1)}%</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Variações do produto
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
