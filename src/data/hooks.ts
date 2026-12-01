import { useEffect, useRef, useState } from 'react'
import { subscribeData } from './store'

/**
 * Carrega dados de forma assíncrona e recarrega sempre que algo muda.
 *
 * Funciona igual no modo local (Dexie) e na nuvem (Supabase): as mutações
 * avisam o store, que dispara uma nova consulta.
 */
export function useDataQuery<T>(
  loader: () => Promise<T>,
  deps: readonly unknown[] = [],
): T | undefined {
  const loaderRef = useRef(loader)

  const [value, setValue] = useState<T | undefined>(undefined)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    loaderRef.current = loader
  })

  useEffect(() => {
    return subscribeData(() => setRevision((current) => current + 1))
  }, [])

  useEffect(() => {
    let active = true
    loaderRef.current().then(
      (next) => {
        if (active) setValue(next)
      },
      (cause) => {
        console.error('Falha ao carregar dados:', cause)
        if (active) setValue(undefined)
      },
    )
    return () => {
      active = false
    }
    // A lista de dependências é controlada por quem chama o hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, ...deps])

  return value
}
