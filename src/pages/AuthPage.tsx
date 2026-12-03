import { useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  Building2,
  Calculator,
  Loader2,
  LockKeyhole,
  Mail,
  MailCheck,
  Phone,
  User,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { onlyDigits } from '../lib/format'
import { Button, Card, Field, Input, cn } from '../components/ui'

type Mode = 'login' | 'signup' | 'reset'

export default function AuthPage() {
  const {
    signIn,
    signUp,
    requestPasswordReset,
    updatePassword,
    recovery,
    endRecovery,
  } = useAuth()

  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [awaitingEmail, setAwaitingEmail] = useState<string | null>(null)

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setNotice('')
    setPassword('')
    setConfirm('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (recovery) {
      if (password.length < 6) {
        setError('A senha precisa ter pelo menos 6 caracteres.')
        return
      }
      if (password !== confirm) {
        setError('As senhas não conferem.')
        return
      }
      setBusy(true)
      try {
        await updatePassword(password)
        setPassword('')
        setConfirm('')
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a senha.')
      } finally {
        setBusy(false)
      }
      return
    }

    if (mode === 'reset') {
      setBusy(true)
      try {
        await requestPasswordReset(email)
        setNotice('Se este e-mail estiver cadastrado, enviamos um link para redefinir a senha.')
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível enviar o link.')
      } finally {
        setBusy(false)
      }
      return
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        setError('Informe seu nome.')
        return
      }
      if (onlyDigits(phone).length > 0 && onlyDigits(phone).length < 10) {
        setError('Informe o telefone com DDD ou deixe em branco.')
        return
      }
      if (password.length < 6) {
        setError('A senha precisa ter pelo menos 6 caracteres.')
        return
      }
      if (password !== confirm) {
        setError('As senhas não conferem.')
        return
      }
      setBusy(true)
      try {
        const { needsConfirmation } = await signUp({
          name,
          companyName,
          email,
          phone,
          password,
        })
        if (needsConfirmation) {
          setAwaitingEmail(email.trim())
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível criar a conta.')
      } finally {
        setBusy(false)
      }
      return
    }

    setBusy(true)
    try {
      await signIn(email, password)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível entrar.')
    } finally {
      setBusy(false)
    }
  }

  if (awaitingEmail) {
    return (
      <AuthShell>
        <div className="flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <MailCheck className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-slate-900">
            Confirme seu e-mail
          </h1>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            Enviamos um link para <strong className="text-slate-700">{awaitingEmail}</strong>.
            Depois de confirmar, seu cadastro ficará aguardando a liberação do
            administrador.
          </p>
          <Button
            variant="secondary"
            className="mt-5"
            onClick={() => {
              setAwaitingEmail(null)
              switchMode('login')
            }}
          >
            Voltar para o login
          </Button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      {recovery ? (
        <div className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-700">
          Defina uma nova senha para sua conta.
        </div>
      ) : mode === 'reset' ? (
        <button
          type="button"
          onClick={() => switchMode('login')}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para o login
        </button>
      ) : (
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              ['login', 'Entrar'],
              ['signup', 'Criar conta'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => switchMode(value)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition',
                mode === value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <form className="space-y-4" onSubmit={handleSubmit}>
        {recovery ? null : mode === 'signup' ? (
          <>
            <Field label="Seu nome" htmlFor="name" required>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ex.: João da Silva"
                  autoComplete="name"
                  className="pl-9"
                  required
                />
              </div>
            </Field>
            <Field label="Nome da loja / empresa" htmlFor="company">
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="company"
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  placeholder="Ex.: Studio Film Instalações"
                  autoComplete="organization"
                  className="pl-9"
                />
              </div>
            </Field>
          </>
        ) : null}

        <Field label="E-mail" htmlFor="email" required>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@exemplo.com"
              autoComplete="email"
              className="pl-9"
              required
            />
          </div>
        </Field>

        {mode === 'signup' ? (
          <Field
            label="Telefone / WhatsApp"
            htmlFor="phone"
            hint="Opcional. Usado para avisar quando seu acesso for liberado."
          >
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="(11) 99999-8888"
                autoComplete="tel"
                className="pl-9"
              />
            </div>
          </Field>
        ) : null}

        {mode === 'reset' && !recovery ? null : (
          <Field
            label={recovery ? 'Nova senha' : 'Senha'}
            htmlFor="password"
            required
          >
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo de 6 caracteres"
                autoComplete={
                  recovery || mode === 'signup' ? 'new-password' : 'current-password'
                }
                className="pl-9"
                required
              />
            </div>
          </Field>
        )}

        {recovery || mode === 'signup' ? (
          <Field label="Confirmar senha" htmlFor="confirm" required>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="confirm"
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="Repita a senha"
                autoComplete="new-password"
                className="pl-9"
                required
              />
            </div>
          </Field>
        ) : null}

        {error ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {notice}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {recovery
            ? 'Salvar nova senha'
            : mode === 'signup'
              ? 'Criar conta'
              : mode === 'reset'
                ? 'Enviar link'
                : 'Entrar'}
        </Button>

        {mode === 'login' && !recovery ? (
          <button
            type="button"
            onClick={() => switchMode('reset')}
            className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Esqueci minha senha
          </button>
        ) : null}

        {recovery ? (
          <button
            type="button"
            onClick={endRecovery}
            className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Cancelar
          </button>
        ) : null}
      </form>

      {mode === 'signup' ? (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
          Ao criar a conta, o acesso fica <strong>pendente</strong> até o
          administrador liberar. Depois da aprovação, entre com seu e-mail e
          senha.
        </p>
      ) : null}
    </AuthShell>
  )
}

function AuthShell({ children }: { children: ReactNode }) {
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
      <Card className="w-full max-w-md p-6">{children}</Card>
      <p className="mt-4 text-center text-[11px] text-slate-400">
        Seus dados ficam protegidos na nuvem e só você tem acesso.
      </p>
    </div>
  )
}
