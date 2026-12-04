import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom'
import {
  Calculator,
  Cloud,
  FileText,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { CompanyLogo } from './CompanyLogo'
import { cn } from './ui'
import { useDataQuery } from '../data/hooks'
import { getSettings } from '../data/repo'
import { updateAppNow, usePwaState } from '../lib/pwa'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  end?: boolean
}

const navItems: NavItem[] = [
  { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/orcamentos', label: 'Orçamentos', icon: FileText },
  { to: '/produtos', label: 'Produtos', icon: Package },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/config', label: 'Configurações', icon: SettingsIcon },
]

/** Destinos principais da barra inferior (o botão + fica no centro e Mais abre o menu completo). */
const bottomItems: NavItem[] = [
  { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/orcamentos', label: 'Orçamentos', icon: FileText },
  { to: '/produtos', label: 'Produtos', icon: Package },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
        <Calculator className="h-5 w-5" />
      </span>
      <div className="leading-tight">
        <p
          className={cn(
            'text-sm font-semibold',
            compact ? 'text-slate-900' : 'text-white',
          )}
        >
          Orçamentos
        </p>
        {!compact ? (
          <p className="text-[11px] text-slate-400">gestão de vendas</p>
        ) : null}
      </div>
    </div>
  )
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { isOwner } = useAuth()
  const items = isOwner
    ? [
        ...navItems,
        { to: '/admin/usuarios', label: 'Usuários', icon: ShieldCheck },
      ]
    : navItems

  return (
    <nav className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition',
                isActive
                  ? 'bg-brand-600/60 text-white'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white',
              )
            }
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

function BottomLink({ to, label, icon: Icon, end }: NavItem) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[11px] font-medium transition',
          isActive ? 'text-brand-700' : 'text-slate-500',
        )
      }
    >
      <Icon className="h-5 w-5" />
      <span>{label}</span>
    </NavLink>
  )
}

export default function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigationType = useNavigationType()
  const { configured, profile, isOwner, signOut } = useAuth()
  const { updateAvailable, updating } = usePwaState()
  const settings = useDataQuery(getSettings, [])
  const companyName =
    settings?.company.name ?? profile?.company_name ?? 'Minha Empresa'
  const companyLogo = settings?.company.logo ?? null
  const hideBottomNav =
    location.pathname.startsWith('/orcamentos/novo') ||
    location.pathname.endsWith('/editar')
  const moreActive =
    location.pathname.startsWith('/clientes') ||
    location.pathname.startsWith('/config') ||
    location.pathname.startsWith('/admin')

  useEffect(() => {
    if (navigationType !== 'POP') {
      window.scrollTo({ top: 0 })
    }
  }, [location.pathname, navigationType])

  useEffect(() => {
    if (!mobileOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [mobileOpen])

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-brand-950 px-4 py-5 lg:flex">
        <div className="px-2">
          <Brand />
        </div>
        <NavLink
          to="/orcamentos/novo"
          className="mt-6 flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-brand-500"
        >
          <Plus className="h-4 w-4" />
          Novo orçamento
        </NavLink>
        <div className="mt-6 flex-1">
          <NavList />
        </div>
        <div className="space-y-2.5 rounded-xl bg-white/5 p-3">
          <div>
            <div className="flex items-center gap-2">
              <CompanyLogo
                logo={companyLogo}
                name={companyName}
                className="h-6 max-w-12 shrink-0 rounded bg-white p-0.5"
              />
              <p className="truncate text-xs font-medium text-slate-300">
                {companyName}
              </p>
            </div>
            {configured && profile?.email ? (
              <p className="truncate text-[11px] text-slate-500">
                {profile.email}
              </p>
            ) : null}
          </div>
          {configured ? (
            <>
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Cloud className="h-3 w-3" />
                {isOwner
                  ? 'Administrador · dados na nuvem'
                  : 'Dados sincronizados na nuvem'}
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-white/5 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair
              </button>
            </>
          ) : (
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <HardDrive className="mt-0.5 h-3 w-3 shrink-0" />
              Dados salvos neste navegador. Faça backup em Configurações.
            </p>
          )}
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-brand-100 bg-white/90 px-4 backdrop-blur lg:hidden">
        <Brand compact />
        <div className="flex items-center gap-2">
          <span className="max-w-36 truncate text-xs font-medium text-slate-500">
            {companyName}
          </span>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition hover:bg-brand-50"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
            Menu
          </button>
        </div>
      </header>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-brand-950 px-4 py-5 shadow-2xl">
            <div className="flex items-center justify-between px-2">
              <Brand />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-6 flex-1">
              <NavList onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="space-y-2 px-3">
              {configured ? (
                <>
                  <div className="flex items-center gap-2">
                    <CompanyLogo
                      logo={companyLogo}
                      name={companyName}
                      className="h-5 max-w-10 shrink-0 rounded bg-white p-0.5"
                    />
                    <p className="truncate text-[11px] font-medium text-slate-300">
                      {companyName}
                    </p>
                  </div>
                  {profile?.email ? (
                    <p className="truncate text-[11px] text-slate-500">
                      {profile.email}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 transition hover:text-white"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sair
                  </button>
                </>
              ) : (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Dados salvos neste navegador. Faça backup em Configurações.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <main className="with-mobile-nav mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:pb-10">
          {updateAvailable ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 shadow-sm">
              <div className="flex items-center gap-2 font-medium">
                <RefreshCw
                  className={cn(
                    'h-4 w-4 shrink-0 text-emerald-600',
                    updating && 'animate-spin',
                  )}
                />
                <span>Nova versão do aplicativo disponível!</span>
              </div>
              <button
                type="button"
                disabled={updating}
                onClick={() => void updateAppNow()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {updating ? 'Atualizando…' : 'Atualizar agora'}
              </button>
            </div>
          ) : null}
          {!configured ? (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Modo local.</strong> O login e a nuvem ainda não estão
                configurados — veja o README para conectar o Supabase. Os dados
                continuam salvos neste navegador.
              </span>
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>

      {hideBottomNav ? null : (
        <nav
          aria-label="Navegação principal"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-brand-100 bg-white/95 shadow-[0_-4px_20px_rgba(11,61,117,0.08)] backdrop-blur lg:hidden"
        >
          <div className="safe-bottom mx-auto grid max-w-lg grid-cols-5 items-end px-2">
            <BottomLink {...bottomItems[0]} />
            <BottomLink {...bottomItems[1]} />
            <div className="flex justify-center">
              <NavLink
                to="/orcamentos/novo"
                aria-label="Novo orçamento"
                className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg ring-4 ring-white transition active:scale-95"
              >
                <Plus className="h-6 w-6" />
              </NavLink>
            </div>
            <BottomLink {...bottomItems[2]} />
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className={cn(
                'flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[11px] font-medium transition',
                moreActive || mobileOpen ? 'text-brand-700' : 'text-slate-500',
              )}
              aria-label="Mais opções"
            >
              <Menu className="h-5 w-5" />
              <span>Mais</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}
