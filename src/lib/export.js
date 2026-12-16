// Generación del PDF final con pdf-lib. Módulo puro (sin DOM) para poder
// probarlo en Node con `npm test`.
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import { drawParams, hexToRgb01, norm360, viewSize } from './coords.js'

export const FONT_OPTIONS = [
  { id: 'helvetica', label: 'Helvetica (sans)', normal: StandardFonts.Helvetica, bold: StandardFonts.HelveticaBold },
  { id: 'times', label: 'Times (serif)', normal: StandardFonts.TimesRoman, bold: StandardFonts.TimesRomanBold },
  { id: 'courier', label: 'Courier (mono)', normal: StandardFonts.Courier, bold: StandardFonts.CourierBold },
]

// Caracteres "extra" de WinAnsi que sí soportan las fuentes estándar.
const WINANSI_EXTRA = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178,
])

/** Deja solo caracteres que las fuentes estándar (WinAnsi) pueden dibujar. */
export function sanitizeText(text) {
  let out = ''
  for (const ch of String(text ?? '')) {
    const c = ch.codePointAt(0)
    if (ch === '\n' || ch === '\t') {
      out += ch
      continue
    }
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WINANSI_EXTRA.has(c)) out += ch
  }
  return out
}

function breakToken(token, font, size, maxWidth) {
  const parts = []
  let current = ''
  for (const ch of token) {
    if (!current || font.widthOfTextAtSize(current + ch, size) <= maxWidth) {
      current += ch
    } else {
      parts.push(current)
      current = ch
    }
  }
  if (current) parts.push(current)
  return parts
}

