// Pruebas del motor de exportación (sin navegador): genera PDFs de prueba,
// los exporta con buildPdf y verifica el resultado releyéndolo con pdf.js.
import assert from 'node:assert/strict'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildPdf, sanitizeText } from '../src/lib/export.js'
import { drawParams, makeLineGeom, norm360, rotateAnnRect, viewSize } from '../src/lib/coords.js'

let passed = 0
function ok(cond, msg) {
  assert.ok(cond, msg)
  passed++
}
const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol

// ---------------------------------------------------------------- geometría
function mapPoint(dp, ux, uy) {
  const rad = (dp.rotate * Math.PI) / 180
  return {
    x: dp.x + ux * Math.cos(rad) - uy * Math.sin(rad),
    y: dp.y + ux * Math.sin(rad) + uy * Math.cos(rad),
  }
}
{
  const w0 = 100
  const h0 = 200
  const expected = {
    0: (x, y) => ({ x, y }),
    90: (x, y) => ({ x: y, y: w0 - x }),
    180: (x, y) => ({ x: w0 - x, y: h0 - y }),
    270: (x, y) => ({ x: h0 - y, y: x }),
  }
  for (const r of [0, 90, 180, 270]) {
    const dp = drawParams(r, w0, h0)
    const size = viewSize(w0, h0, r)
    for (const [ux, uy] of [[0, 0], [w0, 0], [0, h0], [w0, h0], [13, 77], [90, 190]]) {
      const got = mapPoint(dp, ux, uy)
      const exp = expected[r](ux, uy)
      ok(near(got.x, exp.x, 1e-9) && near(got.y, exp.y, 1e-9), `drawParams r=${r} punto (${ux},${uy}) → ${JSON.stringify(got)} vs ${JSON.stringify(exp)}`)
      ok(got.x >= -1e-9 && got.x <= size.width + 1e-9 && got.y >= -1e-9 && got.y <= size.height + 1e-9, `drawParams r=${r} dentro de la página`)
    }
  }
  // rotateAnnRect: 4 giros de 90° vuelven al origen
  let W = 200
  let H = 300
  let rect = { x: 20, y: 40, w: 60, h: 30 }
  for (let i = 0; i < 4; i++) {
    rect = rotateAnnRect(rect, W, H)
    const t = W
    W = H
    H = t
  }
  ok(rect.x === 20 && rect.y === 40 && rect.w === 60 && rect.h === 30 && W === 200 && H === 300, 'rotateAnnRect: 4 giros = identidad')
  const r1 = rotateAnnRect({ x: 20, y: 40, w: 60, h: 30 }, 200, 300)
  ok(r1.x === 230 && r1.y === 20 && r1.w === 30 && r1.h === 60, 'rotateAnnRect: un giro horario correcto')
  ok(norm360(-90) === 270 && norm360(450) === 90, 'norm360')
}

// ------------------------------------------------------------------ saneado
{
  ok(sanitizeText('Canción ñandú € — “hola” 😀 中文') === 'Canción ñandú € — “hola”  ', 'sanitizeText conserva WinAnsi y elimina lo no dibujable')
}

// -------------------------------------------------------- PDFs de prueba
const PNG_1x1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function makeSourceA() {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const p1 = doc.addPage([200, 300])
  p1.drawText('ORIGINAL-1', { x: 10, y: 280, size: 10, font })
  p1.drawRectangle({ x: 100, y: 160, width: 50, height: 50, color: rgb(0.9, 0.8, 0.1) })
  const p2 = doc.addPage([400, 200])
  p2.drawText('MARKER', { x: 10, y: 20, size: 10, font })
  p2.setRotation(degrees(90))
  return new Uint8Array(await doc.save())
}

async function makeSourceB() {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const p = doc.addPage([300, 300])
  p.drawText('CROPBOX', { x: 60, y: 120, size: 12, font })
  p.setCropBox(50, 40, 200, 180)
  return new Uint8Array(await doc.save())
}

