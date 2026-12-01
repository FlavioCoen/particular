import { isSupabaseConfigured } from '../lib/supabase'

export type DataMode = 'cloud' | 'local'

/** 'cloud' quando o Supabase está configurado; caso contrário, dados locais. */
export const dataMode: DataMode = isSupabaseConfigured ? 'cloud' : 'local'

type Listener = () => void

const listeners = new Set<Listener>()

function notifyListeners(): void {
  for (const listener of [...listeners]) {
    try {
      listener()
    } catch (cause) {
      console.error('Falha ao atualizar dados:', cause)
    }
  }
}

/**
 * Avisa as outras abas do mesmo navegador. A nuvem não precisa disso,
 * mas mantém o modo local reagindo como antes.
 */
const channel =
  typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('orcamentos:data')
    : null

if (channel) {
  channel.onmessage = () => notifyListeners()
}

/** Assina mudanças de dados (usado pelo hook useDataQuery para recarregar). */
export function subscribeData(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Avisa todas as consultas ativas de que os dados mudaram. */
export function emitDataChange(): void {
  notifyListeners()
  channel?.postMessage('change')
}
