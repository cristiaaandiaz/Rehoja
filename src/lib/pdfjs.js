// Integración con pdf.js (Mozilla) para visualizar y rasterizar las páginas.
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export { pdfjsLib }

/**
 * Abre un PDF con pdf.js. Se pasa una copia del buffer porque pdf.js lo
 * transfiere al worker y lo deja inutilizable.
 */
export async function openPdfSource(bytes) {
  const task = pdfjsLib.getDocument({
    data: bytes.slice(0),
    isEvalSupported: false,
    useSystemFonts: true,
  })
  return task.promise
}

/** Lee tamaño base (CropBox), rectángulo visible y rotación propia de cada página. */
export async function readPageMetas(doc) {
  const metas = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const [l, b, r, t] = page.view
    metas.push({
      w0: r - l,
      h0: t - b,
      srcRotate: ((page.rotate % 360) + 360) % 360,
      view: [l, b, r, t],
    })
  }
  return metas
}

/**
 * Lanza el render de una página en un canvas. Devuelve { promise, cancel }.
 * opts: { cssScale, rotation (total, horaria), dpr }
 */
export function startRender(doc, pageNumber, canvas, { cssScale, rotation, dpr }) {
  let cancelled = false
  let task = null
  const ratio = dpr || (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1

  const promise = (async () => {
    const page = await doc.getPage(pageNumber)
    if (cancelled) return null
    const viewport = page.getViewport({ scale: cssScale * ratio, rotation })
    const pxW = Math.max(1, Math.round(viewport.width))
    const pxH = Math.max(1, Math.round(viewport.height))
    canvas.width = pxW
    canvas.height = pxH
    const ctx = canvas.getContext('2d', { alpha: false })
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, pxW, pxH)
    ctx.restore()
    task = page.render({ canvasContext: ctx, canvas, viewport, background: '#ffffff' })
    await task.promise
    if (cancelled) return null
    return { width: pxW / ratio, height: pxH / ratio }
  })()

  return {
    promise,
    cancel() {
      cancelled = true
      if (task) {
        try {
          task.cancel()
        } catch {
          /* ya terminó */
        }
      }
    },
  }
}
