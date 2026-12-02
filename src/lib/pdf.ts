import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { QuoteDocument } from '../components/QuoteDocument'
import type { Quote, Settings } from '../db/types'
import { quotePdfCoverMessage, whatsappLink } from './whatsapp'

const A4_WIDTH_PX = 794
const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297

function waitForImages(container: HTMLElement): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'))
  if (images.length === 0) return Promise.resolve()
  return Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve()
            return
          }
          img.addEventListener('load', () => resolve(), { once: true })
          img.addEventListener('error', () => resolve(), { once: true })
        }),
    ),
  ).then(() => undefined)
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

export function quotePdfFilename(quote: Quote): string {
  const safeNumber = quote.number.replace(/[^a-zA-Z0-9_-]/g, '-')
  return `Orcamento-${safeNumber}.pdf`
}

/**
 * Renderiza o modelo A4 do orçamento fora da tela e gera um File PDF real.
 */
export async function generateQuotePdfFile(
  quote: Quote,
  settings: Settings,
): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ])

  const host = document.createElement('div')
  host.style.position = 'fixed'
  host.style.left = '-10000px'
  host.style.top = '0'
  host.style.width = `${A4_WIDTH_PX}px`
  host.style.backgroundColor = '#ffffff'
  host.style.pointerEvents = 'none'
  host.style.zIndex = '-1'
  document.body.appendChild(host)

  const root = createRoot(host)
  try {
    root.render(createElement(QuoteDocument, { quote, settings, fixedA4: true }))
    await nextFrame()
    await waitForImages(host)

    const target = (host.firstElementChild as HTMLElement | null) ?? host
    const canvas = await html2canvas(target, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: A4_WIDTH_PX,
    })

    const imgData = canvas.toDataURL('image/png')
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    })

    const imgWidth = A4_WIDTH_MM
    const imgHeight = (canvas.height * imgWidth) / canvas.width

    let remaining = imgHeight
    let offsetY = 0

    pdf.addImage(imgData, 'PNG', 0, offsetY, imgWidth, imgHeight, undefined, 'FAST')
    remaining -= A4_HEIGHT_MM

    while (remaining > 1) {
      offsetY -= A4_HEIGHT_MM
      pdf.addPage()
      pdf.addImage(imgData, 'PNG', 0, offsetY, imgWidth, imgHeight, undefined, 'FAST')
      remaining -= A4_HEIGHT_MM
    }

    const blob = pdf.output('blob')
    return new File([blob], quotePdfFilename(quote), {
      type: 'application/pdf',
    })
  } finally {
    root.unmount()
    host.remove()
  }
}

export function downloadPdfFile(file: File): void {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export type WhatsAppPdfResult =
  | { outcome: 'shared' }
  | { outcome: 'cancelled' }
  | { outcome: 'downloaded'; whatsappOpened: boolean }

/**
 * No celular (Web Share API com arquivos), abre o compartilhamento nativo
 * com o PDF pronto para enviar direto ao WhatsApp.
 * No computador, baixa o arquivo .pdf automaticamente e abre o WhatsApp Web
 * na conversa do cliente (quando há telefone) para anexar o PDF baixado.
 */
export async function sendQuotePdfToWhatsApp(
  quote: Quote,
  settings: Settings,
): Promise<WhatsAppPdfResult> {
  const file = await generateQuotePdfFile(quote, settings)
  const text = quotePdfCoverMessage(quote, settings)

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title: `Orçamento ${quote.number}`,
        text,
      })
      return { outcome: 'shared' }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        return { outcome: 'cancelled' }
      }
      // Se o compartilhamento nativo falhar por restrição do navegador, cai no download + wa.me.
    }
  }

  downloadPdfFile(file)
  const link = whatsappLink(quote.client.phone, text)
  if (link) {
    window.open(link, '_blank', 'noopener,noreferrer')
    return { outcome: 'downloaded', whatsappOpened: true }
  }
  return { outcome: 'downloaded', whatsappOpened: false }
}
