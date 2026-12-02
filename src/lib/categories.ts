import type { Product, ProductCategory } from '../db/types'

/** Separador usado no caminho da categoria salvo no produto. */
export const CATEGORY_SEPARATOR = ' > '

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

/** Todos os caminhos do nó e dos descendentes. */
export function categoryPathsWithDescendants(
  categories: ProductCategory[],
  id: string,
): string[] {
  return flattenCategories(categories)
    .filter((node) => {
      const path = categoryPathLabels(categories, node.id)
      const selected = categoryPathLabels(categories, id)
      return selected.every((label, index) => path[index] === label)
    })
    .map((node) => node.path)
}

/** Produtos do nó escolhido, incluindo subcategorias. */
export function productsInCategory(
  products: Product[],
  categories: ProductCategory[],
  categoryId: string | null,
): Product[] {
  if (!categoryId) return products
  const paths = categoryPathsWithDescendants(categories, categoryId)
  if (paths.length === 0) return products
  return products.filter((product) =>
    paths.some(
      (path) =>
        product.category === path ||
        product.category.startsWith(`${path}${CATEGORY_SEPARATOR}`),
    ),
  )
}

/** Opções de categoria para o cadastro do produto (caminho completo). */
export function categorySelectOptions(categories: ProductCategory[]): Array<{
  value: string
  label: string
  depth: number
}> {
  return flattenCategories(categories).map((node) => ({
    value: node.path,
    label: node.path,
    depth: node.depth,
  }))
}
