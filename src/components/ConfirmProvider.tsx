import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { ConfirmContext } from '../lib/confirm'
import type { ConfirmFn, ConfirmOptions } from '../lib/confirm'
import { Button, Modal } from './ui'

/**
 * Diálogo de confirmação próprio do app. Substitui o window.confirm do
 * navegador, que sempre mostra o endereço do site (ex.: "flaviocoen.github.io
 * diz:") e não pode ser estilizado.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((value: boolean) => void) | null>(null)

  const confirm = useCallback<ConfirmFn>((input) => {
    const next = typeof input === 'string' ? { message: input } : input
    setOptions(next)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  function settle(result: boolean) {
    resolver.current?.(result)
    resolver.current = null
    setOptions(null)
  }

  const tone = options?.tone ?? 'danger'

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(options)}
        onClose={() => settle(false)}
        title={options?.title ?? 'Confirmar ação'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => settle(false)}>
              {options?.cancelLabel ?? 'Cancelar'}
            </Button>
            <Button
              variant={tone === 'primary' ? 'primary' : 'danger'}
              onClick={() => settle(true)}
            >
              {options?.confirmLabel ?? 'Excluir'}
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <span
            className={
              tone === 'primary'
                ? 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600'
                : 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600'
            }
          >
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div className="whitespace-pre-line pt-1.5 text-sm text-slate-600">
            {options?.message}
          </div>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  )
}
