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
import { useConfirm } from '../lib/confirm'
import { brl, decimal, fold } from '../lib/format'
import {
  kindLabel,
  marginFromPrice,
  productCostPerBasis,
  productPieceArea,
  productPiecePrice,
  productSalePrice,
  unitLabel,
} from '../lib/pricing'
import { productHasVariants } from '../lib/variants'
import {
  allCategoryNames,
  brandNamesForCategory,
  hasUnbrandedInCategory,
  hasUncategorizedProducts,
  productsInCategoryAndBrand,
  splitCategoryPath,
  UNBRANDED_KEY,
} from '../lib/categories'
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
  area: 'bg-brand-100 text-brand-700 ring-brand-200',
  service: 'bg-violet-50 text-violet-700 ring-violet-200',
}

export default function ProductsPage() {
  const confirm = useConfirm()
  const settings = useDataQuery(getSettings, [])
  const products = useDataQuery(listProducts, [])
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<'all' | ProductKind>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState('')
  const [selectedBrand, setSelectedBrand] = useState('')

  const defaults = settings?.defaults ?? DEFAULT_DEFAULTS
  const categories = defaults.categories ?? []
  const list = useMemo(() => products ?? [], [products])
  const term = fold(search)

  const categoryNames = useMemo(
    () => allCategoryNames(categories, list),
    [categories, list],
  )
  const showUncategorized = useMemo(
    () => hasUncategorizedProducts(list),
    [list],
  )
  const brands = useMemo(() => {
    if (!selectedCategory || selectedCategory === UNBRANDED_KEY) return []
    return brandNamesForCategory(categories, selectedCategory, list)
  }, [categories, selectedCategory, list])
  const showUnbranded = useMemo(
    () =>
      Boolean(
        selectedCategory &&
          selectedCategory !== UNBRANDED_KEY &&
          brands.length > 0 &&
          hasUnbrandedInCategory(list, selectedCategory),
      ),
    [list, selectedCategory, brands.length],
  )

  const filtered = useMemo(() => {
    const byCategory = productsInCategoryAndBrand(
      list,
      selectedCategory,
      selectedBrand,
    )
    return byCategory.filter((product) => {
      if (kind !== 'all' && product.kind !== kind) return false
      if (!term) return true
      return (
        fold(product.name).includes(term) ||
        fold(product.category).includes(term)
      )
    })
  }, [list, selectedCategory, selectedBrand, kind, term])

  function selectCategory(category: string) {
    setSelectedCategory(category)
    setSelectedBrand('')
  }

  function countFor(category: string, brand = ''): number {
    return productsInCategoryAndBrand(list, category, brand).length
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
    const confirmed = await confirm({
      title: 'Excluir produto',
      message: `Excluir "${product.name}" do catálogo?\n\nOs orçamentos já criados não serão alterados.`,
    })
    if (!confirmed) return
    await deleteProduct(product.id)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Catálogo"
        subtitle={`${list.length} item(ns) · organizado por Categoria → Marca → Modelo`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setCategoriesOpen(true)}>
              <Layers className="h-4 w-4" />
              Gerenciar categorias
            </Button>
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              Novo produto
            </Button>
          </div>
        }
      />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por modelo, marca ou categoria…"
              className="pl-9"
            />
          </div>

          {categoryNames.length > 0 || showUncategorized ? (
            <Select
              value={selectedCategory}
              onChange={(event) => selectCategory(event.target.value)}
              aria-label="Filtrar por categoria"
              className={
                selectedCategory &&
                selectedCategory !== UNBRANDED_KEY &&
                brands.length > 0
                  ? 'sm:col-span-3'
                  : 'sm:col-span-4'
              }
            >
              <option value="">Todas categorias ({list.length})</option>
              {categoryNames.map((cat) => (
                <option key={cat} value={cat}>
                  {cat} ({countFor(cat)})
                </option>
              ))}
              {showUncategorized ? (
                <option value={UNBRANDED_KEY}>
                  Sem categoria ({countFor(UNBRANDED_KEY)})
                </option>
              ) : null}
            </Select>
          ) : null}

          {selectedCategory &&
          selectedCategory !== UNBRANDED_KEY &&
          brands.length > 0 ? (
            <Select
              value={selectedBrand}
              onChange={(event) => setSelectedBrand(event.target.value)}
              aria-label="Filtrar por marca"
              className="sm:col-span-2"
            >
              <option value="">
                Todas marcas ({countFor(selectedCategory)})
              </option>
              {brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand} ({countFor(selectedCategory, brand)})
                </option>
              ))}
              {showUnbranded ? (
                <option value={UNBRANDED_KEY}>
                  Sem marca ({countFor(selectedCategory, UNBRANDED_KEY)})
                </option>
              ) : null}
            </Select>
          ) : null}

          <Select
            value={kind}
            onChange={(event) =>
              setKind(event.target.value as 'all' | ProductKind)
            }
            aria-label="Filtrar por tipo"
            className={
              selectedCategory &&
              selectedCategory !== UNBRANDED_KEY &&
              brands.length > 0
                ? 'sm:col-span-2'
                : categoryNames.length > 0 || showUncategorized
                  ? 'sm:col-span-3'
                  : 'sm:col-span-7'
            }
          >
            <option value="all">Todos os tipos</option>
            <option value="unit">Unitário</option>
            <option value="area">Por área (cm²)</option>
            <option value="service">Serviço</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title={
              list.length === 0
                ? 'Catálogo vazio'
                : 'Nenhum produto encontrado'
            }
            description={
              list.length === 0
                ? 'Clique em "Novo produto" para cadastrar categoria, marca e modelo em um único passo.'
                : 'Tente outra busca, categoria ou marca.'
            }
            action={
              list.length === 0 ? (
                <Button size="sm" onClick={openNew}>
                  <Plus className="h-4 w-4" />
                  Cadastrar primeiro produto
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[740px] text-left text-sm">
                <thead>
                  <tr className="border-b border-brand-200 bg-brand-100 text-xs uppercase tracking-wide text-brand-700">
                    <th className="px-5 py-3 font-medium">Modelo / Produto</th>
                    <th className="px-5 py-3 font-medium">Categoria · Marca</th>
                    <th className="px-5 py-3 font-medium">Tipo</th>
                    <th className="px-5 py-3 text-right font-medium">Custo</th>
                    <th className="px-5 py-3 text-right font-medium">
                      Preço de venda
                    </th>
                    <th className="px-5 py-3 text-right font-medium">Margem</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-100/80">
                  {filtered.map((product) => {
                    const cost = productCostPerBasis(product)
                    const variantCount = productHasVariants(product)
                      ? product.variants.length
                      : 0
                    const price =
                      variantCount > 0
                        ? Math.min(...product.variants.map((item) => item.price))
                        : productSalePrice(product, defaults.taxPct)
                    const pieceArea = productPieceArea(product)
                    const piecePrice =
                      pieceArea > 0
                        ? productPiecePrice(product, defaults.taxPct)
                        : 0
                    const margin =
                      price > 0 && cost > 0 ? marginFromPrice(price, cost, 0) : 0
                    const parsed = splitCategoryPath(product.category)
                    return (
                      <tr
                        key={product.id}
                        className="odd:bg-white even:bg-brand-50/50 hover:bg-brand-100/60"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={cn(
                                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                product.kind === 'area'
                                  ? 'bg-brand-100 text-brand-700'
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
                                {!product.active ? (
                                  <span className="ml-2 text-xs font-normal text-slate-400">
                                    (inativo)
                                  </span>
                                ) : null}
                              </p>
                              {variantCount > 0 ? (
                                <p className="text-xs text-slate-500">
                                  {variantCount} variações de preço
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {parsed.root ? (
                            <span className="font-medium text-slate-800">
                              {parsed.root}
                              {parsed.brand ? (
                                <span className="font-normal text-slate-500">
                                  {' '}
                                  · {parsed.brand}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="text-slate-400">Sem categoria</span>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <Badge className={kindBadge[product.kind]}>
                            {kindLabel(product.kind)}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-right text-slate-600">
                          {cost > 0
                            ? product.kind === 'area'
                              ? `R$ ${decimal(cost, 4)}/cm²`
                              : brl(cost)
                            : '—'}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {product.kind === 'area' && pieceArea > 0 ? (
                            <>
                              <p className="font-semibold text-slate-900">
                                {variantCount > 0 ? 'a partir de ' : ''}
                                {brl(piecePrice)}
                              </p>
                              <p className="text-xs text-slate-500">
                                {decimal(pieceArea, 0)} cm² · R${' '}
                                {decimal(price, 4)}/cm²
                              </p>
                            </>
                          ) : (
                            <p className="font-semibold text-slate-900">
                              {variantCount > 0 ? 'a partir de ' : ''}
                              {product.kind === 'area'
                                ? `R$ ${decimal(price, 4)}/cm²`
                                : brl(price)}
                            </p>
                          )}
                          {product.kind === 'area' && pieceArea === 0 ? (
                            <p className="text-xs text-slate-500">
                              {brl(price * 10000)}/m²
                            </p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3 text-right text-slate-600">
                          {cost > 0 ? `${decimal(margin, 1)}%` : '—'}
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

            <div className="divide-y divide-brand-100/80 md:hidden">
              {filtered.map((product) => {
                const cost = productCostPerBasis(product)
                const variantCount = productHasVariants(product)
                  ? product.variants.length
                  : 0
                const price =
                  variantCount > 0
                    ? Math.min(...product.variants.map((item) => item.price))
                    : productSalePrice(product, defaults.taxPct)
                const pieceArea = productPieceArea(product)
                const piecePrice =
                  pieceArea > 0
                    ? productPiecePrice(product, defaults.taxPct)
                    : 0
                const parsed = splitCategoryPath(product.category)
                return (
                  <div key={product.id} className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                          product.kind === 'area'
                            ? 'bg-brand-100 text-brand-700'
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
                          <Badge className={kindBadge[product.kind]}>
                            {kindLabel(product.kind)}
                          </Badge>
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {parsed.root
                            ? `${parsed.root}${parsed.brand ? ` · ${parsed.brand}` : ''}`
                            : 'Sem categoria'}
                          {product.kind === 'service'
                            ? ` · ${unitLabel(product.basis)}`
                            : ''}
                          {variantCount > 0
                            ? ` · ${variantCount} variações`
                            : ''}
                        </p>
                        <div className="mt-1.5 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">
                              {variantCount > 0 ? 'a partir de ' : ''}
                              {product.kind === 'area' && pieceArea > 0
                                ? brl(piecePrice)
                                : product.kind === 'area'
                                  ? `R$ ${decimal(price, 4)}/cm²`
                                  : brl(price)}
                            </p>
                            {product.kind === 'area' && pieceArea > 0 ? (
                              <p className="text-[11px] text-slate-500">
                                {decimal(pieceArea, 0)} cm² · R${' '}
                                {decimal(price, 4)}/cm²
                              </p>
                            ) : cost > 0 ? (
                              <p className="text-[11px] text-slate-500">
                                Custo{' '}
                                {product.kind === 'area'
                                  ? `R$ ${decimal(cost, 4)}/cm²`
                                  : brl(cost)}
                              </p>
                            ) : null}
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

      <ProductForm
        open={formOpen}
        product={editing}
        categories={categories}
        products={list}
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
