// Pruebas de formularios AcroForm: inspección, rellenado, aplanado y
// integración con buildPdf (el PDF final conserva los valores rellenados).
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildPdf } from '../src/lib/export.js'
import { defaultFormValues, fillFormPdf, hasFormValues, inspectFormFields } from '../src/lib/forms.js'

let passed = 0
function ok(cond, msg) {
  assert.ok(cond, msg)
  passed++
}

async function makeFormPdf() {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([400, 520])
  page.drawText('FORMULARIO DE PRUEBA', { x: 36, y: 480, size: 16, font })
  const form = doc.getForm()

  const nombre = form.createTextField('nombre')
  nombre.addToPage(page, { x: 40, y: 420, width: 220, height: 24 })
  const notas = form.createTextField('notas')
  notas.enableMultiline()
  notas.addToPage(page, { x: 40, y: 340, width: 300, height: 60 })
  const acepto = form.createCheckBox('acepto')
  acepto.addToPage(page, { x: 40, y: 300, width: 18, height: 18 })
  const color = form.createDropdown('color')
  color.addOptions(['Rojo', 'Verde', 'Azul'])
  color.addToPage(page, { x: 40, y: 250, width: 120, height: 22 })
  const plan = form.createRadioGroup('plan')
  plan.addOptionToPage('Basico', page, { x: 200, y: 250, width: 16, height: 16 })
  plan.addOptionToPage('Pro', page, { x: 260, y: 250, width: 16, height: 16 })
  const extras = form.createOptionList('extras')
  extras.enableMultiselect()
  extras.addOptions(['Laminado', 'Anillado', 'Entrega urgente'])
  extras.addToPage(page, { x: 40, y: 160, width: 160, height: 60 })
  return new Uint8Array(await doc.save())
}

const bytes = await makeFormPdf()

// ------------------------------------------------------------- inspección
{
  const fields = await inspectFormFields(bytes)
  ok(fields.length === 6, `se detectan 6 campos (${fields.map((f) => f.name).join(', ')})`)
  const byName = Object.fromEntries(fields.map((f) => [f.name, f]))
  ok(byName.nombre.type === 'text' && byName.notas.multiline === true, 'campos de texto y multilínea')
  ok(byName.acepto.type === 'checkbox' && byName.acepto.value === false, 'casilla desmarcada por defecto')
  ok(byName.color.type === 'dropdown' && byName.color.options.join(',') === 'Rojo,Verde,Azul', 'desplegable con opciones')
  ok(byName.plan.type === 'radio' && byName.plan.options.join(',') === 'Basico,Pro', 'grupo de opciones')
  ok(byName.extras.type === 'optionlist' && byName.extras.multiselect === true, 'lista multiselección')
  ok(byName.nombre.readOnly === false, 'campo editable')
  const defaults = defaultFormValues(fields)
  ok(defaults.nombre === '' && defaults.acepto === false && Array.isArray(defaults.extras), 'valores iniciales')
  ok((await inspectFormFields(new Uint8Array([1, 2, 3]))).length === 0, 'un archivo inválido no rompe la inspección')
  ok(!hasFormValues(defaults), 'un formulario vacío no necesita aplicarse')
  ok(hasFormValues({ ...defaults, acepto: true }) && hasFormValues({ ...defaults, nombre: 'Ana' }), 'hasFormValues detecta valores')
}

