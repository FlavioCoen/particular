import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/** true quando as variáveis de ambiente do Supabase estão preenchidas. */
export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null

/**
 * URL de retorno dos links de confirmação/recuperação.
 * Usa a raiz do app (sem hash), para o Supabase trocar o código
 * antes do HashRouter assumir a navegação.
 */
export function authRedirectUrl(): string {
  const current = new URL(window.location.href)
  current.hash = ''
  current.search = ''
  return current.toString()
}
