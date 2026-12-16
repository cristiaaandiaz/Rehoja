// Prueba end-to-end real: abre la app compilada en Chrome (headless), simula
// el flujo completo de edición y verifica el PDF descargado.
// Uso: npm run build && node test/e2e.mjs   (o `npm run test:e2e`)
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { findChrome } from './chrome.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'editor-pdf-e2e-'))
const PORT = 4173
const URL = `http://localhost:${PORT}/`
const CHROME = findChrome()

let checks = 0
const ok = (cond, msg) => {
  assert.ok(cond, msg)
  checks++
  console.log('  ✓ ' + msg)
}
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol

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
      raw[o] = (x * 2) % 256
      raw[o + 1] = (y * 3) % 256
      raw[o + 2] = 180
    }
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))])
}

// ------------------------------------------------------------------- fixtures
async function makePdf(file, pageTexts, { form = false } = {}) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold)
  for (const [i, label] of pageTexts.entries()) {
    const p = doc.addPage([595.28, 841.89])
    p.drawRectangle({ x: 0, y: 760, width: 595.28, height: 82, color: rgb(0.11, 0.2, 0.42) })
    p.drawText(label, { x: 48, y: 790, size: 22, font: fontBold, color: rgb(1, 1, 1) })
    for (let l = 0; l < 14; l++) {
      p.drawText(`Párrafo de relleno ${i + 1}.${l + 1} — mueva, gire y edite este documento de prueba.`, {
        x: 48,
        y: 700 - l * 26,
        size: 12,
        font,
        color: rgb(0.15, 0.17, 0.22),
      })
    }
  }
  if (form) {
    // Formulario AcroForm en la primera página para probar el rellenado desde la UI.
    const p = doc.getPage(0)
    const f = doc.getForm()
    const nombre = f.createTextField('nombre completo')
    nombre.addToPage(p, { x: 300, y: 690, width: 240, height: 24 })
    const acepto = f.createCheckBox('acepto')
    acepto.addToPage(p, { x: 48, y: 300, width: 16, height: 16 })
    const color = f.createDropdown('color')
    color.addOptions(['Rojo', 'Verde', 'Azul'])
    color.addToPage(p, { x: 130, y: 300, width: 100, height: 22 })
    const plan = f.createRadioGroup('plan')
    plan.addOptionToPage('Basico', p, { x: 300, y: 300, width: 15, height: 15 })
    plan.addOptionToPage('Pro', p, { x: 360, y: 300, width: 15, height: 15 })
  }
  await fs.writeFile(file, await doc.save())
}

const fix1 = path.join(tmp, 'fixture-uno.pdf')
const fix2 = path.join(tmp, 'fixture-dos.pdf')
const png = path.join(tmp, 'imagen.png')
await makePdf(fix1, ['FIXTURE-UNO-PAGINA-1', 'FIXTURE-UNO-PAGINA-2'], { form: true })
await makePdf(fix2, ['FIXTURE-DOS'])
await fs.writeFile(png, makePng(160, 100))
const pngB64 = pngBase64(await fs.readFile(png))
function pngBase64(buf) {
  return buf.toString('base64')
}

// ------------------------------------------------------------- servidor Vite
const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: root,
  stdio: 'ignore',
  windowsHide: true,
})
async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(URL)
      if (res.ok) return
    } catch {
      /* aún arrancando */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('El servidor de vista previa no arrancó')
}