// ------------------------------------------------------ rellenar y aplanar
const values = {
  nombre: 'Cristian Díaz — ñandú',
  notas: 'Primera línea\nSegunda línea',
  acepto: true,
  color: 'Verde',
  plan: 'Pro',
  extras: ['Laminado', 'Entrega urgente'],
}
const filled = await fillFormPdf(bytes, values)
ok(filled.applied === 6, `se aplicaron los 6 campos (${filled.applied})`)
ok(filled.warnings.length === 0, 'sin avisos al rellenar' + (filled.warnings.length ? ': ' + filled.warnings.join(' | ') : ''))
ok(filled.bytes.length > 1000, 'fillFormPdf devuelve un PDF')
{
  // El original no se modifica.
  const original = await inspectFormFields(bytes)
  ok(original.find((f) => f.name === 'nombre').value === '', 'el PDF original sigue sin rellenar')
  // El resultado ya no tiene campos interactivos (aplanado).
  const outDoc = await PDFDocument.load(filled.bytes)
  ok(outDoc.getForm().getFields().length === 0, 'el formulario queda aplanado (sin campos)')
  const out = await pdfjs.getDocument({ data: filled.bytes.slice(), verbosity: 0 }).promise
  const pg = await out.getPage(1)
  const tc = await pg.getTextContent()
  const text = tc.items.map((it) => it.str).join(' ')
  ok(text.includes('Cristian Díaz') && text.includes('ñandú'), 'texto del campo visible en el PDF (con acentos): ' + JSON.stringify(text.slice(0, 120)))
  ok(text.includes('Primera línea') && text.includes('Segunda línea'), 'campo multilínea presente')
  ok(text.includes('Verde'), 'desplegable con la opción seleccionada presente')
  ok(text.includes('Laminado') && text.includes('Entrega urgente'), 'lista multiselección presente')
  ok(text.includes('FORMULARIO DE PRUEBA'), 'contenido original conservado')

  // La opción de radio marcada se dibuja en su widget: comparamos los píxeles
  // de la zona de «Pro» con los de otra exportación en la que se marcó «Basico».
  async function renderPage(pdfBytes, scale = 2) {
    const doc = await pdfjs.getDocument({ data: pdfBytes.slice(), verbosity: 0 }).promise
    const page = await doc.getPage(1)
    const viewport = page.getViewport({ scale })
    const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, canvas, viewport }).promise
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data
  }
  const other = await fillFormPdf(bytes, { ...values, plan: 'Basico' })
  const a = await renderPage(filled.bytes)
  const b = await renderPage(other.bytes)
  let diffPro = 0
  let diffBasico = 0
  const W = 400 * 2
  for (let py = 0; py < 520 * 2; py++) {
    for (let px = 0; px < W; px++) {
      const i = (py * W + px) * 4
      const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
      if (d < 30) continue
      const x = px / 2
      const yTop = 520 - py / 2
      if (x >= 258 && x <= 278 && yTop >= 248 && yTop <= 268) diffPro++
      if (x >= 198 && x <= 218 && yTop >= 248 && yTop <= 268) diffBasico++
    }
  }
  ok(diffPro > 20 && diffBasico > 20, `la opción de radio marcada cambia su widget (Pro: ${diffPro} px, Basico: ${diffBasico} px)`)
}

// -------------------------------------------------------------- validaciones
{
  const r = await fillFormPdf(bytes, { nombre: '😀'.repeat(3) + 'Ana', plan: 'Inexistente', color: 'Morado', acepto: false })
  ok(r.applied >= 1, 'se aplican los campos válidos aunque otros fallen')
  ok(r.warnings.some((w) => w.includes('plan')), 'aviso cuando la opción de radio no existe')
  ok(r.warnings.some((w) => w.includes('color')), 'aviso cuando la opción del desplegable no existe')
  const doc = await pdfjs.getDocument({ data: r.bytes.slice(), verbosity: 0 }).promise
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ')
  ok(text.includes('Ana') && !text.includes('😀'), 'el texto no dibujable se sanea sin romper la exportación')
  const empty = await fillFormPdf(bytes, { nombre: '', acepto: false })
  ok(empty.applied === 0 && empty.bytes.length === bytes.length, 'sin valores que aplicar no se reescribe el PDF')
}

// ------------------------------------------- integración con buildPdf
{
  const src = await (await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise).getPage(1)
  const meta = { w0: src.view[2] - src.view[0], h0: src.view[3] - src.view[1], srcRotate: src.rotate, view: [...src.view] }
  const page = { id: 'p1', sourceId: 'F', srcIndex: 0, blank: false, rot: 90, ...meta } // girada 90° para comprobar que el formulario se hornea con la página
  const { bytes: outBytes, warnings } = await buildPdf({
    sources: { F: { bytes, name: 'formulario.pdf' } },
    pages: [page],
    anns: [],
    options: { title: 'Formulario rellenado', forms: { F: values } },
  })
  ok(warnings.length === 0, 'buildPdf sin avisos con formulario' + (warnings.length ? ': ' + warnings.join(' | ') : ''))
  const reopened = await PDFDocument.load(outBytes)
  ok(reopened.getForm().getFields().length === 0, 'el PDF exportado no conserva campos interactivos')
  const out = await pdfjs.getDocument({ data: outBytes.slice(), verbosity: 0 }).promise
  const pg = await out.getPage(1)
  const vp = pg.getViewport({ scale: 1 })
  ok(Math.abs(vp.width - meta.h0) < 0.1 && Math.abs(vp.height - meta.w0) < 0.1, 'página girada conserva su tamaño')
  const text = (await pg.getTextContent()).items.map((it) => it.str).join(' ')
  ok(text.includes('Cristian Díaz') && text.includes('Verde') && text.includes('FORMULARIO DE PRUEBA'), 'el PDF exportado contiene el formulario rellenado y el contenido original')
  // Sin valores de formulario, las páginas se exportan igualmente.
  const plain = await buildPdf({ sources: { F: { bytes, name: 'formulario.pdf' } }, pages: [{ ...page, rot: 0 }], anns: [], options: {} })
  ok(plain.warnings.length === 0, 'buildPdf funciona con un PDF con formulario aunque no se rellene')
  const plainOut = await pdfjs.getDocument({ data: plain.bytes.slice(), verbosity: 0 }).promise
  ok((await (await plainOut.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ').includes('FORMULARIO DE PRUEBA'), 'contenido visible sin rellenar')
}

console.log(`FORMULARIOS OK — ${passed} comprobaciones superadas`)
