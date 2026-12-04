import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import { Calculator, FileQuestion, Loader2 } from 'lucide-react'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { ConfirmProvider } from './components/ConfirmProvider'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import QuotesPage from './pages/QuotesPage'
import QuoteEditorPage from './pages/QuoteEditor'
import QuoteView from './pages/QuoteView'
import PrintQuote from './pages/PrintQuote'
import ProductsPage from './pages/ProductsPage'
import ClientsPage from './pages/ClientsPage'
import SettingsPage from './pages/SettingsPage'
import AuthPage from './pages/AuthPage'
import PendingPage from './pages/PendingPage'
import AdminUsersPage from './pages/AdminUsersPage'
import { Button } from './components/ui'

function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <FileQuestion className="h-5 w-5" />
      </div>
      <p className="text-base font-semibold text-slate-900">
        Página não encontrada
      </p>
      <p className="mt-1 text-sm text-slate-500">
        O endereço não existe ou foi movido.
      </p>
      <Link to="/" className="mt-4">
        <Button variant="secondary">Voltar ao painel</Button>
      </Link>
    </div>
  )
}

function AppRoutes() {
  const { isOwner } = useAuth()
  return (
    <Routes>
      <Route path="/orcamentos/:id/imprimir" element={<PrintQuote />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="orcamentos" element={<QuotesPage />} />
        <Route path="orcamentos/novo" element={<QuoteEditorPage />} />
        <Route path="orcamentos/:id" element={<QuoteView />} />
        <Route path="orcamentos/:id/editar" element={<QuoteEditorPage />} />
        <Route path="produtos" element={<ProductsPage />} />
        <Route path="clientes" element={<ClientsPage />} />
        <Route path="config" element={<SettingsPage />} />
        <Route
          path="admin/usuarios"
          element={isOwner ? <AdminUsersPage /> : <NotFound />}
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
        <Calculator className="h-5 w-5" />
      </span>
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Carregando…
      </p>
    </div>
  )
}

function ProfileErrorScreen() {
  const { refreshProfile, signOut } = useAuth()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100 px-4 text-center">
      <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-base font-semibold text-slate-900">
          Não foi possível verificar seu acesso
        </p>
        <p className="mt-1.5 text-sm text-slate-500">
          Verifique sua conexão com a internet e tente novamente.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button onClick={() => void refreshProfile()}>Tentar novamente</Button>
          <Button variant="secondary" onClick={() => void signOut()}>
            Sair
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Sem Supabase configurado, o app continua funcionando em modo local.
 * Com Supabase configurado, exige login e aprovação do administrador.
 */
function Gate() {
  const { configured, loading, recovery, session, status, profileError } =
    useAuth()

  if (!configured) return <AppRoutes />
  if (loading) return <LoadingScreen />
  if (recovery) return <AuthPage />
  if (!session) return <AuthPage />
  if (profileError) return <ProfileErrorScreen />
  if (status !== 'active') return <PendingPage />

  return <AppRoutes />
}

export default function App() {
  return (
    <HashRouter>
      <ConfirmProvider>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </ConfirmProvider>
    </HashRouter>
  )
}
