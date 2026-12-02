import { useState } from 'react'
import type { Quote, Settings } from '../db/types'
import {
  downloadPdfFile,
  generateQuotePdfFile,
  sendQuotePdfToWhatsApp,
} from './pdf'

export function useQuotePdfActions() {
  const [busy, setBusy] = useState<'download' | 'whatsapp' | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function downloadPdf(quote: Quote, settings: Settings) {
    setBusy('download')
    setNotice('')
    setError('')
    try {
      const file = await generateQuotePdfFile(quote, settings)
      downloadPdfFile(file)
      setNotice(`PDF ${file.name} baixado.`)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível gerar o PDF.',
      )
    } finally {
      setBusy(null)
    }
  }

  async function sendWhatsAppPdf(
    quote: Quote,
    settings: Settings,
    onSent?: () => Promise<void> | void,
  ) {
    setBusy('whatsapp')
    setNotice('')
    setError('')
    try {
      const result = await sendQuotePdfToWhatsApp(quote, settings)
      if (result.outcome === 'cancelled') return

      if (result.outcome === 'shared') {
        await onSent?.()
        setNotice('PDF compartilhado.')
        return
      }

      if (result.whatsappOpened) {
        await onSent?.()
        setNotice(
          `PDF baixado! Na janela do WhatsApp que abriu, anexe o arquivo Orcamento-${quote.number}.pdf.`,
        )
      } else {
        setNotice(
          `PDF Orcamento-${quote.number}.pdf baixado. Cadastre o WhatsApp do cliente no orçamento para abrir a conversa automaticamente.`,
        )
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível gerar o PDF para envio.',
      )
    } finally {
      setBusy(null)
    }
  }

  return {
    busy,
    notice,
    error,
    downloadPdf,
    sendWhatsAppPdf,
  }
}
