import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { newId } from '../db/db'
import { useDataQuery } from '../data/hooks'
import {
  deleteClient,
  getSettings,
  listClients,
  listQuotes,
  saveClient,
} from '../data/repo'
import type { Client, Quote } from '../db/types'
import { useConfirm } from '../lib/confirm'
import {
  brl,
  dateBR,
  fold,
  formatCnpjCpf,
  formatPhone,
  nowIso,
  onlyDigits,
} from '../lib/format'
import { quoteTotals } from '../lib/pricing'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Textarea,
} from '../components/ui'

interface ClientDraft {
  name: string
  phone: string
  document: string
  email: string
  address: string
}

const emptyDraft: ClientDraft = {
  name: '',
  phone: '',
  document: '',
  email: '',
  address: '',
}

export default function ClientsPage() {
  const confirm = useConfirm()
  const clients = useDataQuery(listClients, [])
  const quotes = useDataQuery(listQuotes, [])
  const settings = useDataQuery(getSettings, [])
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Client | null>(null)
  const [draft, setDraft] = useState<ClientDraft>(emptyDraft)
  const [error, setError] = useState('')

  const taxPct = settings?.defaults.taxPct ?? 0
  const term = fold(search)

  const stats = useMemo(() => {
    const map = new Map<
      string,
      { count: number; approvedValue: number; last: string | null }
    >()
    const clientList = clients ?? []
    for (const client of clientList) {
      const matches = (quotes ?? []).filter(
        (quote: Quote) =>
          quote.clientId === client.id ||
          (client.phone !== '' && quote.client.phone === client.phone),
      )
      const approved = matches.filter(
        (quote) => quote.status === 'approved' || quote.status === 'completed',
      )
      const last = matches.reduce<string | null>((current, quote) => {
        if (!current) return quote.createdAt
        return quote.createdAt > current ? quote.createdAt : current
      }, null)
      map.set(client.id, {
        count: matches.length,
        approvedValue: approved.reduce(
          (sum, quote) => sum + quoteTotals(quote, taxPct).total,
          0,
        ),
        last,
      })
    }
    return map
  }, [clients, quotes, taxPct])

  const filtered = useMemo(
    () =>
      (clients ?? []).filter((client) => {
        if (!term) return true
        return (
          fold(client.name).includes(term) ||
          fold(client.phone).includes(term) ||
          fold(client.document).includes(term)
        )
      }),
    [clients, term],
  )

  function openNew() {
    setEditing(null)
    setDraft(emptyDraft)
    setError('')
    setModalOpen(true)
  }

  function openEdit(client: Client) {
    setEditing(client)
    setDraft({
      name: client.name,
      phone: client.phone,
      document: client.document,
      email: client.email,
      address: client.address,
    })
    setError('')
    setModalOpen(true)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!draft.name.trim()) {
      setError('Informe o nome do cliente.')
      return
    }
    const now = nowIso()
    const data = {
      name: draft.name.trim(),
      phone: onlyDigits(draft.phone),
      document: draft.document.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
      updatedAt: now,
    }
    if (editing) {
      await saveClient({ ...editing, ...data })
    } else {
      await saveClient({ id: newId(), ...data, createdAt: now })
    }
    setModalOpen(false)
  }

  async function handleDelete(client: Client) {
    const confirmed = await confirm({
      title: 'Excluir cliente',
      message: `Excluir o cliente "${client.name}"?\n\nOs orçamentos dele continuam salvos com os dados do momento.`,
    })
    if (!confirmed) return
    await deleteClient(client.id)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        subtitle={`${clients?.length ?? 0} cliente(s) · criados automaticamente ao salvar orçamentos`}
        actions={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" />
            Novo cliente
          </Button>
        }
      />

      <Card className="p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nome, telefone ou documento…"
            className="pl-9"
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title={
              (clients?.length ?? 0) === 0
                ? 'Nenhum cliente ainda'
                : 'Nenhum cliente encontrado'
            }
            description={
              (clients?.length ?? 0) === 0
                ? 'Os clientes são salvos automaticamente quando você cria um orçamento. Você também pode cadastrar um agora.'
                : 'Tente outro termo de busca.'
            }
            action={
              (clients?.length ?? 0) === 0 ? (
                <Button size="sm" onClick={openNew}>
                  <Plus className="h-4 w-4" />
                  Cadastrar cliente
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-brand-200 bg-brand-100 text-xs uppercase tracking-wide text-brand-700">
                  <th className="px-5 py-3 font-medium">Cliente</th>
                  <th className="px-5 py-3 font-medium">Telefone</th>
                  <th className="px-5 py-3 text-center font-medium">
                    Orçamentos
                  </th>
                  <th className="px-5 py-3 text-right font-medium">
                    Aprovado
                  </th>
                  <th className="px-5 py-3 font-medium">Último</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100/80">
                {filtered.map((client) => {
                  const info = stats.get(client.id) ?? {
                    count: 0,
                    approvedValue: 0,
                    last: null,
                  }
                  return (
                    <tr
                      key={client.id}
                      className="odd:bg-white even:bg-brand-50/50 hover:bg-brand-100/60"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {client.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {client.document
                            ? formatCnpjCpf(client.document)
                            : client.email || 'Sem documento'}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {client.phone ? formatPhone(client.phone) : '—'}
                      </td>
                      <td className="px-5 py-3 text-center">
                        {info.count > 0 ? (
                          <Badge className="bg-slate-100 text-slate-600 ring-slate-200">
                            {info.count}
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-slate-700">
                        {brl(info.approvedValue)}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {info.last ? dateBR(info.last) : '—'}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1">
                          <Link
                            to={`/orcamentos?busca=${encodeURIComponent(client.name)}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-brand-600 hover:bg-brand-50"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Orçamentos
                          </Link>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(client)}
                            aria-label={`Editar ${client.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(client)}
                            className="text-red-500 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Excluir ${client.name}`}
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
              {filtered.map((client) => {
                const info = stats.get(client.id) ?? {
                  count: 0,
                  approvedValue: 0,
                  last: null,
                }
                return (
                  <div key={client.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {client.name}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {client.document
                            ? formatCnpjCpf(client.document)
                            : client.email || 'Sem documento'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {client.phone
                            ? formatPhone(client.phone)
                            : 'Sem telefone'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold text-slate-900">
                          {brl(info.approvedValue)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {info.count} orçamento(s)
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-slate-400">
                        {info.last ? `Último: ${dateBR(info.last)}` : 'Sem orçamentos'}
                      </span>
                      <div className="flex shrink-0 gap-1">
                        <Link
                          to={`/orcamentos?busca=${encodeURIComponent(client.name)}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-brand-600 hover:bg-brand-50 sm:h-8"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Orçamentos
                        </Link>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(client)}
                          aria-label={`Editar ${client.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(client)}
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Excluir ${client.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar cliente' : 'Novo cliente'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="client-form">
              Salvar cliente
            </Button>
          </>
        }
      >
        <form id="client-form" onSubmit={handleSubmit} className="space-y-4">
          <Field label="Nome" required>
            <Input
              value={draft.name}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
              placeholder="Nome ou razão social"
              autoFocus
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefone / WhatsApp">
              <Input
                value={formatPhone(draft.phone)}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    phone: onlyDigits(event.target.value),
                  }))
                }
                placeholder="(11) 99999-9999"
                inputMode="tel"
              />
            </Field>
            <Field label="CPF / CNPJ">
              <Input
                value={draft.document}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    document: event.target.value,
                  }))
                }
                onBlur={() =>
                  setDraft((current) => ({
                    ...current,
                    document: formatCnpjCpf(current.document),
                  }))
                }
                placeholder="Opcional"
              />
            </Field>
          </div>
          <Field label="E-mail">
            <Input
              type="email"
              value={draft.email}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  email: event.target.value,
                }))
              }
              placeholder="Opcional"
            />
          </Field>
          <Field label="Endereço">
            <Textarea
              value={draft.address}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  address: event.target.value,
                }))
              }
              placeholder="Opcional"
            />
          </Field>
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
        </form>
      </Modal>
    </div>
  )
}
