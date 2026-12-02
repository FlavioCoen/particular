import type {
  Product,
  ProductOptionGroup,
  ProductVariant,
  QuoteItemOption,
} from '../db/types'

/** Chave estável de uma combinação (independe da ordem dos grupos). */
export function variantKey(selections: Record<string, string>): string {
  return Object.keys(selections)
    .sort()
    .map((groupId) => `${groupId}:${selections[groupId]}`)
    .join('|')
}

export interface VariantCombination {
  key: string
  selections: Record<string, string>
  labels: string[]
}

function groupsReady(groups: ProductOptionGroup[]): boolean {
  return groups.every(
    (group) =>
      group.name.trim().length > 0 &&
      group.options.some((option) => option.label.trim().length > 0),
  )
}

/**
 * Todas as combinações possíveis (produto cartesiano) dos grupos.
 * Retorna [] enquanto algum grupo estiver incompleto.
 */
export function productCombinations(
  groups: ProductOptionGroup[],
  limit = 300,
): VariantCombination[] {
  if (groups.length === 0 || !groupsReady(groups)) return []

  let combinations: Array<{
    selections: Record<string, string>
    labels: string[]
  }> = [{ selections: {}, labels: [] }]

  for (const group of groups) {
    const options = group.options.filter(
      (option) => option.label.trim().length > 0,
    )
    const next: typeof combinations = []
    for (const combination of combinations) {
      for (const option of options) {
        next.push({
          selections: {
            ...combination.selections,
            [group.id]: option.id,
          },
          labels: [...combination.labels, option.label.trim()],
        })
        if (next.length > limit) return []
      }
    }
    combinations = next
  }

  return combinations.map((combination) => ({
    ...combination,
    key: variantKey(combination.selections),
  }))
}

export function productHasVariants(product: Product): boolean {
  return (
    (product.optionGroups?.length ?? 0) > 0 &&
    (product.variants?.length ?? 0) > 0
  )
}

export function findVariant(
  product: Product,
  selections: Record<string, string>,
): ProductVariant | null {
  const key = variantKey(selections)
  return (
    (product.variants ?? []).find(
      (variant) => variantKey(variant.selections) === key,
    ) ?? null
  )
}

export function variantLabelFromSelections(
  groups: ProductOptionGroup[],
  selections: Record<string, string>,
): string {
  const labels: string[] = []
  for (const group of groups) {
    const optionId = selections[group.id]
    if (!optionId) continue
    const option = group.options.find((item) => item.id === optionId)
    if (option?.label.trim()) labels.push(option.label.trim())
  }
  return labels.join(' · ')
}

export function variantOptionsFromSelections(
  groups: ProductOptionGroup[],
  selections: Record<string, string>,
): QuoteItemOption[] {
  const result: QuoteItemOption[] = []
  for (const group of groups) {
    const optionId = selections[group.id]
    if (!optionId) continue
    const option = group.options.find((item) => item.id === optionId)
    if (!option) continue
    result.push({
      groupId: group.id,
      groupName: group.name.trim(),
      optionId: option.id,
      optionLabel: option.label.trim(),
    })
  }
  return result
}

export function itemVariantLabel(item: {
  variantLabel?: string | null
}): string {
  return item.variantLabel?.trim() ?? ''
}
