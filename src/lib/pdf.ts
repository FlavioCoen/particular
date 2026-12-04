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
    const targetRect = target.getBoundingClientRect()
    const blocks = Array.from(
      target.querySelectorAll<HTMLElement>('tr, .pdf-avoid-break, footer'),
    )
      .map((el) => {
        const rect = el.getBoundingClientRect()
        return {
          top: rect.top - targetRect.top,
          bottom: rect.bottom - targetRect.top,
        }
      })
      .filter((rect) => rect.bottom > rect.top)

    const canvas = await html2canvas(target, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: A4_WIDTH_PX,
    })

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    })

    const cssToCanvas = canvas.height / targetRect.height
    const pageHeightCss = (targetRect.width * A4_HEIGHT_MM) / A4_WIDTH_MM
    const totalHeightCss = targetRect.height

    let cursorCss = 0
    let pageIndex = 0

    while (cursorCss < totalHeightCss - 1) {
      let endCss = Math.min(totalHeightCss, cursorCss + pageHeightCss)
      if (endCss < totalHeightCss) {
        for (const block of blocks) {
          if (
            block.top > cursorCss + 24 &&
            block.top < endCss &&
            block.bottom > endCss &&
            block.bottom - block.top < pageHeightCss * 0.85
          ) {
            endCss = Math.min(endCss, block.top)
          }
        }
      }

      const sliceY = Math.max(0, Math.round(cursorCss * cssToCanvas))
      const sliceEnd = Math.min(canvas.height, Math.round(endCss * cssToCanvas))
      const sliceHeightPx = sliceEnd - sliceY
      if (sliceHeightPx <= 0) break

      const sliceCanvas = document.createElement('canvas')
      sliceCanvas.width = canvas.width
      sliceCanvas.height = sliceHeightPx
      const ctx = sliceCanvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height)
        ctx.drawImage(
          canvas,
          0,
          sliceY,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          canvas.width,
          sliceHeightPx,
        )
      }

      const sliceImg = sliceCanvas.toDataURL('image/png')
      const sliceHeightMm = (sliceHeightPx * A4_WIDTH_MM) / canvas.width

      if (pageIndex > 0) pdf.addPage()
      pdf.addImage(
        sliceImg,
        'PNG',
        0,
        0,
        A4_WIDTH_MM,
        sliceHeightMm,
        undefined,
        'FAST',
      )

      cursorCss = endCss
      pageIndex += 1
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