/** Divide el texto en líneas que caben en maxWidth (misma métrica que el PDF). */
export function wrapText(text, font, size, maxWidth) {
  const limit = Math.max(1, maxWidth)
  const lines = []
  for (const paragraph of String(text ?? '').replace(/\r/g, '').split('\n')) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    const tokens = paragraph.split(/(\s+)/)
    let line = ''
    for (const token of tokens) {
      if (!token) continue
      const isSpace = !token.trim()
      if (isSpace) {
        line += token
        continue
      }
      if (!line.trim()) {
        if (font.widthOfTextAtSize(token, size) > limit) {
          const chunks = breakToken(token, font, size, limit)
          line = chunks.pop() ?? ''
          lines.push(...chunks)
        } else {
          line = token
        }
        continue
      }
      if (font.widthOfTextAtSize(line + token, size) <= limit) {
        line += token
      } else {
        lines.push(line.trimEnd())
        line = token
        if (font.widthOfTextAtSize(line, size) > limit) {
          const chunks = breakToken(line, font, size, limit)
          line = chunks.pop() ?? ''
          lines.push(...chunks)
        }
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/**
 * Construye el PDF final.
 *
 * sources: { [id]: { bytes: Uint8Array } }
 * pages:   [{ id, sourceId, srcIndex, blank, w0, h0, srcRotate, rot, view }]
 *          `view` = [left, bottom, right, top] del CropBox en el PDF origen.
 * anns:    [{ id, pageId, type: 'text'|'image'|'rect', ... }] en espacio de vista
 *          (origen arriba-izquierda de la página ya rotada).
 * options: { title, watermark, pageNumbers }
 */
export async function buildPdf({ sources = {}, pages = [], anns = [], options = {} }) {
  if (!pages.length) throw new Error('El documento no tiene páginas.')

  const warnings = []
  const out = await PDFDocument.create()
  const srcDocs = {}
  for (const [id, src] of Object.entries(sources)) {
    try {
      srcDocs[id] = await PDFDocument.load(src.bytes, { ignoreEncryption: true, updateMetadata: false })
    } catch (err) {
      warnings.push(`No se pudo leer el PDF de origen "${src.name ?? id}": ${err.message}`)
    }
  }

  const fontCache = {}
  const getFont = async (familyId, bold) => {
    const def = FONT_OPTIONS.find((f) => f.id === familyId) ?? FONT_OPTIONS[0]
    const key = `${def.id}-${bold ? 'bold' : 'normal'}`
    if (!fontCache[key]) fontCache[key] = await out.embedFont(bold ? def.bold : def.normal)
    return fontCache[key]
  }

  const embedCache = new Map()
  const pageIdToPdfPage = new Map()

  for (const p of pages) {
    const total = norm360(p.srcRotate + p.rot)
    const vs = viewSize(p.w0, p.h0, total)
    const width = vs.width || 595.28
    const height = vs.height || 841.89
    const page = out.addPage([width, height])
    pageIdToPdfPage.set(p.id, page)

    if (!p.blank && p.sourceId && srcDocs[p.sourceId]) {
      const srcDoc = srcDocs[p.sourceId]
      if (p.srcIndex < 0 || p.srcIndex >= srcDoc.getPageCount()) {
        warnings.push(`La página ${p.srcIndex + 1} ya no existe en el PDF de origen.`)
        continue
      }
      const cacheKey = `${p.sourceId}:${p.srcIndex}`
      let embedded = embedCache.get(cacheKey)
      if (!embedded) {
        const srcPage = srcDoc.getPage(p.srcIndex)
        const box = Array.isArray(p.view) && p.view.length === 4
          ? { left: p.view[0], bottom: p.view[1], right: p.view[2], top: p.view[3] }
          : undefined
        embedded = await out.embedPage(srcPage, box)
        embedCache.set(cacheKey, embedded)
      }
      const dp = drawParams(total, p.w0, p.h0)
      page.drawPage(embedded, { x: dp.x, y: dp.y, rotate: degrees(dp.rotate) })
    }
  }

  const annsByPage = new Map()
  for (const a of anns) {
    if (!annsByPage.has(a.pageId)) annsByPage.set(a.pageId, [])
    annsByPage.get(a.pageId).push(a)
  }

  const drawAnn = async (page, a) => {
    const pageHeight = page.getHeight()
    const pageWidth = page.getWidth()
    const toY = (topY) => pageHeight - topY

    if (a.type === 'text') {
      const font = await getFont(a.fontFamily, !!a.bold)
      const size = Math.max(1, Number(a.fontSize) || 12)
      const color = hexToRgb01(a.color)
      const text = sanitizeText(a.text)
      if (!text.trim()) return
      const maxWidth = Math.max(8, Math.min(a.w || pageWidth, pageWidth - a.x))
      const lines = wrapText(text, font, size, maxWidth)
      const lineHeight = size * 1.25
      const firstBaseline = toY(a.y + size * 0.85)
      lines.forEach((line, i) => {
        if (!line) return
        page.drawText(line, {
          x: a.x,
          y: firstBaseline - i * lineHeight,
          size,
          font,
          color: rgb(color.r, color.g, color.b),
          opacity: a.opacity ?? 1,
        })
      })
      return
    }

    if (a.type === 'rect') {
      const color = hexToRgb01(a.color)
      const x = Math.max(0, a.x)
      const y = Math.max(0, a.y)
      const w = Math.max(1, Math.min(a.w, pageWidth - x))
      const h = Math.max(1, Math.min(a.h, pageHeight - y))
      const border = a.borderColor && a.borderWidth ? hexToRgb01(a.borderColor) : null
      page.drawRectangle({
        x,
        y: toY(y + h),
        width: w,
        height: h,
        color: rgb(color.r, color.g, color.b),
        opacity: a.opacity ?? 0.35,
        borderColor: border ? rgb(border.r, border.g, border.b) : undefined,
        borderWidth: border ? a.borderWidth : 0,
      })
      return
    }

    if (a.type === 'image') {
      if (!a.bytes || !a.bytes.length) return
      let img
      if (a.mime === 'image/png') img = await out.embedPng(a.bytes)
      else if (a.mime === 'image/jpeg' || a.mime === 'image/jpg') img = await out.embedJpg(a.bytes)
      else throw new Error('Formato de imagen no soportado (usa PNG o JPG).')
      page.drawImage(img, {
        x: a.x,
        y: toY(a.y + a.h),
        width: Math.max(1, a.w),
        height: Math.max(1, a.h),
        opacity: a.opacity ?? 1,
      })
    }
  }

  for (const [pageId, list] of annsByPage) {
    const page = pageIdToPdfPage.get(pageId)
    if (!page) continue
    for (const a of list) {
      try {
        await drawAnn(page, a)
      } catch (err) {
        // Último recurso: reintentar texto en ASCII puro.
        try {
          if (a.type === 'text') {
            await drawAnn(page, { ...a, text: sanitizeText(a.text).replace(/[^\x20-\x7e\n]/g, '') })
          } else {
            throw err
          }
        } catch (err2) {
          warnings.push(`No se pudo dibujar una anotación en la página ${pages.findIndex((p) => p.id === pageId) + 1}: ${err2.message}`)
        }
      }
    }
  }

  const wm = options.watermark
  if (wm && wm.text && wm.text.trim()) {
    const font = await getFont('helvetica', true)
    const text = sanitizeText(wm.text)
    const size = Math.max(6, Number(wm.size) || 56)
    const color = hexToRgb01(wm.color || '#7f7f7f')
    const opacity = wm.opacity ?? 0.22
    const rad = Math.PI / 4
    for (const page of out.getPages()) {
      const { width, height } = page.getSize()
      const textWidth = font.widthOfTextAtSize(text, size)
      page.drawText(text, {
        x: width / 2 - (textWidth / 2) * Math.cos(rad),
        y: height / 2 - (textWidth / 2) * Math.sin(rad),
        size,
        font,
        color: rgb(color.r, color.g, color.b),
        opacity,
        rotate: degrees(45),
      })
    }
  }

  const pn = options.pageNumbers
  if (pn && pn.enabled) {
    const font = await getFont('helvetica', false)
    const size = Math.max(5, Number(pn.size) || 10)
    const color = hexToRgb01(pn.color || '#444444')
    const margin = 22
    const all = out.getPages()
    all.forEach((page, i) => {
      const label = (pn.format || '{n} / {total}').replace('{n}', String(i + 1)).replace('{total}', String(all.length))
      const w = font.widthOfTextAtSize(label, size)
      const { width } = page.getSize()
      const x = pn.position === 'left' ? margin : pn.position === 'right' ? width - w - margin : (width - w) / 2
      page.drawText(label, { x, y: margin, size, font, color: rgb(color.r, color.g, color.b) })
    })
  }

  try {
    out.setTitle(options.title || 'Documento editado')
    out.setProducer('Rehoja (pdf-lib)')
    out.setCreator('Rehoja')
    out.setModificationDate(new Date())
  } catch {
    /* metadatos opcionales */
  }

  const bytes = await out.save({ useObjectStreams: true, addDefaultPage: false })
  return { bytes, warnings }
}
