// Genera las capturas reales que se muestran en el README.
// Uso: npm run screenshots   (compila la app y ejecuta este script)
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { findChrome } from '../test/chrome.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'docs', 'screenshots')
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rehoja-shots-'))
const PORT = 4185
const URL = `http://localhost:${PORT}/`

await fs.mkdir(outDir, { recursive: true })

// ------------------------------------------------------------- PDF de ejemplo
const NAVY = rgb(0.09, 0.13, 0.25)
const ACCENT = rgb(0.9, 0.28, 0.3)
const MUTED = rgb(0.38, 0.42, 0.5)
const LIGHT = rgb(0.95, 0.96, 0.98)

async function makeDemoPdf(file) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const W = 595.28
  const H = 841.89
  doc.setTitle('Propuesta de servicios')
  doc.setAuthor('Cristian Díaz')

  // ---------------------------------------------------------- página 1: portada
  {
    const p = doc.addPage([W, H])
    p.drawRectangle({ x: 0, y: H - 250, width: W, height: 250, color: NAVY })
    p.drawRectangle({ x: 56, y: H - 254, width: 84, height: 6, color: ACCENT })
    p.drawText('REHOJA STUDIO', { x: 56, y: H - 88, size: 11, font: bold, color: rgb(0.75, 0.8, 0.92) })
    p.drawText('Propuesta de servicios', { x: 56, y: H - 150, size: 34, font: bold, color: rgb(1, 1, 1) })
    p.drawText('Edición y organización de documentos PDF · 2026', { x: 56, y: H - 182, size: 12, font, color: rgb(0.82, 0.86, 0.95) })
    p.drawText('Preparada para', { x: 56, y: H - 310, size: 10, font: bold, color: MUTED })
    p.drawText('Departamento de Operaciones', { x: 56, y: H - 328, size: 14, font, color: NAVY })
    p.drawText('Fecha: 16 de diciembre de 2026', { x: 56, y: H - 350, size: 11, font, color: MUTED })

    const y0 = 300
    p.drawText('Datos para completar la propuesta', { x: 56, y: y0 + 120, size: 13, font: bold, color: NAVY })
    p.drawLine({ start: { x: 56, y: y0 + 108 }, end: { x: W - 56, y: y0 + 108 }, thickness: 0.7, color: rgb(0.82, 0.85, 0.9) })
    const labels = [
      ['Nombre del cliente', y0 + 78],
      ['Plan de servicio', y0 + 16],
    ]
    for (const [text, y] of labels) p.drawText(text, { x: 56, y, size: 11, font, color: rgb(0.2, 0.23, 0.3) })

    const form = doc.getForm()
    const nombre = form.createTextField('nombre del cliente')
    nombre.setText('')
    nombre.addToPage(p, { x: 56, y: y0 + 54, width: 280, height: 24, borderWidth: 1, borderColor: rgb(0.75, 0.78, 0.85), backgroundColor: rgb(1, 1, 1) })
    const plan = form.createDropdown('plan de servicio')
    plan.addOptions(['Esencial', 'Profesional', 'Empresa'])
    plan.addToPage(p, { x: 56, y: y0 - 8, width: 200, height: 24, borderWidth: 1, borderColor: rgb(0.75, 0.78, 0.85), backgroundColor: rgb(1, 1, 1) })
    const acepto = form.createCheckBox('acepto los términos')
    acepto.addToPage(p, { x: 56, y: y0 - 52, width: 15, height: 15, borderWidth: 1, borderColor: rgb(0.45, 0.5, 0.6), backgroundColor: rgb(1, 1, 1) })
    p.drawText('Acepto los términos y condiciones del servicio', { x: 78, y: y0 - 48, size: 11, font, color: rgb(0.2, 0.23, 0.3) })

    p.drawRectangle({ x: 0, y: 0, width: W, height: 44, color: LIGHT })
    p.drawText('Documento confidencial · Rehoja Studio', { x: 56, y: 17, size: 9, font, color: MUTED })
  }

  // ---------------------------------------------------------- página 2: resumen
  {
    const p = doc.addPage([W, H])
    p.drawText('01', { x: 56, y: H - 78, size: 12, font: bold, color: ACCENT })
    p.drawText('Resumen ejecutivo', { x: 56, y: H - 112, size: 26, font: bold, color: NAVY })
    p.drawLine({ start: { x: 56, y: H - 128 }, end: { x: W - 56, y: H - 128 }, thickness: 0.8, color: rgb(0.85, 0.87, 0.92) })

    const paragraphs = [
      'Rehoja permite trabajar con documentos PDF directamente en el navegador, sin enviar archivos a ningún servidor. Toda la edición ocurre en el equipo de la persona que lo usa.',
      'El flujo de trabajo propuesto cubre la unión de varios archivos, la reorganización de páginas y la incorporación de textos, imágenes y anotaciones de revisión.',
      'Los formularios incluidos en el documento original se pueden completar desde el panel lateral y se aplanan automáticamente al generar la versión final.',
    ]
    let y = H - 166
    for (const text of paragraphs) {
      const lines = wrap(text, font, 11, W - 112)
      for (const line of lines) {
        p.drawText(line, { x: 56, y, size: 11, font, color: rgb(0.16, 0.19, 0.26), lineHeight: 17 })
        y -= 17
      }
      y -= 12
    }

    y -= 8
    p.drawText('Qué incluye la propuesta', { x: 56, y, size: 14, font: bold, color: NAVY })
    y -= 28
    const items = [
      ['Edición por capas', 'Texto, imágenes, rectángulos, resaltador y líneas sobre la página.'],
      ['Privacidad total', 'Los archivos no salen del equipo; funciona incluso sin conexión.'],
      ['Acabado profesional', 'Marca de agua, numeración, encabezados y metadatos del documento.'],
      ['Formularios PDF', 'Rellenado de campos de texto, casillas, listas y opciones.'],
    ]
    for (const [title, desc] of items) {
      p.drawRectangle({ x: 56, y: y - 5, width: 8, height: 8, color: ACCENT })
      p.drawText(title, { x: 76, y, size: 11.5, font: bold, color: NAVY })
      p.drawText(desc, { x: 76, y: y - 16, size: 10, font, color: MUTED })
      y -= 40
    }

    p.drawRectangle({ x: 56, y: 78, width: W - 112, height: 52, color: LIGHT })
    p.drawText('«Menos trámites con el papel, más control sobre tus documentos.»', { x: 72, y: 102, size: 10.5, font: bold, color: NAVY })
    p.drawText('Rehoja Studio · Propuesta de servicios', { x: 56, y: 42, size: 9, font, color: MUTED })
  }

  // ---------------------------------------------------------- página 3: condiciones
  {
    const p = doc.addPage([W, H])
    p.drawText('02', { x: 56, y: H - 78, size: 12, font: bold, color: ACCENT })
    p.drawText('Condiciones del servicio', { x: 56, y: H - 112, size: 26, font: bold, color: NAVY })
    p.drawLine({ start: { x: 56, y: H - 128 }, end: { x: W - 56, y: H - 128 }, thickness: 0.8, color: rgb(0.85, 0.87, 0.92) })
    const rows = [
      ['Alcance', 'Edición de hasta 200 páginas por documento, sin límite de archivos.'],
      ['Entrega', 'PDF final descargado al instante, con formato A4 o tamaño original.'],
      ['Soporte', 'Acompañamiento por correo durante los primeros 30 días.'],
      ['Privacidad', 'Sin cuentas, sin servidores y sin telemetría: todo es local.'],
    ]
    let y = H - 164
    for (const [k, v] of rows) {
      p.drawText(k, { x: 56, y, size: 11, font: bold, color: NAVY })
      for (const line of wrap(v, font, 11, W - 210)) {
        p.drawText(line, { x: 172, y, size: 11, font, color: rgb(0.2, 0.23, 0.3) })
        y -= 17
      }
      y -= 16
    }
    p.drawRectangle({ x: 56, y: 86, width: W - 112, height: 72, color: LIGHT })
    p.drawText('Siguiente paso', { x: 72, y: 134, size: 11, font: bold, color: ACCENT })
    p.drawText('Completa los datos de la portada y guarda el documento para enviarlo firmado.', { x: 72, y: 112, size: 10.5, font, color: NAVY })
    p.drawText('Rehoja Studio · Propuesta de servicios', { x: 56, y: 42, size: 9, font, color: MUTED })
  }

  await fs.writeFile(file, await doc.save())
}

