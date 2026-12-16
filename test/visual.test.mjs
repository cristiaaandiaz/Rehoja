// Prueba visual de fidelidad: genera un PDF "real" con Chrome (impresión a PDF
// de una página HTML con gradientes, tablas, imagen, SVG, rotaciones...), lo
// pasa por buildPdf con todas las rotaciones y compara PÍXEL A PÍXEL cada
// página exportada contra la original renderizada con pdf.js + @napi-rs/canvas.
// También verifica que las anotaciones caen exactamente donde se ven.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildPdf } from '../src/lib/export.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'editor-pdf-visual-'))
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const SCALE = 1.5

let checks = 0
const ok = (cond, msg) => {
  assert.ok(cond, msg)
  checks++
  console.log('  ✓ ' + msg)
}

// ------------------------------------------------------------------ PNG mínimo
function crc32(buf) {
  let crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function makePng(w, h) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3
      raw[o] = Math.round((x / w) * 255)
      raw[o + 1] = Math.round((y / h) * 255)
      raw[o + 2] = 190
    }
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))])
}

// ----------------------------------------------------- PDF real creado por Chrome
const pngDataUri = 'data:image/png;base64,' + makePng(240, 150).toString('base64')
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #1f2430; margin: 0; font-size: 11pt; }
  .banner { background: linear-gradient(120deg, #0f2a5c 0%, #2563eb 55%, #38bdf8 100%); color: #fff; padding: 22px 26px; border-radius: 14px; display: flex; justify-content: space-between; align-items: center; }
  .banner h1 { margin: 0; font-size: 24pt; letter-spacing: -0.5pt; }
  .banner .pill { background: rgba(255,255,255,.22); padding: 6px 14px; border-radius: 999px; font-weight: 600; }
  .grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 18px; margin-top: 18px; }
  .card { border: 1px solid #d5dbe6; border-radius: 10px; padding: 14px 16px; background: #fbfcfe; }
  .card h2 { margin: 0 0 8px; font-size: 14pt; color: #0f2a5c; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10pt; }
  th { background: #1e3a8a; color: #fff; text-align: left; padding: 6px 8px; }
  td { border-bottom: 1px solid #d9dfea; padding: 6px 8px; }
  tr:nth-child(even) td { background: #eef3fb; }
  .rot { display: inline-block; transform: rotate(-8deg); background: #fde68a; border: 2px solid #b45309; padding: 10px 22px; font-weight: 800; color: #7c2d12; letter-spacing: 2pt; margin: 22px 0 0 10px; }
  .stamp { float: right; width: 130px; height: 130px; border-radius: 50%; border: 6px double #dc2626; color: #dc2626; display: flex; align-items: center; justify-content: center; font-weight: 800; transform: rotate(12deg); margin: 10px 12px 0 0; font-size: 12pt; }
  .photo { width: 240px; height: 150px; border-radius: 8px; display: block; margin-top: 10px; }
  .page2 { page-break-before: always; }
  .page2 .banner { background: linear-gradient(120deg, #7c2d12, #ea580c 60%, #fbbf24); }
  .bar { height: 26px; background: linear-gradient(90deg, #16a34a, #84cc16); border-radius: 6px; margin: 8px 0; }
  .mono { font-family: "Courier New", monospace; white-space: pre; background: #111827; color: #a7f3d0; padding: 12px; border-radius: 8px; font-size: 9.5pt; }
</style></head><body>
  <div class="banner"><h1>Informe trimestral</h1><span class="pill">Página 1 · 2026</span></div>
  <div class="grid">
    <div class="card">
      <h2>Resumen de resultados</h2>
      <p>Este documento lo genera Chrome al imprimir HTML a PDF: usa fuentes incrustadas, gradientes, tablas y una imagen PNG. Sirve para comprobar que el editor conserva el aspecto exacto.</p>
      <table><thead><tr><th>Concepto</th><th>Importe</th><th>%</th></tr></thead><tbody>
        <tr><td>Ingresos</td><td>128.400 €</td><td>100 %</td></tr>
        <tr><td>Costes directos</td><td>−54.120 €</td><td>42 %</td></tr>
        <tr><td>Margen bruto</td><td>74.280 €</td><td>58 %</td></tr>
        <tr><td>Gastos fijos</td><td>−31.905 €</td><td>25 %</td></tr>
        <tr><td>Resultado</td><td><strong>42.375 €</strong></td><td>33 %</td></tr>
      </tbody></table>
      <div class="rot">REVISADO</div>
    </div>
    <div class="card">
      <h2>Gráfico y sello</h2>
      <svg width="220" height="110" viewBox="0 0 220 110">
        <rect x="8" y="60" width="30" height="42" fill="#2563eb"/><rect x="48" y="38" width="30" height="64" fill="#0ea5e9"/>
        <rect x="88" y="48" width="30" height="54" fill="#14b8a6"/><rect x="128" y="22" width="30" height="80" fill="#f59e0b"/>
        <rect x="168" y="10" width="30" height="92" fill="#ef4444"/>
        <line x1="4" y1="103" x2="214" y2="103" stroke="#334155" stroke-width="2"/>
      </svg>
      <img class="photo" src="${pngDataUri}" alt="">
    </div>
  </div>
  <div class="stamp">PAGADO</div>
  <p style="clear:both; margin-top:18px">Firma autorizada: <em>Dirección Financiera</em> · Documento de uso interno · <strong>No distribuir</strong>.</p>
  <div class="bar" style="width:72%"></div><div class="bar" style="width:38%; background: linear-gradient(90deg, #f97316, #f43f5e)"></div>

  <div class="page2">
    <div class="banner"><h1>Anexo técnico</h1><span class="pill">Página 2 · 2026</span></div>
    <div class="card" style="margin-top:18px">
      <h2>Detalle</h2>
      <p>Segunda página con otro color de cabecera para comprobar que cada página se hornea por separado con su propia rotación.</p>
      <div class="mono">function rotated(pagina, grados) {
  return hornear(pagina, grados % 360)
}
console.log(rotated(pagina, 270))</div>
      <div class="rot" style="transform: rotate(4deg); background: #bfdbfe; border-color: #1d4ed8; color: #1e3a8a">ANEXO II</div>
    </div>
  </div>
</body></html>`

const htmlPath = path.join(tmp, 'informe.html')
const chromePdfPath = path.join(tmp, 'informe.pdf')
await fs.writeFile(htmlPath, html, 'utf8')
const chrome = spawnSync(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    `--user-data-dir=${path.join(tmp, 'chrome-profile')}`,
    '--virtual-time-budget=4000',
    `--print-to-pdf=${chromePdfPath}`,
    pathToFileURL(htmlPath).href,
  ],
  { timeout: 90000, encoding: 'utf8' },
)
const srcBytes = new Uint8Array(await fs.readFile(chromePdfPath).catch(() => new Uint8Array()))
ok(srcBytes.length > 5000 && /^%PDF-/.test(Buffer.from(srcBytes.slice(0, 5)).toString('latin1')), `Chrome generó un PDF real (${Math.round(srcBytes.length / 1024)} KB${chrome.status !== 0 ? `, código ${chrome.status}` : ''})`)

const srcDoc = await pdfjs.getDocument({ data: srcBytes.slice(), verbosity: 0 }).promise
ok(srcDoc.numPages === 2, `el PDF de Chrome tiene ${srcDoc.numPages} páginas`)
const metas = []
for (let i = 1; i <= srcDoc.numPages; i++) {
  const pg = await srcDoc.getPage(i)
  metas.push({ w0: pg.view[2] - pg.view[0], h0: pg.view[3] - pg.view[1], srcRotate: pg.rotate, view: [...pg.view] })
}

// --------------------------------------------------------------- exportar
const page = (id, srcIndex, rot) => ({ id, sourceId: 'S', srcIndex, blank: false, rot, ...metas[srcIndex] })
const pages = [
  page('a0', 0, 0),
  page('a90', 0, 90),
  page('a180', 0, 180),
  page('a270', 0, 270),
  page('b0', 1, 0),
  page('b270', 1, 270),
  page('annot', 0, 0),
]
const anns = [
  { id: 't', pageId: 'annot', type: 'text', x: 60, y: 300, w: 300, h: 32, text: 'ANOTACIÓN DE PRUEBA', fontFamily: 'helvetica', fontSize: 20, bold: true, color: '#dc2626', opacity: 1 },
  { id: 'r', pageId: 'annot', type: 'rect', x: 60, y: 360, w: 150, h: 70, color: '#2563eb', opacity: 0.45 },
  { id: 'i', pageId: 'annot', type: 'image', x: 300, y: 350, w: 120, h: 75, mime: 'image/png', bytes: Uint8Array.from(makePng(120, 75)), opacity: 1 },
]
const { bytes: outBytes, warnings } = await buildPdf({ sources: { S: { bytes: srcBytes, name: 'informe.pdf' } }, pages, anns, options: { title: 'Visual' } })
ok(warnings.length === 0, 'exportación sin avisos')
const outDoc = await pdfjs.getDocument({ data: outBytes.slice(), verbosity: 0 }).promise
ok(outDoc.numPages === pages.length, `${outDoc.numPages} páginas exportadas`)

// -------------------------------------------------------------- render Node
async function render(doc, pageNumber, rotation) {
  const pg = await doc.getPage(pageNumber)
  const viewport = pg.getViewport({ scale: SCALE, rotation })
  const canvas = createCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await pg.render({ canvasContext: ctx, canvas, viewport }).promise
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, w: canvas.width, h: canvas.height }
}
function compare(a, b) {
  assert.equal(a.w, b.w, 'anchos distintos')
  assert.equal(a.h, b.h, 'altos distintos')
  let sum = 0
  let different = 0
  let maxDiff = 0
  const n = a.w * a.h
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])
    sum += d
    if (d > 60) different++
    if (d > maxDiff) maxDiff = d
  }
  return { mean: sum / (n * 3), differentFraction: different / n, maxDiff }
}

const cases = [
  ['a0', 1, 0],
  ['a90', 1, 90],
  ['a180', 1, 180],
  ['a270', 1, 270],
  ['b0', 2, 0],
  ['b270', 2, 270],
]
const diffs = []
for (const [name, srcPage, totalRot] of cases) {
  const original = await render(srcDoc, srcPage, totalRot)
  const exported = await render(outDoc, pages.findIndex((p) => p.id === name) + 1, 0)
  const d = compare(original, exported)
  diffs.push({ name, ...d, size: `${exported.w}×${exported.h}` })
  ok(d.mean < 1.5 && d.differentFraction < 0.003, `página ${name} (origen ${srcPage} girada ${totalRot}°): idéntica a la original — diferencia media ${d.mean.toFixed(3)}/255, píxeles distintos ${(d.differentFraction * 100).toFixed(3)} %, tamaño ${exported.w}×${exported.h}`)
}

// ------------------------------------------------- anotaciones en su sitio exacto
{
  const base = await render(srcDoc, 1, 0)
  const annotated = await render(outDoc, pages.length, 0)
  const { w, h, data: a } = base
  const b = annotated.data
  const changed = (x, y) => {
    const i = (y * w + x) * 4
    return Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30
  }
  const boxCount = (x0, y0, x1, y1) => {
    let c = 0
    for (let y = Math.max(0, Math.floor(y0 * SCALE)); y < Math.min(h, Math.ceil(y1 * SCALE)); y++) {
      for (let x = Math.max(0, Math.floor(x0 * SCALE)); x < Math.min(w, Math.ceil(x1 * SCALE)); x++) if (changed(x, y)) c++
    }
    return c
  }
  const outsideCount = (rects) => {
    let c = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x / SCALE
        const py = y / SCALE
        if (rects.some((r) => px >= r.x - 2 && px <= r.x + r.w + 2 && py >= r.y - 2 && py <= r.y + r.h + 2)) continue
        if (changed(x, y)) c++
      }
    }
    return c
  }
  const t = { x: 60, y: 300, w: 300, h: 32 }
  const r = { x: 60, y: 360, w: 150, h: 70 }
  const im = { x: 300, y: 350, w: 120, h: 75 }
  const cText = boxCount(t.x, t.y, t.x + t.w, t.y + t.h)
  const cRect = boxCount(r.x, r.y, r.x + r.w, r.y + r.h)
  const cImg = boxCount(im.x, im.y, im.x + im.w, im.y + im.h)
  const outside = outsideCount([t, r, im])
  ok(cText > 400, `texto dibujado dentro de su recuadro (${cText} px modificados)`)
  ok(cRect > 4000, `rectángulo translúcido dentro de su recuadro (${cRect} px modificados)`)
  ok(cImg > 1000, `imagen dentro de su recuadro (${cImg} px modificados)`)
  ok(outside === 0, `ningún píxel modificado fuera de las anotaciones (${outside})`)
  // la imagen debe conservar el degradado: esquina superior izquierda más rojiza que la inferior derecha
  const px = (x, y) => {
    const i = (y * w + x) * 4
    return [b[i], b[i + 1], b[i + 2]]
  }
  const tl = px(Math.round((im.x + 4) * SCALE), Math.round((im.y + 4) * SCALE))
  const br = px(Math.round((im.x + im.w - 4) * SCALE), Math.round((im.y + im.h - 4) * SCALE))
  ok(br[0] > tl[0] + 20 && br[1] > tl[1] + 20, `imagen insertada con su degradado (${tl} → ${br})`)
}

// ------------------------------------- PDF exportado reabierto por pdf-lib y sin /Rotate
{
  const reopened = await PDFDocument.load(outBytes)
  ok(reopened.getPageCount() === pages.length, 'pdf-lib relee el PDF exportado')
  const rots = reopened.getPages().map((p) => p.getRotation().angle)
  ok(rots.every((a) => a === 0), 'todas las páginas exportadas tienen /Rotate 0 (rotación horneada)')
  const sizes = reopened.getPages().map((p) => p.getSize())
  ok(Math.abs(sizes[1].width - metas[0].h0) < 0.01 && Math.abs(sizes[1].height - metas[0].w0) < 0.01, 'la página girada 90° tiene ancho/alto intercambiados')
}

console.log('\nResumen de diferencias visuales:')
for (const d of diffs) console.log(`  ${d.name.padEnd(5)} ${d.size.padEnd(11)} media ${d.mean.toFixed(3)}  distintos ${(d.differentFraction * 100).toFixed(3)} %  máx ${d.maxDiff}`)
console.log(`\nVISUAL OK — ${checks} comprobaciones superadas`)
await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
