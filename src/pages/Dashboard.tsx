import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CircleDollarSign,
  Clock,
  FileText,
  Package,
  Plus,
  Settings as SettingsIcon,
  TrendingUp,
  Users,
} from 'lucide-react'
import { useDataQuery } from '../data/hooks'
import {
  countClients,
  countProducts,
  getSettings,
  listQuotes,
} from '../data/repo'
import { dataMode } from '../data/store'
import { brl, dateBR, monthKey } from '../lib/format'
import { quoteTotals } from '../lib/pricing'
import { STATUS_META, TYPE_META } from '../lib/labels'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
} from '../components/ui'

export default function Dashboard() {
  const settings = useDataQuery(getSettings, [])
  const quotes = useDataQuery(listQuotes, [])
  const productCount = useDataQuery(countProducts, [])
  const clientCount = useDataQuery(countClients, [])

  const [today] = useState(() => new Date())
  const taxPct = settings?.defaults.taxPct ?? 0
  const list = useMemo(() => quotes ?? [], [quotes])

  const metrics = useMemo(() => {
    const currentMonth = monthKey(today)
    const monthQuotes = list.filter(
      (quote) => monthKey(new Date(quote.createdAt)) === currentMonth,
    )
    const approved = monthQuotes.filter(
      (quote) => quote.status === 'approved' || quote.status === 'completed',
    )
    const approvedValue = approved.reduce(
      (sum, quote) => sum + quoteTotals(quote, taxPct).total,
      0,
    )
    const open = list.filter(
      (quote) => quote.status === 'draft' || quote.status === 'sent',
    )
    const openValue = open.reduce(
      (sum, quote) => sum + quoteTotals(quote, taxPct).total,
      0,
    )
    return {
      monthCount: monthQuotes.length,
      sentCount: monthQuotes.filter((quote) => quote.status === 'sent').length,
      approvedCount: approved.length,
      approvedValue,
      openCount: open.length,
      openValue,
      ticket: approved.length > 0 ? approvedValue / approved.length : 0,
    }
  }, [list, taxPct, today])

  const recent = list.slice(0, 6)
  const needsSetup =
    settings &&
    (settings.company.name === 'Minha Empresa' || (productCount ?? 0) === 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel"
        subtitle={today.toLocaleDateString('pt-BR', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })}
        actions={
          <Link to="/orcamentos/novo">
            <Button>
              <Plus className="h-4 w-4" />
              Novo orçamento
            </Button>
          </Link>
        }
      />

      {needsSetup ? (
        <Card className="border-brand-200 bg-brand-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-600">
                <SettingsIcon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-brand-900">
                  Primeiro, prepare a casa
                </p>
                <p className="mt-0.5 text-xs text-brand-700">
                  Cadastre os dados da empresa e os produtos/serviços que você
                  vende para os cálculos saírem certos.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link to="/config">
                <Button variant="secondary" size="sm">
                  Configurar empresa
                </Button>
              </Link>
              <Link to="/produtos">
                <Button size="sm">Cadastrar produto</Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Orçamentos no mês"
          value={metrics.monthCount}
          hint={`${metrics.sentCount} enviado(s) aguardando`}
          icon={<FileText className="h-4 w-4" />}
          tone="blue"
        />
        <StatCard
          label="Aprovado no mês"
          value={brl(metrics.approvedValue)}
          hint={`${metrics.approvedCount} orçamento(s)`}
          icon={<CircleDollarSign className="h-4 w-4" />}
          tone="emerald"
        />
        <StatCard
          label="Em aberto"
          value={metrics.openCount}
          hint={`Potencial de ${brl(metrics.openValue)}`}
          icon={<Clock className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Ticket médio"
          value={brl(metrics.ticket)}
          hint="Média dos aprovados no mês"
          icon={<TrendingUp className="h-4 w-4" />}
          tone="violet"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Orçamentos recentes"
            description="Últimos registros criados"
            action={
              <Link
                to="/orcamentos"
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800"
              >
                Ver todos <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          {recent.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="Nenhum orçamento ainda"
              description="Crie o primeiro orçamento para começar a acompanhar seus números."
              action={
                <Link to="/orcamentos/novo">
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    Criar orçamento
                  </Button>
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-brand-100/80">
              {recent.map((quote) => {
                const total = quoteTotals(quote, taxPct).total
                const status = STATUS_META[quote.status]
                return (
                  <li key={quote.id}>
                    <Link
                      to={`/orcamentos/${quote.id}`}
                      className="flex items-center gap-3 px-5 py-3 transition hover:bg-brand-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-900">
                            {quote.client.name}
                          </p>
                          <Badge className={status.badge}>{status.label}</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {quote.number} · {TYPE_META[quote.type].short} ·{' '}
                          {dateBR(quote.createdAt)}
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {brl(total)}
                      </p>
                      <ArrowRight className="h-4 w-4 text-slate-300" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Atalhos" />
            <div className="space-y-2 p-4">
              <QuickLink
                to="/orcamentos/novo"
                icon={<Plus className="h-4 w-4" />}
                label="Novo orçamento"
                hint="Cliente, veículo e itens"
              />
              <QuickLink
                to="/produtos"
                icon={<Package className="h-4 w-4" />}
                label="Catálogo"
                hint={`${productCount ?? 0} item(ns) cadastrado(s)`}
              />
              <QuickLink
                to="/clientes"
                icon={<Users className="h-4 w-4" />}
                label="Clientes"
                hint={`${clientCount ?? 0} cliente(s)`}
              />
              <QuickLink
                to="/config"
                icon={<SettingsIcon className="h-4 w-4" />}
                label="Configurações e backup"
                hint="Empresa, padrões e arquivo"
              />
            </div>
          </Card>

          <Card className="bg-slate-900 p-5 text-white">
            <p className="text-sm font-semibold">
              {dataMode === 'cloud'
                ? 'Seus dados estão na nuvem'
                : 'Seus dados são locais'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {dataMode === 'cloud'
                ? 'Tudo fica salvo na sua conta e pode ser acessado de outro computador. Exporte um backup de vez em quando por segurança.'
                : 'Tudo fica salvo neste navegador. Exporte um backup de vez em quando para não perder o histórico.'}
            </p>
            <Link to="/config" className="mt-3 inline-block">
              <Button variant="secondary" size="sm">
                Fazer backup
              </Button>
            </Link>
          </Card>
        </div>
      </div>
    </div>
  )
}

function QuickLink({
  to,
  icon,
  label,
  hint,
}: {
  to: string
  icon: ReactNode
  label: string
  hint: string
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 transition hover:border-brand-200 hover:bg-brand-50/50"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="block truncate text-xs text-slate-500">{hint}</span>
      </span>
      <ArrowRight className="h-4 w-4 text-slate-300" />
    </Link>
  )
}
