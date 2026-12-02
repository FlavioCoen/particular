import type { Product, ProductCategory } from '../db/types'

/** Separador usado no caminho da categoria salvo no produto. */
export const CATEGORY_SEPARATOR = ' > '

/** Valor sentinela para filtrar produtos sem marca dentro de uma categoria. */
export const UNBRANDED_KEY = '__none__'

export interface CategoryNode extends ProductCategory {
  /** Caminho completo, ex.: "Amplificadores > Banda". */
  path: string
  /** 0 para categoria raiz, 1 para subcategoria... */
  depth: number
}

function childrenOf(
  categories: ProductCategory[],
  parentId: string | null,
): ProductCategory[] {
  return categories.filter((category) => category.parentId === parentId)
}

/** Categorias na ordem da árvore, com caminho e nível. */
export function flattenCategories(
  categories: ProductCategory[],
): CategoryNode[] {
  const ids = new Set(categories.map((category) => category.id))
  const roots = categories.filter(
    (category) => !category.parentId || !ids.has(category.parentId),
  )
  const result: CategoryNode[] = []
  const visited = new Set<string>()

  function walk(nodes: ProductCategory[], depth: number, prefix: string) {
    for (const node of nodes) {
      if (visited.has(node.id)) continue
      visited.add(node.id)
      const path = prefix
        ? `${prefix}${CATEGORY_SEPARATOR}${node.name}`
        : node.name
      result.push({ ...node, path, depth })
      walk(childrenOf(categories, node.id), depth + 1, path)
    }
  }

  walk(roots, 0, '')
  return result
}

export function categoryChildren(
  categories: ProductCategory[],
  parentId: string | null,
): ProductCategory[] {
  if (parentId === null) {
    const ids = new Set(categories.map((category) => category.id))
    return categories.filter(
      (category) => !category.parentId || !ids.has(category.parentId),
    )
  }
  return childrenOf(categories, parentId)
}

/** Caminho completo de um nó (raiz → nó). Protegido contra ciclos. */
export function categoryPathLabels(
  categories: ProductCategory[],
  id: string,
): string[] {
  const byId = new Map(categories.map((category) => [category.id, category]))
  const labels: string[] = []
  const visited = new Set<string>()
  let current = byId.get(id)
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    labels.unshift(current.name)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return labels
}

export function categoryPathLabel(
  categories: ProductCategory[],
  id: string,
): string {
  return categoryPathLabels(categories, id).join(CATEGORY_SEPARATOR)
}

/** Categorias de primeiro nível cadastradas. */
export function rootCategories(categories: ProductCategory[]): CategoryNode[] {
  return flattenCategories(categories).filter((node) => node.depth === 0)
}

/**
 * Separa o caminho salvo no produto em categoria (primeiro nível) e marca.
 * Ex.: "Amplificador > Taramps" → { root: "Amplificador", brand: "Taramps" }.
 */
export function splitCategoryPath(path: string): {
  root: string
  brand: string
} {
  const parts = path
    .split(CATEGORY_SEPARATOR)
    .map((part) => part.trim())
    .filter(Boolean)
  return {
    root: parts[0] ?? '',
    brand: parts.slice(1).join(CATEGORY_SEPARATOR),
  }
}

export function buildCategoryPath(categoryName: string, brandName = ''): string {
  const category = categoryName.trim()
  const brand = brandName.trim()
  if (!category) return ''
  return brand ? `${category}${CATEGORY_SEPARATOR}${brand}` : category
}

function addUniqueName(map: Map<string, string>, raw: string): void {
  const trimmed = raw.trim()
  if (!trimmed) return
  const key = trimmed.toLocaleLowerCase('pt-BR')
  if (!map.has(key)) map.set(key, trimmed)
}

/**
 * Todas as categorias disponíveis (cadastradas + já usadas nos produtos).
 */
export function allCategoryNames(
  categories: ProductCategory[],
  products: Product[] = [],
): string[] {
  const map = new Map<string, string>()
  for (const root of rootCategories(categories)) {
    addUniqueName(map, root.name)
  }
  for (const product of products) {
    const parsed = splitCategoryPath(product.category)
    addUniqueName(map, parsed.root)
  }
  return [...map.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/**
 * Marcas de uma categoria: subcategorias cadastradas + marcas que já
 * aparecem nos produtos (para funcionar mesmo sem cadastro prévio).
 */
export function brandNamesForCategory(
  categories: ProductCategory[],
  rootPath: string,
  products: Product[] = [],
): string[] {
  const target = rootPath.trim().toLocaleLowerCase('pt-BR')
  if (!target) return []

  const map = new Map<string, string>()
  const root = rootCategories(categories).find(
    (node) => node.name.trim().toLocaleLowerCase('pt-BR') === target,
  )
  if (root) {
    for (const child of categoryChildren(categories, root.id)) {
      addUniqueName(map, child.name)
    }
  }
  for (const product of products) {
    const parsed = splitCategoryPath(product.category)
    if (parsed.root.toLocaleLowerCase('pt-BR') === target && parsed.brand) {
      addUniqueName(map, parsed.brand)
    }
  }
  return [...map.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

export function hasUnbrandedInCategory(
  products: Product[],
  categoryName: string,
): boolean {
  const target = categoryName.trim().toLocaleLowerCase('pt-BR')
  if (!target) return false
  return products.some((product) => {
    const parsed = splitCategoryPath(product.category)
    return parsed.root.toLocaleLowerCase('pt-BR') === target && !parsed.brand
  })
}

export function hasUncategorizedProducts(products: Product[]): boolean {
  return products.some((product) => !splitCategoryPath(product.category).root)
}

/** Produtos filtrados por categoria e marca (suporta UNBRANDED_KEY). */
export function productsInCategoryAndBrand(
  products: Product[],
  categoryName: string,
  brandName = '',
): Product[] {
  const targetCategory = categoryName.trim().toLocaleLowerCase('pt-BR')
  if (!targetCategory) return products
  if (targetCategory === UNBRANDED_KEY) {
    return products.filter((product) => !splitCategoryPath(product.category).root)
  }

  const targetBrand = brandName.trim().toLocaleLowerCase('pt-BR')
  return products.filter((product) => {
    const parsed = splitCategoryPath(product.category)
    if (parsed.root.toLocaleLowerCase('pt-BR') !== targetCategory) return false
    if (!targetBrand) return true
    if (brandName === UNBRANDED_KEY) return !parsed.brand
    return parsed.brand.toLocaleLowerCase('pt-BR') === targetBrand
  })
}

/** Produtos da categoria (e da marca, quando informada). */
export function productsInPath(
  products: Product[],
  rootPath: string,
  brand = '',
): Product[] {
  return productsInCategoryAndBrand(products, rootPath, brand)
}
