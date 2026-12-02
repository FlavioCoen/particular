import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Loader2, MessageCircle, Printer } from 'lucide-react'
import { useDataQuery } from '../data/hooks'
import { getQuote, getSettings, updateQuote } from '../data/repo'
import { nowIso } from '../lib/format'
import { useQuotePdfActions } from '../lib/useQuotePdf'
import { QuoteDocument } from '../components/QuoteDocument'
import { Button } from '../components/ui'

export default function PrintQuote() {
  const { id } = useParams()
  const quote = useDataQuery(
    () => (id ? getQuote(id) : Promise.resolve(null)),
    [id],
  )
  const settings = useDataQuery(getSettings, [])
  const { busy, notice, error, downloadPdf, sendWhatsAppPdf } =
    useQuotePdfActions()

  useEffect(() => {
    if (!quote) return
    const previous = document.title
    document.title = `Orcamento-${quote.number}`
    return () => {
      document.title = previous
    }
  }, [quote])

  if (quote === undefined || !settings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm text-slate-500">Preparando orçamento…</p>
      </div>
    )
  }

  if (quote === null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100">
        <p className="text-sm text-slate-600">Orçamento não encontrado.</p>
        <Link to="/orcamentos">
          <Button variant="secondary">Voltar</Button>
        </Link>
      </div>
    )
  }

  const currentQuote = quote
  const currentSettings = settings

  async function markSentIfDraft() {
    if (currentQuote.status !== 'draft') return
    const now = nowIso()
    await updateQuote(currentQuote.id, {
      status: 'sent',
      sentAt: now,
      updatedAt: now,
    })
  }

  return (
    <div className="print-root min-h-screen bg-slate-200 px-3 py-6 sm:px-6">
      <div className="no-print mx-auto mb-4 max-w-[210mm] space-y-2 px-1 sm:px-0">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Link to={`/orcamentos/${currentQuote.id}`}>
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Button>
          </Link>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              variant="secondary"
              disabled={busy !== null}
              onClick={() => void downloadPdf(currentQuote, currentSettings)}
            >
              {busy === 'download' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Baixar PDF
            </Button>
            <Button
              variant="success"
              disabled={busy !== null}
              onClick={() =>
                void sendWhatsAppPdf(
                  currentQuote,
                  currentSettings,
                  markSentIfDraft,
                )
              }
            >
              {busy === 'whatsapp' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4" />
              )}
              WhatsApp PDF
            </Button>
            <Button
              className="col-span-2 sm:col-span-1"
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4" />
              Imprimir
            </Button>
          </div>
        </div>

        {notice ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      <QuoteDocument quote={currentQuote} settings={currentSettings} />
    </div>
  )
}