// ------------------------------------------------------------ buildPdf real
const bytesA = await makeSourceA()
const bytesB = await makeSourceB()
const docsA = await pdfjs.getDocument({ data: bytesA.slice(), verbosity: 0 }).promise
const docsB = await pdfjs.getDocument({ data: bytesB.slice(), verbosity: 0 }).promise
const pageA1 = await docsA.getPage(1)
const pageA2 = await docsA.getPage(2)
const pageB1 = await docsB.getPage(1)
const metaA1 = { w0: pageA1.view[2] - pageA1.view[0], h0: pageA1.view[3] - pageA1.view[1], srcRotate: pageA1.rotate, view: [...pageA1.view] }
const metaA2 = { w0: pageA2.view[2] - pageA2.view[0], h0: pageA2.view[3] - pageA2.view[1], srcRotate: pageA2.rotate, view: [...pageA2.view] }
const metaB1 = { w0: pageB1.view[2] - pageB1.view[0], h0: pageB1.view[3] - pageB1.view[1], srcRotate: pageB1.rotate, view: [...pageB1.view] }
ok(metaA1.w0 === 200 && metaA1.h0 === 300 && metaA1.srcRotate === 0, 'meta A1')
ok(metaA2.w0 === 400 && metaA2.h0 === 200 && metaA2.srcRotate === 90, 'meta A2 (rotada 90)')
ok(metaB1.w0 === 200 && metaB1.h0 === 180 && metaB1.view[0] === 50 && metaB1.view[1] === 40, 'meta B1 (CropBox)')

const page = (id, meta, rot, sourceId, srcIndex) => ({ id, sourceId, srcIndex, blank: false, rot, ...meta })
const pages = [
  page('p1', metaA1, 0, 'A', 0), // 200x300
  page('p2', metaA1, 90, 'A', 0), // 300x200
  page('p3', metaA2, 0, 'A', 1), // 200x400 (origen ya rotado 90)
  page('p4', metaA2, 90, 'A', 1), // 180 -> 400x200
  page('p5', metaA2, 270, 'A', 1), // 360 -> 400x200
  page('p6', metaB1, 0, 'B', 0), // 200x180 con CropBox desplazado
  page('p7', metaB1, 270, 'B', 0), // 180x200
  { id: 'p8', sourceId: null, srcIndex: -1, blank: true, rot: 0, w0: 595.28, h0: 841.89, srcRotate: 0, view: null },
  page('p9', metaA1, 180, 'A', 0), // 200x300
]

