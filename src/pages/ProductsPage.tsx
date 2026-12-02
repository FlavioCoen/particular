import { useMemo, useState } from 'react'
import {
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { DEFAULT_DEFAULTS } from '../db/db'
import { useDataQuery } from '../data/hooks'
import { deleteProduct, getSettings, listProducts } from '../data/repo'
import type { Product, ProductKind } from '../db/types'
import { brl, decimal, fold } from '../lib/format'
import {
  kindLabel,
  marginFromPrice,
  productCostPerBasis,
  productSalePrice,
  unitLabel,
} from '../lib/pricing'
import { productHasVariants } from '../lib/variants'
import { flattenCategories } from '../lib/categories'
import { ProductForm } from '../components/ProductForm'
import { CategoryManager } from '../components/CategoryManager'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  cn,
} from '../components/ui'

const kindBadge: Record<ProductKind, string> = {
  unit: 'bg-slate-100 text-slate-600 ring-slate-200',
  area: 'bg-blue-50 text-blue-700 ring-blue-200',
  service: 'bg-violet-50 text-violet-700 ring-violet-200',
}

export default function ProductsPage() {
  const settings = useDataQuery(getSettings, [])
  const products = useDataQuery(listProducts, [])
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<'all' | ProductKind>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [selectedPath, setSelectedPath] = useState('')

  const defaults = settings?.defaults ?? DEFAULT_DEFAULTS
  const categories = defaults.categories ?? []
  const categoryNodes = flattenCategories(categories)
  const list = products ?? []
  const term = fold(search)

  const filtered = useMemo(
    () =>
      list.filter((product) => {
        if (kind !== 'all' && product.kind !== kind) return false
        if (
          selectedPath &&
          product.category !== selectedPath &&
          !product.category.startsWith(`${selectedPath} > `)
        ) {
          return false
        }
        if (!term) return true
        return (
          fold(product.name).includes(term) ||
          fold(product.category).includes(term)
        )
      }),
    [list, kind, term, selectedPath],
  )

  function countFor(path: string): number {
    if (!path) return list.length
    return list.filter(
      (product) =>
        product.category === path ||
        product.category.startsWith(`${path} > `),
    ).length
  }

  function openNew() {
    setEditing(null)
    setFormOpen(true)
  }

  function openEdit(product: Product) {
    setEditing(product)
    setFormOpen(true)
  }

  async function handleDelete(product: Product) {
    const confirmed = window.confirm(
      `Excluir "${product.name}" do catálogo?\n\nOs orçamentos já criados não serão alterados.`,
    )
    if (!confirmed) return
    await deleteProduct(product.id)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogo"
        subtitle={`${list.length} item(ns) · produtos, películas e serviços`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setCategoriesOpen(true)}>
              <Layers className="h-4 w-4" />
              Categorias
            </Button>
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              Novo item
            </Button>
          </div>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome ou categoria…"
              className="pl-9"
            />
          </div>
          <Select
            value={kind}
            onChange={(event) =>
              setKind(event.target.value as 'all' | ProductKind)
            }
            aria-label="Filtrar por tipo"
            className="sm:w-56"
          >
            <option value="all">Todos os tipos</option>
            <option value="unit">Unitário</option>
            <option value="area">Por área (cm²)</option>
            <option value="service">Serviço</option>
          </Select>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <Card className="hidden self-start p-3 lg:block">
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Categorias
            </p>
            {selectedPath ? (
              <button
                type="button"
                onClick={() => setSelectedPath('')}
                className="text-[11px] font-medium text-blue-600 hover:underline"
              >
                Limpar
              </button>
            ) : null}
          </div>
          <nav className="mt-1 space-y-0.5">
            <button
              type="button"
              onClick={() => setSelectedPath('')}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm transition',
                selectedPath === ''
                  ? 'bg-blue-50 font-semibold text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50',
              )}
            >
              <span>Todas</span>
              <span className="text-[11px] text-slate-400">{list.length}</span>
            </button>
            {categoryNodes.map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedPath(node.path)}
                style={{ paddingLeft: 8 + node.depth * 14 }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg py-2 pr-2 text-left text-sm transition',
                  selectedPath === node.path
                    ? 'bg-blue-50 font-semibold text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50',
                )}
              >
                <span className="truncate">{node.name}</span>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {countFor(node.path)}
                </span>
              </button>
            ))}
          </nav>
        </Card>

        <div className="space-y-4">
          <Card className="p-3 lg:hidden">
            <label
              htmlFor="catalog-category"
              className="text-xs font-medium text-slate-700"
            >
              Categoria / marca
            </label>
            <Select
              id="catalog-category"
              value={selectedPath}
              onChange={(event) => setSelectedPath(event.target.value)}
              className="mt-1"
            >
              <option value="">Todas as categorias</option>
              {categoryNodes.map((node) => (
                <option key={node.id} value={node.path}>
                  {`${'— '.repeat(node.depth)}${node.name}`}
                </option>
              ))}
            </Select>
          </Card>

          <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title={
              list.length === 0
                ? 'Catálogo vazio'
                : 'Nenhum item encontrado'
            }
            description={
              list.length === 0
                ? 'Cadastre produtos, películas por cm² e serviços com seus custos e margens.'
                : 'Ajuste a busca ou o filtro de tipo.'
            }
            action={
              list.length === 0 ? (
                <Button size="sm" onClick={openNew}>
                  <Plus className="h-4 w-4" />
                  Cadastrar primeiro item
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3 font-medium">Item</th>
                  <th className="px-5 py-3 font-medium">Tipo</th>
                  <th className="px-5 py-3 text-right font-medium">Custo</th>
                  <th className="px-5 py-3 text-right font-medium">
                    Preço de venda
                  </th>
                  <th className="px-5 py-3 text-right font-medium">Margem</th>
                  <th className="px-5 py-3 font-medium">Situação</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((product) => {
                  const cost = productCostPerBasis(product)
                  const variantCount = productHasVariants(product)
                    ? product.variants.length
                    : 0
                  const price =
                    variantCount > 0
                      ? Math.min(...product.variants.map((item) => item.price))
                      : productSalePrice(product, defaults.taxPct)
                  const margin =
                    price > 0 ? marginFromPrice(price, cost, 0) : 0
                  return (
                    <tr key={product.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                              product.kind === 'area'
                                ? 'bg-blue-50 text-blue-600'
                                : product.kind === 'service'
                                  ? 'bg-violet-50 text-violet-600'
                                  : 'bg-slate-100 text-slate-500',
                            )}
                          >
                            {product.kind === 'area' ? (
                              <Layers className="h-4 w-4" />
                            ) : (
                              <Package className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">
                              {product.name}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {product.category || 'Sem categoria'}
                              {product.kind === 'area'
                                ? ' · cobrado por cm²'
                                : product.kind === 'service'
                                  ? ` · ${unitLabel(product.basis)}`
                                  : ''}
                              {variantCount > 0
                                ? ` · ${variantCount} variações`
                                : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <Badge className={kindBadge[product.kind]}>
                          {kindLabel(product.kind)}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600">
                        {product.kind === 'area'
                          ? `R$ ${decimal(cost, 4)}/cm²`
                          : brl(cost)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <p className="font-semibold text-slate-900">
                          {variantCount > 0 ? 'a partir de ' : ''}
                          {product.kind === 'area'
                            ? `R$ ${decimal(price, 4)}/cm²`
                            : brl(price)}
                        </p>
                        {product.kind === 'area' ? (
                          <p className="text-xs text-slate-500">
                            {brl(price * 10000)}/m²
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600">
                        {decimal(margin, 1)}%
                      </td>
                      <td className="px-5 py-3">
                        <Badge
                          className={
                            product.active
                              ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                              : 'bg-slate-100 text-slate-500 ring-slate-200'
                          }
                        >
                          {product.active ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(product)}
                            aria-label={`Editar ${product.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(product)}
                            aria-label={`Excluir ${product.name}`}
                            className="text-red-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {filtered.map((product) => {
                const cost = productCostPerBasis(product)
                const variantCount = productHasVariants(product)
                  ? product.variants.length
                  : 0
                const price =
                  variantCount > 0
                    ? Math.min(...product.variants.map((item) => item.price))
                    : productSalePrice(product, defaults.taxPct)
                const margin =
                  price > 0 ? marginFromPrice(price, cost, 0) : 0
                return (
                  <div key={product.id} className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                          product.kind === 'area'
                            ? 'bg-blue-50 text-blue-600'
                            : product.kind === 'service'
                              ? 'bg-violet-50 text-violet-600'
                              : 'bg-slate-100 text-slate-500',
                        )}
                      >
                        {product.kind === 'area' ? (
                          <Layers className="h-4 w-4" />
                        ) : (
                          <Package className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {product.name}
                          </p>
                          <Badge
                            className={
                              product.active
                                ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                : 'bg-slate-100 text-slate-500 ring-slate-200'
                            }
                          >
                            {product.active ? 'Ativo' : 'Inativo'}
                          </Badge>
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {product.category || 'Sem categoria'} ·{' '}
                          {kindLabel(product.kind)}
                          {variantCount > 0
                            ? ` · ${variantCount} variações`
                            : ''}
                        </p>
                        <div className="mt-1.5 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">
                              {variantCount > 0 ? 'a partir de ' : ''}
                              {product.kind === 'area'
                                ? `R$ ${decimal(price, 4)}/cm²`
                                : brl(price)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Margem {decimal(margin, 1)}% · custo{' '}
                              {product.kind === 'area'
                                ? `R$ ${decimal(cost, 4)}/cm²`
                                : brl(cost)}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEdit(product)}
                              aria-label={`Editar ${product.name}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(product)}
                              className="text-red-500 hover:bg-red-50 hover:text-red-600"
                              aria-label={`Excluir ${product.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
          </Card>
        </div>
      </div>

      <ProductForm
        open={formOpen}
        product={editing}
        categories={categories}
        settings={settings ?? null}
        onClose={() => setFormOpen(false)}
      />

      <CategoryManager
        open={categoriesOpen}
        categories={categories}
        products={list}
        settings={settings ?? null}
        onClose={() => setCategoriesOpen(false)}
      />
    </div>
  )
}
