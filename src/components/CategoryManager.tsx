import { useEffect, useRef, useState } from 'react'
import { Check, Folder, Pencil, Plus, Tag, Trash2, X } from 'lucide-react'
import { newId } from '../db/db'
import { nowIso } from '../lib/format'
import { saveProduct, saveSettings } from '../data/repo'
import type { Product, ProductCategory, Settings } from '../db/types'
import { categoryPathLabel } from '../lib/categories'
import { useConfirm } from '../lib/confirm'
import { Button, Input, Modal } from './ui'

interface CategoryManagerProps {
  open: boolean
  categories: ProductCategory[]
  products: Product[]
  settings: Settings | null
  onClose: () => void
}

export function CategoryManager({
  open,
  categories,
  products,
  settings,
  onClose,
}: CategoryManagerProps) {
  const confirm = useConfirm()
  const [items, setItems] = useState<ProductCategory[]>(categories)
  const [productList, setProductList] = useState<Product[]>(products)
  const [addingTo, setAddingTo] = useState<string | 'root' | null>(null)
  const [addingName, setAddingName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const wasOpen = useRef(false)

  useEffect(() => {
    if (!open) {
      wasOpen.current = false
      return
    }
    setItems(categories)
    setProductList(products)
    if (wasOpen.current) return

    wasOpen.current = true
    setAddingTo(null)
    setAddingName('')
    setEditingId(null)
    setEditingName('')
    setError('')
    setNotice('')
  }, [open, categories, products])

  async function persist(next: ProductCategory[]): Promise<boolean> {
    if (!settings) {
      setError('Configurações ainda não carregaram.')
      return false
    }
    setSaving(true)
    setError('')
    try {
      await saveSettings({
        ...settings,
        defaults: { ...settings.defaults, categories: next },
        updatedAt: nowIso(),
      })
      setItems(next)
      return true
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Não foi possível salvar.',
      )
      return false
    } finally {
      setSaving(false)
    }
  }

  async function addCategory(parentId: string | null) {
    const name = addingName.trim()
    if (!name) return
    if (name.includes('>')) {
      setError('Não use ">" no nome.')
      return
    }
    const duplicated = items.some(
      (category) =>
        category.parentId === parentId &&
        category.name.toLowerCase() === name.toLowerCase(),
    )
    if (duplicated) {
      setError(
        parentId
          ? 'Já existe essa marca dentro desta categoria.'
          : 'Já existe uma categoria com esse nome.',
      )
      return
    }
    const next = [...items, { id: newId(), name, parentId }]
    if (await persist(next)) {
      setAddingTo(null)
      setAddingName('')
      setNotice(parentId ? 'Marca adicionada.' : 'Categoria adicionada.')
    }
  }

  async function renameCategory(node: ProductCategory) {
    const name = editingName.trim()
    if (!name) return
    if (name.includes('>')) {
      setError('Não use ">" no nome.')
      return
    }
    const duplicated = items.some(
      (category) =>
        category.id !== node.id &&
        category.parentId === node.parentId &&
        category.name.toLowerCase() === name.toLowerCase(),
    )
    if (duplicated) {
      setError('Já existe um item com esse nome neste nível.')
      return
    }
    const oldPath = categoryPathLabel(items, node.id)
    const next = items.map((category) =>
      category.id === node.id ? { ...category, name } : category,
    )
    const newPath = categoryPathLabel(next, node.id)
    if (!(await persist(next))) return

    if (oldPath && newPath && oldPath !== newPath) {
      const affected = productList.filter(
        (product) =>
          product.category === oldPath ||
          product.category.startsWith(`${oldPath} > `),
      )
      const updated = productList.map((product) => {
        if (
          product.category !== oldPath &&
          !product.category.startsWith(`${oldPath} > `)
        ) {
          return product
        }
        return {
          ...product,
          category: `${newPath}${product.category.slice(oldPath.length)}`,
          updatedAt: nowIso(),
        }
      })
      setProductList(updated)
      try {
        for (const product of affected) {
          const replacement = updated.find((item) => item.id === product.id)
          if (replacement) await saveProduct(replacement)
        }
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Nome alterado, mas alguns produtos não foram atualizados.',
        )
      }
    }

    setEditingId(null)
    setEditingName('')
    setNotice(node.parentId ? 'Marca renomeada.' : 'Categoria renomeada.')
  }

  async function removeCategory(node: ProductCategory) {
    if (items.some((category) => category.parentId === node.id)) {
      setError('Exclua primeiro as marcas desta categoria.')
      return
    }
    const path = categoryPathLabel(items, node.id)
    const confirmed = await confirm({
      title: node.parentId ? 'Excluir marca' : 'Excluir categoria',
      message: `Excluir "${path}"?\n\nOs produtos ligados a ela continuam salvos (sem essa marca/categoria).`,
    })
    if (!confirmed) return

    const next = items.filter((category) => category.id !== node.id)
    if (!(await persist(next))) return

    const parentPath = node.parentId
      ? categoryPathLabel(items, node.parentId)
      : ''
    const affected = productList.filter(
      (product) => product.category === path,
    )
    if (affected.length > 0) {
      const updated = productList.map((product) =>
        product.category === path
          ? { ...product, category: parentPath, updatedAt: nowIso() }
          : product,
      )
      setProductList(updated)
      try {
        for (const product of affected) {
          const replacement = updated.find((item) => item.id === product.id)
          if (replacement) await saveProduct(replacement)
        }
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Item excluído, mas os produtos não foram atualizados.',
        )
      }
    }

    setEditingId(null)
    setNotice(node.parentId ? 'Marca excluída.' : 'Categoria excluída.')
  }

  function startRename(node: ProductCategory) {
    setEditingId(node.id)
    setEditingName(node.name)
    setAddingTo(null)
    setError('')
  }

  function startAdd(parentId: string | null) {
    setAddingTo(parentId ?? 'root')
    setAddingName('')
    setEditingId(null)
    setError('')
  }

  function inputRow(parentId: string | null) {
    return (
      <div
        className="flex items-center gap-2 py-1.5"
        style={{ paddingLeft: parentId ? 24 : 8 }}
      >
        <Input
          value={addingName}
          onChange={(event) => setAddingName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void addCategory(parentId)
            }
            if (event.key === 'Escape') setAddingTo(null)
          }}
          placeholder={parentId ? 'Nome da marca (ex.: LG)' : 'Nome da categoria (ex.: Televisão)'}
          autoFocus
          className="h-9 flex-1"
        />
        <Button
          type="button"
          size="sm"
          onClick={() => void addCategory(parentId)}
          disabled={saving || !addingName.trim()}
        >
          <Check className="h-3.5 w-3.5" />
          Adicionar
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setAddingTo(null)}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    )
  }

  const roots = items.filter(
    (category) =>
      !category.parentId ||
      !items.some((item) => item.id === category.parentId),
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Organizar categorias e marcas"
      description="Você também pode criar direto ao cadastrar um produto. Use esta tela para renomear ou limpar."
      size="md"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Categorias → Marcas
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => startAdd(null)}
            disabled={saving}
          >
            <Plus className="h-3.5 w-3.5" />
            Nova categoria
          </Button>
        </div>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white p-2">
          {addingTo === 'root' ? inputRow(null) : null}
          {roots.length === 0 && addingTo !== 'root' ? (
            <p className="px-2 py-6 text-center text-xs text-slate-500">
              Nenhuma categoria ainda. Elas aparecem aqui automaticamente ao
              cadastrar produtos, ou clique em <strong>Nova categoria</strong>.
            </p>
          ) : (
            roots.map((root) => {
              const brands = items.filter((item) => item.parentId === root.id)
              return (
                <div key={root.id} className="py-1.5">
                  <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <Folder className="h-4 w-4 shrink-0 text-brand-600" />
                    {editingId === root.id ? (
                      <>
                        <Input
                          value={editingName}
                          onChange={(event) => setEditingName(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              void renameCategory(root)
                            }
                            if (event.key === 'Escape') setEditingId(null)
                          }}
                          className="h-9 flex-1"
                          autoFocus
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void renameCategory(root)}
                          disabled={saving || !editingName.trim()}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingId(null)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {root.name}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => startAdd(root.id)}
                          title="Adicionar marca"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Marca
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => startRename(root)}
                          aria-label={`Renomear ${root.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void removeCategory(root)}
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Excluir ${root.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>

                  {addingTo === root.id ? inputRow(root.id) : null}

                  {brands.length > 0 ? (
                    <div className="mt-1 space-y-0.5 pl-6">
                      {brands.map((brand) => (
                        <div
                          key={brand.id}
                          className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50"
                        >
                          <Tag className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          {editingId === brand.id ? (
                            <>
                              <Input
                                value={editingName}
                                onChange={(event) =>
                                  setEditingName(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    void renameCategory(brand)
                                  }
                                  if (event.key === 'Escape') setEditingId(null)
                                }}
                                className="h-8 flex-1"
                                autoFocus
                              />
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => void renameCategory(brand)}
                                disabled={saving || !editingName.trim()}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingId(null)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">
                                {brand.name}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => startRename(brand)}
                                aria-label={`Renomear ${brand.name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => void removeCategory(brand)}
                                className="text-red-500 hover:bg-red-50 hover:text-red-600"
                                aria-label={`Excluir ${brand.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>

        {notice ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
