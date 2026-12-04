import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { authRedirectUrl, isSupabaseConfigured, supabase } from '../lib/supabase'
import type { AccountStatus, Profile } from './types'

interface SignUpInput {
  name: string
  companyName: string
  email: string
  phone: string
  password: string
}

interface AuthContextValue {
  configured: boolean
  loading: boolean
  session: Session | null
  user: User | null
  profile: Profile | null
  profileError: boolean
  status: AccountStatus
  isOwner: boolean
  recovery: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (input: SignUpInput) => Promise<{ needsConfirmation: boolean }>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  refreshProfile: () => Promise<void>
  endRecovery: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

function translateAuthError(message: string): string {
  const normalized = message.toLowerCase()
  if (normalized.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.'
  }
  if (normalized.includes('email not confirmed')) {
    return 'Confirme seu e-mail antes de entrar.'
  }
  if (normalized.includes('user already registered')) {
    return 'Este e-mail já está cadastrado.'
  }
  if (normalized.includes('password should be at least')) {
    return 'A senha precisa ter pelo menos 6 caracteres.'
  }
  if (normalized.includes('email rate limit')) {
    return 'Limite de e-mails do Supabase atingido. Aguarde cerca de uma hora ou peça ao administrador para redefinir sua senha.'
  }
  if (normalized.includes('rate limit') || normalized.includes('too many')) {
    return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
  }
  if (normalized.includes('invalid email')) {
    return 'Informe um e-mail válido.'
  }
  return message
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState(false)
  const [recovery, setRecovery] = useState(false)
  const mounted = useRef(true)
  const loadedUserId = useRef<string | null>(null)

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    if (!mounted.current) return
    if (error) {
      console.error('Falha ao carregar perfil:', error.message)
      setProfileError(true)
      setProfile(null)
      return
    }
    setProfileError(false)
    loadedUserId.current = userId
    setProfile((data as Profile | null) ?? null)
  }, [])

  useEffect(() => {
    mounted.current = true
    if (!supabase) return
    let active = true

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return
        setSession(data.session)
        if (data.session) {
          await loadProfile(data.session.user.id)
        } else {
          loadedUserId.current = null
        }
        if (active) setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, next) => {
        if (!active) return
        setSession(next)
        if (event === 'PASSWORD_RECOVERY') setRecovery(true)
        if (next) {
          const needsWait = loadedUserId.current !== next.user.id
          if (needsWait) setLoading(true)
          void loadProfile(next.user.id).finally(() => {
            if (active && needsWait) setLoading(false)
          })
        } else {
          loadedUserId.current = null
          setProfileError(false)
          setProfile(null)
          setLoading(false)
        }
      },
    )

    return () => {
      active = false
      mounted.current = false
      subscription.subscription.unsubscribe()
    }
  }, [loadProfile])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase não configurado.')
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) throw new Error(translateAuthError(error.message))
  }, [])

  const signUp = useCallback(async (input: SignUpInput) => {
    if (!supabase) throw new Error('Supabase não configurado.')
    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        emailRedirectTo: authRedirectUrl(),
        data: {
          name: input.name.trim(),
          company_name: input.companyName.trim(),
          phone: input.phone.trim(),
        },
      },
    })
    if (error) throw new Error(translateAuthError(error.message))
    return { needsConfirmation: !data.session }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    setProfileError(false)
    setProfile(null)
    setRecovery(false)
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Supabase não configurado.')
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: authRedirectUrl(),
    })
    if (error) throw new Error(translateAuthError(error.message))
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) throw new Error('Supabase não configurado.')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw new Error(translateAuthError(error.message))
    setRecovery(false)
  }, [])

  const refreshProfile = useCallback(async () => {
    const userId = session?.user.id
    if (!supabase || !userId) return
    await loadProfile(userId)
  }, [loadProfile, session])

  const endRecovery = useCallback(() => setRecovery(false), [])

  const status: AccountStatus = profile?.status ?? 'missing'
  const isOwner = profile?.role === 'owner' && profile.status === 'active'

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      profileError,
      status,
      isOwner,
      recovery,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
      endRecovery,
    }),
    [
      loading,
      session,
      profile,
      profileError,
      status,
      isOwner,
      recovery,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
      endRecovery,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth precisa estar dentro de AuthProvider.')
  }
  return context
}
