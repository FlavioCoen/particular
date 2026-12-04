import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  FileText,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useDataQuery } from '../data/hooks'
import { getSettings, listQuotes } from '../data/repo'
import type { QuoteStatus, QuoteType } from '../db/types'
import { brl, dateBR, fold, isExpired, onlyDigits } from '../lib/format'
import { quoteTotals } from '../lib/pricing'
import {
  QUOTE_STATUSES,
  STATUS_META,
  TYPE_META,
} from '../lib/labels'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
} from '../components/ui'

export default function QuotesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(() => searchParams.get('busca') ?? '')
  const [status, setStatus] = useState<'all' | QuoteStatus>('all')
  const [type, setType] = useState<'all' | QuoteType>('all')

  const settings = useDataQuery(getSettings, [])
  const quotes = useDataQuery(listQuotes, [])

  const paramSearch = searchParams.get('busca') ?? ''
  const [prevParamSearch, setPrevParamSearch] = useState(paramSearch)
  if (paramSearch !== prevParamSearch) {
    setPrevParamSearch(paramSearch)
    if (paramSearch) setSearch(paramSearch)
  }

  const taxPct = settings?.defaults.taxPct ?? 0

  const filtered = useMemo(() => {
    const term = fold(search)
    const digits = onlyDigits(search)
    return (quotes ?? []).filter((quote) => {
      if (status !== 'all' && quote.status !== status) return false
      if (type !== 'all' && quote.type !== type) return false
      if (!term) return true
      const haystack = [
        quote.number,
        quote.client.name,
        quote.client.phone,
        quote.vehicle?.plate ?? '',
        quote.vehicle?.model ?? '',
        quote.vehicle?.brand ?? '',
      ]
      if (haystack.some((value) => fold(value).includes(term))) return true
      if (digits.length >= 3 && onlyDigits(quote.client.phone).includes(digits)) {
        return true
      }
      return false
    })
  }, [quotes, search, status, type])

  const hasFilters = search !== '' || status !== 'all' || type !== 'all'
  const totalValue = filtered.reduce(
    (sum, quote) => sum + quoteTotals(quote, taxPct).total,
    0,
  )

  function clearFilters() {
    setSearch('')
    setStatus('all')
    setType('all')
    setSearchParams({})
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orçamentos"
        subtitle={`${filtered.length} registro(s) · ${brl(totalValue)} em valor`}
        actions={
          <Link to="/orcamentos/novo">
            <Button>
              <Plus className="h-4 w-4" />
              Novo orçamento
            </Button>
          </Link>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por cliente, telefone, placa ou número…"
              className="pl-9"
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="hidden h-4 w-4 text-slate-400 sm:block" />
              <Select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as 'all' | QuoteStatus)
                }
                aria-label="Filtrar por status"
              >
                <option value="all">Todos os status</option>
                {QUOTE_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {STATUS_META[value].label}
                  </option>
                ))}
              </Select>
            </div>
            <Select
              value={type}
              onChange={(event) =>
                setType(event.target.value as 'all' | QuoteType)
              }
              aria-label="Filtrar por tipo"
            >
              <option value="all">Todos os tipos</option>
              <option value="counter">Venda direta</option>
              <option value="service">Instalação / serviço</option>
            </Select>
            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-4 w-4" />
                Limpar
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" />}
            title={hasFilters ? 'Nenhum resultado' : 'Nenhum orçamento ainda'}
            description={
              hasFilters
                ? 'Tente outro termo ou limpe os filtros.'
                : 'Crie um orçamento para cliente, com veículo ou venda direta.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              ) : (
                <Link to="/orcamentos/novo">
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    Criar orçamento
                  </Button>
                </Link>
              )
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-brand-200 bg-brand-100 text-xs uppercase tracking-wide text-brand-700">
                  <th className="px-5 py-3 font-medium">Número</th>
                  <th className="px-5 py-3 font-medium">Cliente</th>
                  <th className="px-5 py-3 font-medium">Tipo</th>
                  <th className="px-5 py-3 font-medium">Data</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100/80">
                {filtered.map((quote) => {
                  const totals = quoteTotals(quote, taxPct)
                  const meta = STATUS_META[quote.status]
                  const expired =
                    (quote.status === 'draft' || quote.status === 'sent') &&
                    isExpired(quote.createdAt, quote.validityDays)
                  return (
                    <tr
                      key={quote.id}
                      onClick={() => navigate(`/orcamentos/${quote.id}`)}
                      className="cursor-pointer transition odd:bg-white even:bg-brand-50/50 hover:bg-brand-100/60"
                    >
                      <td className="px-5 py-3 align-top">
                        <p className="font-medium text-slate-900">
                          {quote.number}
                        </p>
                        <p className="text-xs text-slate-500">
                          {expired ? (
                            <span className="text-red-600">Vencido</span>
                          ) : (
                            `Val. ${dateBR(
                              new Date(
                                new Date(quote.createdAt).getTime() +
                                  quote.validityDays * 86400000,
                              ),
                            )}`
                          )}
                        </p>
                      </td>
                      <td className="px-5 py-3 align-top">
                        <p className="font-medium text-slate-800">
                          {quote.client.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {quote.vehicle
                            ? `${quote.vehicle.brand} ${quote.vehicle.model} · ${quote.vehicle.plate}`
                            : quote.client.phone || '—'}
                        </p>
                      </td>
                      <td className="px-5 py-3 align-top">
                        <Badge className="bg-slate-100 text-slate-600 ring-slate-200">
                          {TYPE_META[quote.type].short}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 align-top text-slate-600">
                        {dateBR(quote.createdAt)}
                      </td>
                      <td className="px-5 py-3 align-top text-right font-semibold text-slate-900">
                        {brl(totals.total)}
                      </td>
                      <td className="px-5 py-3 align-top">
                        <Badge className={meta.badge}>{meta.label}</Badge>
                      </td>
                      <td className="px-5 py-3 align-top text-right">
                        <ArrowRight className="ml-auto h-4 w-4 text-slate-300" />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

            <div className="divide-y divide-brand-100/80 md:hidden">
              {filtered.map((quote) => {
                const totals = quoteTotals(quote, taxPct)
                const meta = STATUS_META[quote.status]
                const expired =
                  (quote.status === 'draft' || quote.status === 'sent') &&
                  isExpired(quote.createdAt, quote.validityDays)
                const validity = dateBR(
                  new Date(
                    new Date(quote.createdAt).getTime() +
                      quote.validityDays * 86400000,
                  ),
                )
                return (
                  <Link
                    key={quote.id}
                    to={`/orcamentos/${quote.id}`}
                    className="block px-4 py-3.5 transition active:bg-brand-50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {quote.client.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {quote.number} · {TYPE_META[quote.type].short} ·{' '}
                          {dateBR(quote.createdAt)}
                        </p>
                      </div>
                      <Badge className={meta.badge}>{meta.label}</Badge>
                    </div>
                    <div className="mt-2 flex items-end justify-between gap-3">
                      <p className="truncate text-xs text-slate-500">
                        {expired ? (
                          <span className="text-red-600">Vencido</span>
                        ) : (
                          `Val. ${validity}`
                        )}
                        {quote.vehicle
                          ? ` · ${quote.vehicle.brand} ${quote.vehicle.model}`.trimEnd()
                          : quote.client.phone
                            ? ` · ${quote.client.phone}`
                            : ''}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-base font-semibold text-slate-900">
                          {brl(totals.total)}
                        </span>
                        <ArrowRight className="h-4 w-4 text-slate-300" />
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
