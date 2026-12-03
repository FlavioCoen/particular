import { useState } from 'react'
import {
  Ban,
  Calculator,
  Clock3,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldQuestion,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { Button, Card } from '../components/ui'

export default function PendingPage() {
  const { status, profile, user, refreshProfile, signOut } = useAuth()
  const [busy, setBusy] = useState(false)

  const blocked = status === 'blocked'
  const missing = status === 'missing'
  const email = profile?.email ?? user?.email ?? ''

  async function checkAgain() {
    setBusy(true)
    try {
      await refreshProfile()
    } finally {
      setBusy(false)
    }
  }

  const content = blocked
    ? {
        icon: <Ban className="h-6 w-6" />,
        tone: 'bg-red-50 text-red-600',
        title: 'Acesso bloqueado',
        description:
          'Seu acesso foi bloqueado pelo administrador. Se acredita que isso é um engano, entre em contato.',
      }
    : missing
      ? {
          icon: <ShieldQuestion className="h-6 w-6" />,
          tone: 'bg-slate-100 text-slate-500',
          title: 'Cadastro em análise',
          description:
            'Ainda não encontramos seu perfil. Aguarde alguns instantes e verifique novamente. Se persistir, fale com o administrador.',
        }
      : {
          icon: <Clock3 className="h-6 w-6" />,
          tone: 'bg-amber-50 text-amber-600',
          title: 'Aguardando liberação',
          description:
            'Seu cadastro foi recebido. O administrador precisa aprovar seu acesso antes de você começar a usar o sistema.',
        }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
          <Calculator className="h-5 w-5" />
        </span>
        <div className="leading-tight">
          <p className="text-base font-semibold text-slate-900">Orçamentos</p>
          <p className="text-[11px] text-slate-500">gestão de vendas</p>
        </div>
      </div>

      <Card className="w-full max-w-md p-6 text-center">
        <span
          className={
            'mx-auto flex h-12 w-12 items-center justify-center rounded-full ' +
            content.tone
          }
        >
          {content.icon}
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">
          {content.title}
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-500">
          {content.description}
        </p>

        {email ? (
          <p className="mt-4 truncate rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Conectado como <strong className="text-slate-700">{email}</strong>
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2">
          {blocked ? null : (
            <Button onClick={checkAgain} disabled={busy}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Verificar novamente
            </Button>
          )}
          <Button variant="secondary" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" />
            Sair
          </Button>
        </div>

        <p className="mt-4 text-[11px] text-slate-400">
          Depois de aprovado, clique em “Verificar novamente” para entrar.
        </p>
      </Card>
    </div>
  )
}