const anns = [
  { id: 'a1', pageId: 'p1', type: 'text', x: 20, y: 30, w: 160, h: 20, text: 'Hola mundo', fontFamily: 'helvetica', fontSize: 14, bold: false, color: '#ff0000', opacity: 1 },
  { id: 'a2', pageId: 'p1', type: 'rect', x: 100, y: 150, w: 60, h: 40, color: '#facc15', opacity: 0.5 },
  { id: 'a3', pageId: 'p1', type: 'image', x: 120, y: 220, w: 40, h: 30, mime: 'image/png', bytes: Uint8Array.from(Buffer.from(PNG_1x1, 'base64')), opacity: 1 },
  { id: 'a4', pageId: 'p2', type: 'text', x: 10, y: 12, w: 120, h: 40, text: 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda', fontFamily: 'times', fontSize: 12, bold: true, color: '#0000ff', opacity: 1 },
  { id: 'a5', pageId: 'p3', type: 'text', x: 15, y: 20, w: 170, h: 20, text: 'Canción ñandú € — “hola” 😀 中文', fontFamily: 'courier', fontSize: 11, bold: false, color: '#008000', opacity: 1 },
  { id: 'a6', pageId: 'p6', type: 'text', x: 10, y: 10, w: 150, h: 20, text: 'CROP', fontFamily: 'helvetica', fontSize: 10, bold: false, color: '#000000', opacity: 1 },
  { id: 'a7', pageId: 'p7', type: 'text', x: 10, y: 12, w: 150, h: 20, text: 'ROT270', fontFamily: 'helvetica', fontSize: 10, bold: false, color: '#000000', opacity: 1 },
  { id: 'a8', pageId: 'p9', type: 'text', x: 12, y: 14, w: 150, h: 20, text: 'ROT180', fontFamily: 'helvetica', fontSize: 10, bold: false, color: '#000000', opacity: 1 },
  // anotación rota a propósito: debe generar un aviso, no romper la exportación
  { id: 'bad', pageId: 'p9', type: 'image', x: 0, y: 0, w: 10, h: 10, mime: 'image/png', bytes: new Uint8Array([1, 2, 3]), opacity: 1 },
  // línea sobre la página en blanco (que no tiene contenido original)
  { id: 'line1', pageId: 'p8', type: 'line', ...makeLineGeom(20, 40, 140, 100), color: '#112233', thickness: 3, opacity: 1 },
  // rectángulo con borde
  { id: 'border1', pageId: 'p8', type: 'rect', x: 300, y: 500, w: 120, h: 60, color: '#ffffff', opacity: 0.2, borderColor: '#ff0000', borderWidth: 4 },
]

const { bytes, warnings } = await buildPdf({
  sources: { A: { bytes: bytesA, name: 'a.pdf' }, B: { bytes: bytesB, name: 'b.pdf' } },
  pages,
  anns,
  options: {
    title: 'Prueba',
    metadata: { title: 'Prueba', author: 'Cristian Camilo', subject: 'Documento de prueba', keywords: 'pdf, pruebas' },
    watermark: { text: 'BORRADOR', size: 40, opacity: 0.3, color: '#7f7f7f' },
    pageNumbers: { enabled: true, format: 'Página {n} de {total}', position: 'right', size: 10, color: '#444444' },
    footer: { text: '{title} · pág. {n}/{total}', position: 'footer', align: 'left', size: 9, color: '#222222' },
  },
})
ok(bytes instanceof Uint8Array && bytes.length > 1000, 'buildPdf devuelve bytes')
ok(warnings.length === 1 && /anotación/i.test(warnings[0]), `avisos: se esperaba 1 aviso por la imagen rota, hay ${warnings.length}: ${warnings.join(' | ')}`)

// Releer el resultado con pdf.js
const out = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise
ok(out.numPages === 9, `numPages = ${out.numPages}`)

const expectedSizes = [
  ['p1', 200, 300],
  ['p2', 300, 200],
  ['p3', 200, 400],
  ['p4', 400, 200],
  ['p5', 400, 200],
  ['p6', 200, 180],
  ['p7', 180, 200],
  ['p8', 595.28, 841.89],
  ['p9', 200, 300],
]
async function textItems(n) {
  const p = await out.getPage(n)
  const tc = await p.getTextContent()
  return { p, items: tc.items.filter((it) => it.str !== undefined) }
}
for (let i = 0; i < expectedSizes.length; i++) {
  const [name, w, h] = expectedSizes[i]
  const p = await out.getPage(i + 1)
  const vp = p.getViewport({ scale: 1 })
  ok(p.rotate === 0, `${name}: rotación horneada (rotate=${p.rotate})`)
  ok(near(vp.width, w, 0.05) && near(vp.height, h, 0.05), `${name}: tamaño ${vp.width}x${vp.height}, esperado ${w}x${h}`)
}

const findText = (items, needle) => items.find((it) => it.str.includes(needle))

// Página 1: texto, rectángulo e imagen, más el contenido original y la marca de agua
{
  const { items } = await textItems(1)
  const hola = findText(items, 'Hola mundo')
  ok(hola, 'p1: contiene "Hola mundo"')
  ok(near(hola.transform[4], 20, 0.6), `p1: x del texto = ${hola.transform[4]}`)
  ok(near(hola.transform[5], 300 - (30 + 14 * 0.85), 0.6), `p1: línea base y = ${hola.transform[5]}`)
  ok(findText(items, 'ORIGINAL-1'), 'p1: conserva el contenido original')
  ok(findText(items, 'BORRADOR'), 'p1: contiene la marca de agua')
  const pn = findText(items, 'Página 1 de 9')
  ok(pn, 'p1: contiene el número de página')
  ok(near(pn.transform[4], 200 - pn.width - 22, 1), `p1: numeración alineada a la derecha (x=${pn.transform[4].toFixed(1)}, ancho=${pn.width.toFixed(1)})`)
}

// Página 2: rotación del usuario 90 + ajuste de líneas + fuente Times Bold
{
  const { items } = await textItems(2)
  const lines = items.filter((it) => /Alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda/.test(it.str) && !it.str.includes('ORIGINAL') && !it.str.includes('BORRADOR'))
  ok(lines.length >= 3, `p2: el texto largo se partió en ${lines.length} líneas`)
  ok(lines.every((l) => l.transform[4] >= 9.9 && l.transform[4] + l.width <= 10 + 120 + 1), 'p2: todas las líneas caben en el ancho del cuadro')
  const ys = lines.map((l) => l.transform[5])
  for (let i = 1; i < ys.length; i++) ok(near(ys[i - 1] - ys[i], 12 * 1.25, 0.6), 'p2: interlineado = 1.25 × tamaño')
  ok(lines.every((l) => l.transform[4] >= 10 - 0.6), 'p2: x de líneas')
}

// Página 3: origen con /Rotate 90 → el marcador original debe quedar rotado y colocado
{
  const { items } = await textItems(3)
  const marker = findText(items, 'MARKER')
  ok(marker, 'p3: contiene el marcador original')
  // fuente: (10, 20) en página 400x200 rotada 90 ⇒ (uy, w0-ux) = (20, 390)
  ok(near(marker.transform[4], 20, 0.7) && near(marker.transform[5], 390, 0.7), `p3: marcador rotado en (${marker.transform[4].toFixed(1)}, ${marker.transform[5].toFixed(1)})`)
  ok(Math.abs(marker.transform[1]) > 0.9, `p3: el texto original quedó girado (b=${marker.transform[1].toFixed(2)})`)
  const joined = items.map((it) => it.str).join('')
  ok(joined.includes('Canción ñandú € — “hola”'), `p3: acentos y símbolos WinAnsi conservados (texto extraído: ${JSON.stringify(joined)})`)
  ok(!joined.includes('😀') && !joined.includes('中文'), 'p3: sin caracteres no dibujables')
  const txt = findText(items, 'Canci')
  ok(txt, 'p3: texto acentuado presente')
  ok(near(txt.transform[4], 15, 0.6) && near(txt.transform[5], 400 - (20 + 11 * 0.85), 0.6), `p3: posición del texto (${txt.transform[4].toFixed(1)}, ${txt.transform[5].toFixed(1)})`)
}

// Página 4: /Rotate 90 + 90 usuario = 180
{
  const { items } = await textItems(4)
  const marker = findText(items, 'MARKER')
  ok(marker, 'p4: contiene el marcador')
  // 180: (w0-ux, h0-uy) = (400-10, 200-20) = (390, 180)
  ok(near(marker.transform[4], 390, 0.7) && near(marker.transform[5], 180, 0.7), `p4: marcador en (${marker.transform[4].toFixed(1)}, ${marker.transform[5].toFixed(1)})`)
}
// Página 5: /Rotate 90 + 270 usuario = 0 (sin rotación)
{
  const { items } = await textItems(5)
  const marker = findText(items, 'MARKER')
  ok(marker && near(marker.transform[4], 10, 0.7) && near(marker.transform[5], 20, 0.7), `p5: marcador sin rotación en (${marker?.transform[4].toFixed(1)}, ${marker?.transform[5].toFixed(1)})`)
}

// Página 6: CropBox desplazado (50,40)-(250,220)
{
  const { items } = await textItems(6)
  const cropSrc = findText(items, 'CROPBOX')
  ok(cropSrc, 'p6: contenido del CropBox presente')
  ok(near(cropSrc.transform[4], 10, 1) && near(cropSrc.transform[5], 120 - 40, 1), `p6: contenido recolocado al origen del CropBox (${cropSrc.transform[4].toFixed(1)}, ${cropSrc.transform[5].toFixed(1)})`)
  const crop = items.find((it) => it.str.trim() === 'CROP')
  ok(crop && near(crop.transform[4], 10, 0.6) && near(crop.transform[5], 180 - (10 + 10 * 0.85), 0.6), `p6: anotación en su sitio (${crop?.transform[4].toFixed(1)}, ${crop?.transform[5].toFixed(1)})`)
}

// Página 7: CropBox + rotación 270
{
  const { items } = await textItems(7)
  const crop = items.find((it) => it.str.trim() === 'ROT270')
  ok(crop && near(crop.transform[4], 10, 0.6) && near(crop.transform[5], 200 - (12 + 10 * 0.85), 0.6), `p7: anotación en página rotada 270 (${crop?.transform[4]?.toFixed(1)}, ${crop?.transform[5]?.toFixed(1)})`)
  const cropSrc = findText(items, 'CROPBOX')
  ok(cropSrc, 'p7: contenido original presente')
  // 270: (h0-uy', ux') con coordenadas relativas al CropBox (origen abajo-izquierda): texto en (60-50, 120-40) = (10, 80) ⇒ (180-80, 10) = (100, 10)
  ok(near(cropSrc.transform[4], 100, 1) && near(cropSrc.transform[5], 10, 1), `p7: contenido rotado 270 en (${cropSrc.transform[4].toFixed(1)}, ${cropSrc.transform[5].toFixed(1)})`)
}

// Página 8: en blanco + numeración + marca de agua + pie de texto + línea + rectángulo con borde
{
  const { p, items } = await textItems(8)
  const num = findText(items, 'Página 8 de 9')
  ok(num, 'p8: numeración presente en página en blanco')
  ok(near(num.transform[5], 22 + 15, 0.6), `p8: la numeración sube para no solaparse con el pie (y=${num.transform[5].toFixed(1)})`)
  ok(findText(items, 'BORRADOR'), 'p8: marca de agua presente')
  const foot = findText(items, 'Prueba · pág. 8/9')
  ok(foot, 'p8: pie de texto libre con {title}, {n} y {total} presente')
  ok(near(foot.transform[4], 22, 0.6) && near(foot.transform[5], 22, 0.6), `p8: pie alineado a la izquierda abajo (${foot.transform[4].toFixed(1)}, ${foot.transform[5].toFixed(1)})`)
  const ops = await p.getOperatorList()
  ok(ops.fnArray.includes(pdfjs.OPS.constructPath), 'p8: la línea y el borde se dibujan como trazos vectoriales')
}

// Pie/encabezado en la parte superior y centrado
{
  const header = await buildPdf({
    sources: { A: { bytes: bytesA, name: 'a.pdf' } },
    pages: [page('h1', metaA1, 0, 'A', 0)],
    anns: [],
    options: { footer: { text: 'ENCABEZADO {n}/{total}', position: 'header', align: 'center', size: 8, color: '#000000' } },
  })
  const hd = await pdfjs.getDocument({ data: header.bytes.slice(), verbosity: 0 }).promise
  const hp = await hd.getPage(1)
  const hitems = (await hp.getTextContent()).items.filter((it) => it.str !== undefined)
  const h = findText(hitems, 'ENCABEZADO 1/1')
  ok(h, 'encabezado de texto libre presente')
  ok(near(h.transform[5], 300 - 22 - 8, 0.8), `encabezado situado arriba (y=${h.transform[5].toFixed(1)})`)
  ok(near(h.transform[4] + h.width / 2, 100, 1.5), `encabezado centrado (centro=${(h.transform[4] + h.width / 2).toFixed(1)})`)
  const c = await PDFDocument.load(header.bytes)
  ok(c.getTitle() === 'Documento editado' && !c.getAuthor(), 'metadatos por defecto cuando no se indican')
}

// Metadatos del documento
{
  const reopenedMeta = await PDFDocument.load(bytes)
  ok(reopenedMeta.getTitle() === 'Prueba', 'título del documento')
  ok(reopenedMeta.getAuthor() === 'Cristian Camilo', 'autor del documento')
  ok(reopenedMeta.getSubject() === 'Documento de prueba', 'asunto del documento')
  ok((reopenedMeta.getKeywords() || '').includes('pruebas'), 'palabras clave del documento')
}

// Página 9: rotación 180 del usuario
{
  const { items } = await textItems(9)
  const rot = findText(items, 'ROT180')
  ok(rot && near(rot.transform[4], 12, 0.6) && near(rot.transform[5], 300 - (14 + 10 * 0.85), 0.6), 'p9: anotación colocada correctamente')
  const orig = findText(items, 'ORIGINAL-1')
  // 180: (w0-ux, h0-uy) = (200-10, 300-280) = (190, 20)
  ok(orig && near(orig.transform[4], 190, 0.7) && near(orig.transform[5], 20, 0.7), `p9: contenido original rotado 180 en (${orig?.transform[4].toFixed(1)}, ${orig?.transform[5].toFixed(1)})`)
}

// Salida determinista en tamaño y reabrible por pdf-lib
const reopened = await PDFDocument.load(bytes)
ok(reopened.getPageCount() === 9, 'pdf-lib puede releer el PDF generado')
ok(new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-', 'cabecera %PDF-')

console.log(`OK — ${passed} comprobaciones superadas`)