function wrap(text, font, size, maxWidth) {
  const words = text.split(' ')
  const lines = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
      lines.push(line)
      line = w
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

const demoPdf = path.join(tmp, 'propuesta.pdf')
await makeDemoPdf(demoPdf)

// ------------------------------------------------------------------ servidor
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
try {
  await waitServer()
  browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 940 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)

  const shot = async (name) => {
    const file = path.join(outDir, name)
    await page.screenshot({ path: file, animations: 'disabled' })
    const { size } = await fs.stat(file)
    console.log(`  ✓ docs/screenshots/${name} (${Math.round(size / 1024)} KB)`)
  }

  // ------------------------------------------------------------ bienvenida
  await page.goto(URL, { waitUntil: 'load' })
  await page.waitForSelector('.welcome')
  await page.waitForTimeout(350)
  await shot('bienvenida.png')

  // --------------------------------------------------------------- editor
  await page.locator('input[type=file][accept="application/pdf,.pdf"]').first().setInputFiles(demoPdf)
  await page.waitForFunction(() => document.querySelectorAll('.page-item').length === 3)
  await page.waitForSelector('.busy-overlay', { state: 'detached' })
  await page.waitForSelector('.page-loading', { state: 'detached' })
  await page.waitForFunction(() => document.querySelectorAll('.page-item canvas').length === 3)
  await page.waitForTimeout(400)

  // Esperar a que desaparezca el aviso de apertura y ajustar la vista.
  await page.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {})
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('0')
  await page.waitForTimeout(250)
  await page.locator('.page-item').nth(1).locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 2 de 3'))
  await page.waitForSelector('.page-loading', { state: 'detached' })
  await page.waitForTimeout(250)

  const visiblePart = async () => {
    const b = await page.locator('.ann-layer').boundingBox()
    return {
      x1: Math.max(b.x, 0),
      y1: Math.max(b.y, 62),
      x2: Math.min(b.x + b.width, 1440 - 360),
      y2: Math.min(b.y + b.height, 940 - 84),
    }
  }
  const dragOn = async (x1, y1, x2, y2) => {
    await page.mouse.move(x1, y1)
    await page.mouse.down()
    await page.mouse.move(x2, y2, { steps: 8 })
    await page.mouse.up()
  }

  // Resaltador sobre la primera frase del resumen.
  let vis = await visiblePart()
  await page.getByRole('button', { name: 'Resaltador', exact: true }).click()
  await dragOn(vis.x1 + 78, vis.y1 + 227, vis.x1 + 600, vis.y1 + 249)
  await page.waitForSelector('.ann-rect.selected')

  // Un recuadro con borde alrededor de una de las ventajas.
  vis = await visiblePart()
  await page.getByRole('button', { name: 'Rectángulo', exact: true }).click()
  await dragOn(vis.x1 + 72, vis.y1 + 529, vis.x1 + 640, vis.y1 + 586)
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect').length === 2)
  const rectSection = page.locator('.insp-section', { hasText: 'Rectángulo / Resaltado' })
  const borderRange = rectSection.locator('input[type=range]').nth(1)
  await borderRange.evaluate((el) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    set.call(el, '3')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })

  // Una línea de énfasis.
  await page.getByRole('button', { name: 'Línea', exact: true }).click()
  vis = await visiblePart()
  await dragOn(vis.x1 + 80, vis.y1 + 168, vis.x1 + 444, vis.y1 + 168)
  await page.waitForSelector('.ann-line')

  // Una nota de revisión en el hueco libre a la derecha del título.
  await page.getByRole('button', { name: 'Texto', exact: true }).click()
  vis = await visiblePart()
  await page.mouse.click(vis.x1 + 538, vis.y1 + 110)
  const textArea = page.locator('.insp-section textarea')
  await textArea.waitFor()
  await textArea.fill('Incluir cronograma')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)

  // Seleccionar el recuadro para mostrar sus opciones en el inspector.
  await page.locator('.ann-rect').nth(1).click({ position: { x: 8, y: 8 } })
  await page.waitForFunction(() => document.querySelectorAll('.ann-rect.selected').length === 1)
  await page.waitForTimeout(300)
  await shot('editor.png')

  // ------------------------------------------------------------ formulario
  await page.keyboard.press('Escape')
  await page.locator('.page-item').first().locator('.thumb-box').click()
  await page.waitForFunction(() => document.querySelector('.stage-bar-text')?.textContent.includes('Página 1 de 3'))
  await page.waitForSelector('.page-loading', { state: 'detached' })
  const form = page.locator('.form-section')
  await form.waitFor()
  await form.getByLabel('nombre del cliente').fill('Departamento de Operaciones')
  await form.getByLabel('plan de servicio').selectOption('Profesional')
  await form.getByLabel('acepto los términos').check()
  const inspector = page.locator('.inspector-scroll')
  await inspector.evaluate((el) => {
    const target = el.querySelector('.form-section')
    el.scrollTop = target.offsetTop - 70
  })
  await page.waitForTimeout(350)
  await shot('formulario.png')

  console.log('Capturas generadas en docs/screenshots/')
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
