import { useEffect, useRef, useState } from 'react'
import { Check, FolderTree, Pencil, Plus, Trash2, X } from 'lucide-react'
import { newId } from '../db/db'
import { nowIso } from '../lib/format'
import { saveProduct, saveSettings } from '../data/repo'
import type { Product, ProductCategory, Settings } from '../db/types'
import { categoryPathLabel } from '../lib/categories'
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
    const duplicated = items.some(
      (category) =>
        category.parentId === parentId &&
        category.name.toLowerCase() === name.toLowerCase(),
    )
    if (duplicated) {
      setError('Já existe uma categoria com esse nome neste nível.')
      return
    }
    const next = [...items, { id: newId(), name, parentId }]
    if (await persist(next)) {
      setAddingTo(null)
      setAddingName('')
      setNotice('Categoria adicionada.')
    }
  }

  async function renameCategory(node: ProductCategory) {
    const name = editingName.trim()
    if (!name) return
    const duplicated = items.some(
      (category) =>
        category.id !== node.id &&
        category.parentId === node.parentId &&
        category.name.toLowerCase() === name.toLowerCase(),
    )
    if (duplicated) {
      setError('Já existe uma categoria com esse nome neste nível.')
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
            : 'Categoria renomeada, mas os produtos não foram atualizados.',
        )
      }
    }

    setEditingId(null)
    setEditingName('')
    setNotice('Categoria renomeada.')
  }

  async function removeCategory(node: ProductCategory) {
    if (items.some((category) => category.parentId === node.id)) {
      setError('Exclua primeiro as subcategorias desta categoria.')
      return
    }
    const path = categoryPathLabel(items, node.id)
    const confirmed = window.confirm(
      `Excluir a categoria "${path}"?\n\nOs produtos ligados a ela passam para a categoria acima (ou ficam sem categoria).`,
    )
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
            : 'Categoria excluída, mas os produtos não foram atualizados.',
        )
      }
    }

    setEditingId(null)
    setNotice('Categoria excluída.')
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

  function inputRow(depth: number, parentId: string | null) {
    return (
      <div
        className="flex items-center gap-2 py-1.5"
        style={{ paddingLeft: depth * 18 + 8 }}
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
          placeholder="Nome da nova categoria"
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

  function renderNodes(parentId: string | null, depth: number) {
    return items
      .filter((category) => category.parentId === parentId)
      .map((node) => {
        const childCount = items.filter(
          (category) => category.parentId === node.id,
        ).length
        return (
          <div key={node.id}>
            <div
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50"
              style={{ marginLeft: depth * 18 }}
            >
              <FolderTree className="h-4 w-4 shrink-0 text-slate-400" />
              {editingId === node.id ? (
                <>
                  <Input
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void renameCategory(node)
                      }
                      if (event.key === 'Escape') setEditingId(null)
                    }}
                    className="h-9 flex-1"
                    autoFocus
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void renameCategory(node)}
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
                    <p className="truncate text-sm font-medium text-slate-800">
                      {node.name}
                    </p>
                    {childCount > 0 ? (
                      <p className="text-[11px] text-slate-400">
                        {childCount} marca(s) / subcategoria(s)
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => startAdd(node.id)}
                    aria-label={`Adicionar subcategoria em ${node.name}`}
                    title="Adicionar subcategoria"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => startRename(node)}
                    aria-label={`Renomear ${node.name}`}
                    title="Renomear"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeCategory(node)}
                    className="text-red-500 hover:bg-red-50 hover:text-red-600"
                    aria-label={`Excluir ${node.name}`}
                    title="Excluir"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>

            {addingTo === node.id ? inputRow(depth + 1, node.id) : null}
            {renderNodes(node.id, depth + 1)}
          </div>
        )
      })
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
      title="Categorias e marcas"
      description="Crie a categoria (ex.: Amplificador, TV). As marcas entram como subcategorias automaticamente ao cadastrar produtos."
      size="md"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-[11px] text-blue-800">
          <p>
            <strong>Categoria:</strong> Amplificador · <strong>Marca:</strong>{' '}
            Taramps · <strong>Modelo:</strong> 400x4
          </p>
          <p className="mt-1">
            Crie só a categoria aqui. Ao cadastrar um produto, informe a marca —
            ela aparece automaticamente como subcategoria e no menu do
            orçamento.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Categorias e marcas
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

        <div className="rounded-lg border border-slate-200 bg-white p-2">
          {addingTo === 'root' ? inputRow(0, null) : null}
          {roots.length === 0 && addingTo !== 'root' ? (
            <p className="px-2 py-6 text-center text-xs text-slate-500">
              Nenhuma categoria ainda. Clique em{' '}
              <strong>Nova categoria</strong> para começar.
            </p>
          ) : (
            renderNodes(null, 0)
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
        <p className="text-[11px] text-slate-500">
          As alterações são salvas automaticamente. Ao renomear uma categoria,
          os produtos ligados a ela também são atualizados.
        </p>
      </div>
    </Modal>
  )
}