let browser
const errors = []
try {
  await waitServer()
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
  })

  await page.goto(URL, { waitUntil: 'load' })
  await page.waitForSelector('.welcome')
  ok(await page.getByRole('button', { name: 'Abrir PDF' }).first().isVisible(), 'pantalla de bienvenida visible')

  // ---------------------------------------------------------------- abrir PDF
  const pdfInputs = page.locator('input[type=file][accept="application/pdf,.pdf"]')
  await pdfInputs.first().setInputFiles(fix1)
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 2)
  await page.waitForSelector('.busy-overlay', { state: 'detached' })
  await page.waitForSelector('.page-loading', { state: 'detached' })
  await page.waitForFunction(() => {
    const c = document.querySelector('.page-item canvas')
    return c && c.width > 50
  })
  await page.waitForTimeout(300)
  ok(true, 'PDF abierto: 2 páginas y miniaturas renderizadas')

  // el canvas principal tiene contenido real (no está en blanco)
  const nonWhite = await page.evaluate(() => {
    const c = document.querySelector('.page-canvas')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200) n++
    return n
  })
  ok(nonWhite > 500, `canvas principal con contenido (${nonWhite} píxeles no blancos)`)
  const zoom0 = await page.locator('.zoom-label').innerText()
  ok(/^\d+%$/.test(zoom0), 'indicador de zoom visible: ' + zoom0)
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('=')
  await page.waitForFunction((z) => document.querySelector('.zoom-label')?.textContent !== z, zoom0)
  const zoomIn = await page.locator('.zoom-label').innerText()
  await page.keyboard.press('-')
  await page.waitForFunction((z) => document.querySelector('.zoom-label')?.textContent !== z, zoomIn)
  const zoomOut = await page.locator('.zoom-label').innerText()
  const fitPct = await page.evaluate(() => Math.round(((document.querySelector('.stage').clientWidth - 96) / 595.28) * 100) + '%')
  await page.keyboard.press('0')
  await page.waitForFunction((z) => document.querySelector('.zoom-label')?.textContent === z, fitPct)
  ok(zoomIn !== zoom0 && zoomOut !== zoomIn && fitPct !== zoomIn, `atajos de zoom + / - / 0 (${zoom0} → ${zoomIn} → ${zoomOut} → ${fitPct})`)

  // ------------------------------------------------------ rellenar formulario
  const formPanel = page.locator('.form-section')
  ok(await formPanel.getByLabel('nombre completo').isVisible(), 'panel de formulario detectado automáticamente')
  await formPanel.getByLabel('nombre completo').fill('Cristian Díaz')
  await formPanel.getByLabel('acepto').check()
  await formPanel.getByLabel('color').selectOption('Verde')
  await formPanel.getByLabel('plan').selectOption('Pro')
  ok((await formPanel.getByLabel('nombre completo').inputValue()) === 'Cristian Díaz' && (await formPanel.getByLabel('acepto').isChecked()), 'campos de texto y casilla rellenados desde el inspector')
  ok((await formPanel.getByLabel('color').inputValue()) === 'Verde' && (await formPanel.getByLabel('plan').inputValue()) === 'Pro', 'desplegable y opción de radio seleccionados')

  // -------------------------------------------------------------- añadir texto
  // Zona visible de la página dentro del viewport (el zoom de ajuste puede hacer la página más grande que la ventana).
  const vpSize = page.viewportSize()
  const visiblePart = async () => {
    const b = await page.locator('.ann-layer').boundingBox()
    return {
      x1: Math.max(b.x, 0),
      y1: Math.max(b.y, 62),
      x2: Math.min(b.x + b.width, vpSize.width - 8),
      y2: Math.min(b.y + b.height, vpSize.height - 84),
    }
  }
  await page.getByRole('button', { name: 'Texto', exact: true }).click()
  const layer = page.locator('.ann-layer')
  let vis = await visiblePart()
  await page.mouse.click(vis.x1 + (vis.x2 - vis.x1) * 0.18, vis.y1 + (vis.y2 - vis.y1) * 0.12)
  await page.waitForSelector('.ann-text')
  await page.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA')
  await page.keyboard.type('Hola desde E2E', { delay: 4 })
  await page.waitForFunction(() => document.querySelector('.ann-text')?.textContent === 'Hola desde E2E')
  ok(true, 'texto añadido y editado desde el inspector')
  ok((await page.locator('.tool.active').innerText()).includes('Seleccionar'), 'la herramienta vuelve a «Seleccionar» tras colocar el texto')

  // arrastrar el texto
  const t0 = await page.locator('.ann-text').boundingBox()
  await page.mouse.move(t0.x + 30, t0.y + t0.height / 2)
  await page.mouse.down()
  await page.mouse.move(t0.x + 90, t0.y + t0.height / 2 + 40, { steps: 6 })
  await page.mouse.up()
  const t1 = await page.locator('.ann-text').boundingBox()
  ok(t1.x > t0.x + 35 && t1.y > t0.y + 25, `texto arrastrado (${Math.round(t1.x - t0.x)}px, ${Math.round(t1.y - t0.y)}px)`)

  // cambiar color y tamaño desde el inspector
  await page.locator('.inspector input[type=color]').first().evaluate((el) => {
    el.focus()
  })
  await page.locator('.inspector input[type=number]').first().fill('26')
  await page.locator('.inspector input[type=number]').first().blur()
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.ann-text')).fontSize) > 20)
  ok(true, 'tamaño de fuente aplicado desde el inspector')

  // ---------------------------------------------------------- dibujar rectángulo
  await page.getByRole('button', { name: 'Rectángulo', exact: true }).click()
  vis = await visiblePart()
  const vx = vis.x1 + (vis.x2 - vis.x1) * 0.55
  const vy = vis.y1 + (vis.y2 - vis.y1) * 0.55
  await page.mouse.move(vx, vy)
  await page.mouse.down()
  await page.mouse.move(vx + 150, vy + 90, { steps: 8 })
  await page.mouse.up()
  await page.waitForSelector('.ann-rect')
  const rBox = await page.locator('.ann-rect').boundingBox()
  ok(rBox.width > 100 && rBox.height > 60, `rectángulo dibujado (${Math.round(rBox.width)}×${Math.round(rBox.height)}px)`)

  // -------------------------------------------------------------- insertar imagen
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Imagen', exact: true }).click()])
  await chooser.setFiles(png)
  await page.waitForSelector('.ann-image img')
  await page.waitForFunction(() => {
    const i = document.querySelector('.ann-image img')
    return i && i.complete && i.naturalWidth === 160
  })
  await page.locator('.ann-image').scrollIntoViewIfNeeded()
  await page.waitForTimeout(150)
  const iBox = await page.locator('.ann-image').boundingBox()
  ok(iBox.width > 30 && iBox.height > 20, `imagen insertada (${Math.round(iBox.width)}×${Math.round(iBox.height)}px)`)

  // mover la imagen y redimensionarla con el tirador sureste
  const i1 = iBox
  await page.mouse.move(i1.x + i1.width / 2, i1.y + i1.height / 2)
  await page.mouse.down()
  await page.mouse.move(i1.x + i1.width / 2 + 30, i1.y + i1.height / 2 + 30, { steps: 5 })
  await page.mouse.up()
  const i2 = await page.locator('.ann-image').boundingBox()
  ok(i2.x > i1.x + 15 && i2.y > i1.y + 15, 'imagen movida')
  const se = await page.locator('.ann-image .handle-se').boundingBox()
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2)
  await page.mouse.down()
  await page.mouse.move(se.x + 40, se.y + 25, { steps: 5 })
  await page.mouse.up()
  const i3 = await page.locator('.ann-image').boundingBox()
  ok(i3.width > i2.width + 15 && i3.height > i2.height + 8, `imagen redimensionada (${Math.round(i3.width)}×${Math.round(i3.height)}px)`)

  // ------------------------------------------------------- página en blanco + undo/redo
  await page.getByRole('button', { name: 'Página en blanco' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 3)
  ok((await page.locator('.thumb-blank').count()) === 1, 'página en blanco añadida')
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 2)
  ok(true, 'deshacer elimina la página en blanco')
  await page.keyboard.press('Control+y')
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 3)
  ok(true, 'rehacer restaura la página en blanco')

  // ------------------------------------------------------------ rotar página 1
  await page.locator('.page-item').first().locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 1 de 3'))
  await page.waitForSelector('.page-loading', { state: 'detached' })
  const f0 = await page.locator('.page-frame').boundingBox()
  await page.locator('.page-item').first().hover()
  await page.locator('.page-item').first().locator('button[title="Rotar a la derecha"]').click()
  await page.waitForFunction((w) => document.querySelector('.page-frame').getBoundingClientRect().width > w + 20, f0.width)
  await page.waitForSelector('.page-loading', { state: 'detached' })
  const f1 = await page.locator('.page-frame').boundingBox()
  ok(f1.width > f0.width && f1.height < f0.height, `página rotada 90° (${Math.round(f0.width)}×${Math.round(f0.height)} → ${Math.round(f1.width)}×${Math.round(f1.height)})`)
  const tAfterRot = await page.locator('.ann-text').boundingBox()
  ok(tAfterRot.x >= f1.x - 3 && tAfterRot.y >= f1.y - 3 && tAfterRot.x + tAfterRot.width <= f1.x + f1.width + 3, 'las anotaciones siguen dentro de la página tras rotar')
  ok(await page.locator('.ann-rect').count() === 1 && await page.locator('.ann-image').count() === 1, 'rectángulo e imagen siguen presentes tras rotar')

  // ------------------------------------------------ deseleccionar + eliminar con Supr + undo
  await page.keyboard.press('Escape') // deselecciona
  await page.waitForFunction(() => document.querySelectorAll('.ann.selected').length === 0)
  await page.locator('.ann-rect').scrollIntoViewIfNeeded()
  await page.waitForTimeout(150)
  const rect0 = await page.locator('.ann-rect').boundingBox()
  await page.mouse.click(rect0.x + rect0.width / 2, rect0.y + rect0.height / 2)
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect.selected').length === 1)
  await page.keyboard.press('Delete')
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 0)
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 1)
  ok(true, 'Supr elimina la anotación seleccionada y Ctrl+Z la recupera')

  // --------------------------------------- resaltador, borde, flechas, duplicar
  await page.getByRole('button', { name: 'Resaltador', exact: true }).click()
  vis = await visiblePart()
  const hx = vis.x1 + (vis.x2 - vis.x1) * 0.14
  const hy = vis.y1 + (vis.y2 - vis.y1) * 0.72
  await page.mouse.move(hx, hy)
  await page.mouse.down()
  await page.mouse.move(hx + 130, hy + 38, { steps: 6 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 2)
  ok((await page.locator('.ann-rect.selected').count()) === 1, 'resaltador crea un rectángulo translúcido seleccionado')
  const rectSection = page.locator('.insp-section', { hasText: 'Rectángulo / Resaltado' })
  await rectSection.locator('input[type=range]').nth(1).evaluate((el) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    set.call(el, '6')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.waitForFunction(() => {
    const el = document.querySelector('.ann-rect.selected')
    return el && parseFloat(getComputedStyle(el).borderTopWidth) >= 5
  })
  ok(true, 'borde y grosor aplicados al rectángulo desde el inspector')

  // Flechas: 1 pt; con Shift, 10 pt. Ctrl+D duplica y Ctrl+Z lo deshace.
  await page.evaluate(() => document.activeElement?.blur())
  const n0 = await page.locator('.ann-rect.selected').boundingBox()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction((x) => document.querySelector('.ann-rect.selected').getBoundingClientRect().x > x + 0.5, n0.x)
  const n1 = await page.locator('.ann-rect.selected').boundingBox()
  await page.keyboard.press('Shift+ArrowDown')
  await page.waitForFunction((y) => document.querySelector('.ann-rect.selected').getBoundingClientRect().y > y + 6, n1.y)
  const n2 = await page.locator('.ann-rect.selected').boundingBox()
  ok(n2.x > n0.x && n2.y > n1.y + 6, `flechas mueven la anotación (${(n2.x - n0.x).toFixed(1)}px, ${(n2.y - n0.y).toFixed(1)}px)`)
  await page.keyboard.press('Control+d')
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 3)
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 2)
  ok(true, 'Ctrl+D duplica la anotación y Ctrl+Z deshace el duplicado')

  // Copiar en la página 1 y pegar en la página 2.
  await page.keyboard.press('Escape')
  await page.locator('.ann-rect').nth(1).click()
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect.selected').length === 1)
  await page.keyboard.press('Control+c')
  await page.locator('.page-item').nth(1).locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 2 de 3'))
  await page.waitForSelector('.page-loading', { state: 'detached' })
  await page.keyboard.press('Control+v')
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 1)
  ok(true, 'Ctrl+C / Ctrl+V copia una anotación a otra página')
  await page.locator('.page-item').first().locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 1 de 3'))
  await page.waitForSelector('.page-loading', { state: 'detached' })
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 2)
  ok((await page.locator('.ann-rect').count()) === 2, 'la página 1 conserva sus dos rectángulos')

  // ------------------------------------------------------------- línea
  await page.getByRole('button', { name: 'Línea', exact: true }).click()
  vis = await visiblePart()
  const lx = vis.x1 + (vis.x2 - vis.x1) * 0.2
  const ly = vis.y1 + (vis.y2 - vis.y1) * 0.36
  await page.mouse.move(lx, ly)
  await page.mouse.down()
  await page.mouse.move(lx + 110, ly + 55, { steps: 6 })
  await page.mouse.up()
  await page.waitForSelector('.ann-line')
  const lineBox = await page.locator('.ann-line').boundingBox()
  ok(lineBox.width > 80 && lineBox.height > 35, `línea dibujada (${Math.round(lineBox.width)}×${Math.round(lineBox.height)}px)`)
  ok(await page.locator('.insp-section', { hasText: 'Grosor' }).isVisible(), 'inspector de línea con color, opacidad y grosor')

  // ------------------------------------------- pegar una imagen del portapapeles
  await page.evaluate((b64) => {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const file = new File([bytes], 'portapapeles.png', { type: 'image/png' })
    const dt = new DataTransfer()
    dt.items.add(file)
    window.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }))
  }, pngB64)
  await page.waitForFunction(() => document.querySelectorAll('.ann-image').length === 2)
  ok(true, 'Ctrl+V pega una imagen del portapapeles en la página actual')
  await page.keyboard.press('Escape')

  // --------------------------------------------------- marca de agua y numeración
  await page.getByPlaceholder('p. ej. CONFIDENCIAL').fill('E2E-MARCA')
  await page.locator('.switch').click()
  ok(await page.locator('.switch input').isChecked(), 'numeración de páginas activada')
  await page.getByPlaceholder('p. ej. {title} · {n}/{total}').fill('{title} · pág. {n}/{total}')
  const metaSection = page.locator('.insp-section', { hasText: 'Metadatos del PDF' })
  await metaSection.locator('input[type=text]').nth(0).fill('Informe E2E')
  await metaSection.locator('input[type=text]').nth(1).fill('Cristian Díaz')
  await metaSection.locator('input[type=text]').nth(2).fill('Pruebas de Rehoja')
  await metaSection.locator('input[type=text]').nth(3).fill('e2e, rehoja, pdf')
  ok(true, 'pie de página con variables y metadatos configurados')

  // ------------------------------------------------------- unir segundo PDF
  await pdfInputs.nth(1).setInputFiles(fix2)
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 4)
  await page.waitForSelector('.busy-overlay', { state: 'detached' })
  ok(true, 'segundo PDF añadido (4 páginas en total)')

  // ------------------------------------------ selección múltiple de páginas
  const pageItems = page.locator('.page-item')
  const bulk = page.locator('.bulk-actions button')
  await pageItems.nth(0).locator('.thumb-box').click()
  await pageItems.nth(1).locator('.thumb-box').click({ modifiers: ['Control'] })
  await pageItems.nth(2).locator('.thumb-box').click({ modifiers: ['Control'] })
  await page.waitForFunction(() => document.querySelectorAll('.page-item.selected').length === 3)
  ok((await page.locator('.bulk-count').innerText()) === '3 seleccionadas', 'Ctrl+clic selecciona varias páginas y muestra la barra de acciones')

  const [dlSel] = await Promise.all([page.waitForEvent('download'), bulk.nth(2).click()])
  ok(dlSel.suggestedFilename() === 'fixture-uno-seleccion.pdf', 'exportar selección usa el sufijo -seleccion: ' + dlSel.suggestedFilename())
  const selPath = path.join(tmp, 'seleccion.pdf')
  await dlSel.saveAs(selPath)
  await page.waitForSelector('.busy-overlay', { state: 'detached' })
  const selDoc = await pdfjs.getDocument({ data: new Uint8Array(await fs.readFile(selPath)).slice(), verbosity: 0 }).promise
  ok(selDoc.numPages === 3, `el PDF de la selección contiene solo las 3 páginas elegidas (${selDoc.numPages})`)
  const selTexts = []
  for (let i = 1; i <= 3; i++) selTexts.push((await (await selDoc.getPage(i)).getTextContent()).items.map((it) => it.str).join(' '))
  ok(selTexts[2].includes('FIXTURE-UNO-PAGINA-2') && !selTexts.join(' ').includes('FIXTURE-DOS'), 'la exportación parcial excluye las páginas no seleccionadas')
  ok(selTexts[0].includes('Informe E2E · pág. 1/3') && selTexts[0].includes('Cristian Díaz'), 'la exportación parcial conserva el pie de página y el formulario rellenado')

  // Eliminar las páginas seleccionadas y recuperarlas con Ctrl+Z.
  await bulk.nth(3).click()
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 1)
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 4)
  ok(true, 'eliminar varias páginas seleccionadas a la vez y recuperarlas con Ctrl+Z')

  // Rotar en bloque las páginas 2 y 3 (Shift+clic) y deshacer.
  await pageItems.nth(1).locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 2 de 4'))
  await pageItems.nth(2).locator('.thumb-box').click({ modifiers: ['Shift'] })
  await page.waitForFunction(() => document.querySelectorAll('.page-item.selected').length === 2)
  const layerPortrait = await page.locator('.ann-layer').boundingBox()
  await bulk.nth(1).click()
  await page.waitForFunction(() => {
    const b = document.querySelector('.ann-layer').getBoundingClientRect()
    return b.width > b.height
  })
  const layerLandscape = await page.locator('.ann-layer').boundingBox()
  ok(layerPortrait.height > layerPortrait.width && layerLandscape.width > layerLandscape.height, 'rotar en bloque gira las páginas seleccionadas (vertical → horizontal)')
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => {
    const b = document.querySelector('.ann-layer').getBoundingClientRect()
    return b.height > b.width
  })
  ok(true, 'Ctrl+Z deshace la rotación en bloque')
  await pageItems.nth(0).locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelectorAll('.page-item.selected').length === 1)
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 1 de 4'))
  await page.waitForSelector('.page-loading', { state: 'detached' })

  // --------------------------------------- eliminar última página y recuperarla
  const last = page.locator('.page-item').nth(3)
  await last.scrollIntoViewIfNeeded()
  await last.hover()
  await last.locator('button[title="Eliminar página"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 3)
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 4)
  ok(true, 'eliminar página y recuperarla con Ctrl+Z')

  // ------------------------------------------------------------------ guardar
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar PDF' }).click()])
  ok(download.suggestedFilename() === 'fixture-uno-editado.pdf', 'nombre de descarga: ' + download.suggestedFilename())
  const outPath = path.join(tmp, 'salida.pdf')
  await download.saveAs(outPath)
  await page.waitForSelector('.busy-overlay', { state: 'detached' })
  ok((await page.locator('.toast.ok').count()) === 1, 'aviso de guardado correcto: ' + (await page.locator('.toast').innerText()).replace(/\s+/g, ' '))

  // ------------------------------------------------- verificar el PDF descargado
  const outBytes = new Uint8Array(await fs.readFile(outPath))
  const outDoc = await pdfjs.getDocument({ data: outBytes.slice(), verbosity: 0 }).promise
  ok(outDoc.numPages === 4, `PDF descargado con ${outDoc.numPages} páginas`)
  const sizes = []
  const texts = []
  for (let i = 1; i <= 4; i++) {
    const p = await outDoc.getPage(i)
    const vp = p.getViewport({ scale: 1 })
    sizes.push([Math.round(vp.width), Math.round(vp.height)])
    const tc = await p.getTextContent()
    texts.push(tc.items.map((it) => it.str).join(' '))
  }
  ok(near(sizes[0][0], 842) && near(sizes[0][1], 595), `página 1 en horizontal tras rotar (${sizes[0]})`)
  ok(near(sizes[1][0], 595) && near(sizes[1][1], 842), `página 2 vertical (${sizes[1]})`)
  ok(near(sizes[2][0], 595) && near(sizes[2][1], 842), `página 3 en blanco A4 (${sizes[2]})`)
  ok(near(sizes[3][0], 595) && near(sizes[3][1], 842), `página 4 del segundo PDF (${sizes[3]})`)
  ok(texts[0].includes('FIXTURE-UNO-PAGINA-1'), 'página 1 conserva el contenido original')
  ok(texts[0].includes('Hola desde E2E'), 'página 1 contiene el texto añadido')
  ok(texts[0].includes('E2E-MARCA'), 'marca de agua presente en página 1')
  ok(texts[0].includes('1 / 4'), 'numeración «1 / 4» presente en página 1')
  // La página en blanco se insertó después de la página 1 (que era la actual): orden final 1, blanco, 2, unido.
  ok(texts[1].includes('Informe E2E · pág. 2/4'), 'pie de página con {title}, {n} y {total} en la página en blanco')
  ok(
    !texts[1].replace(/E2E-MARCA|2 \/ 4|Informe E2E · pág\. 2\/4|\s/g, ''),
    'página 2 (en blanco) solo contiene marca de agua, numeración y pie de página',
  )
  ok(texts[2].includes('FIXTURE-UNO-PAGINA-2'), 'página 3 conserva el contenido de la segunda página original')
  ok(texts[2].includes('E2E-MARCA') && texts[2].includes('3 / 4'), 'marca de agua y numeración en página 3')
  ok(texts[3].includes('FIXTURE-DOS') && texts[3].includes('4 / 4') && texts[3].includes('E2E-MARCA'), 'página 4 contiene el PDF unido, marca de agua y numeración')
  ok(texts[3].includes('Informe E2E · pág. 4/4'), 'pie de página presente en la página unida')

  const outMeta = await PDFDocument.load(outBytes)
  ok(outMeta.getTitle() === 'Informe E2E', 'metadatos: título guardado en el PDF')
  ok(outMeta.getAuthor() === 'Cristian Díaz', 'metadatos: autor guardado en el PDF')
  ok(outMeta.getSubject() === 'Pruebas de Rehoja', 'metadatos: asunto guardado en el PDF')
  ok((outMeta.getKeywords() || '').includes('rehoja'), 'metadatos: palabras clave guardadas en el PDF')
  ok(outMeta.getForm().getFields().length === 0, 'formulario rellenado y aplanado (sin campos editables)')
  ok(texts[0].includes('Cristian Díaz'), 'el valor del campo de texto aparece en el PDF exportado')
  ok(texts[0].includes('Verde'), 'la opción elegida en el desplegable aparece en el PDF exportado')

  // ------------------------------------------- PWA: manifest, service worker y uso sin conexión
  const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json())
  ok(manifest.name?.includes('Rehoja') && manifest.display === 'standalone', 'manifest PWA válido e instalable')
  ok(manifest.icons?.some((i) => i.sizes === '512x512' && i.purpose === 'any'), 'iconos 192/512 declarados en el manifest')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.welcome')
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker activo y controlando la página')
  await context.setOffline(true)
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.welcome')
  ok(await page.locator('.welcome').isVisible(), 'la aplicación carga sin conexión desde la caché del service worker')
  await page.locator('input[type=file][accept="application/pdf,.pdf"]').first().setInputFiles(fix2)
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 1)
  await page.waitForSelector('.busy-overlay', { state: 'detached' })
  await page.waitForSelector('.page-loading', { state: 'detached' })
  const offlineInk = await page.evaluate(() => {
    const c = document.querySelector('.page-canvas')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200) n++
    return n
  })
  ok(offlineInk > 500, `abrir y renderizar un PDF funciona sin conexión (${offlineInk} píxeles con tinta)`)
  await context.setOffline(false)

  ok(errors.length === 0, 'sin errores de JavaScript en consola' + (errors.length ? ': ' + errors.join(' | ') : ''))
  console.log(`\nE2E OK — ${checks} comprobaciones superadas`)
} catch (err) {
  console.error('\nE2E FALLÓ:', err?.stack || err)
  if (errors.length) console.error('Errores capturados:\n  ' + errors.join('\n  '))
  process.exitCode = 1
} finally {
  try {
    await browser?.close()
  } catch {
    /* nada */
  }
  try {
    server.kill()
  } catch {
    /* nada */
  }
  await fs.rm(tmp, { recursive: true, force: true }).catch(() => {})
}
