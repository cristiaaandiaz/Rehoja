// Lectura y rellenado de formularios AcroForm con pdf-lib.
// Módulo puro (sin DOM) para poder probarlo en Node con `npm test`.
import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
} from 'pdf-lib'
import { sanitizeText } from './text.js'

/** Devuelve el tipo de campo que entiende Rehoja, o null si no es editable. */
export function fieldKind(field) {
  if (field instanceof PDFTextField) return 'text'
  if (field instanceof PDFCheckBox) return 'checkbox'
  if (field instanceof PDFDropdown) return 'dropdown'
  if (field instanceof PDFRadioGroup) return 'radio'
  if (field instanceof PDFOptionList) return 'optionlist'
  return null
}

function safeGet(fn, fallback) {
  try {
    return fn()
  } catch {
    return fallback
  }
}

/**
 * Inspecciona los campos de formulario de un PDF.
 * Devuelve [{ name, type, value, options, multiline, multiselect, readOnly }].
 * Nunca lanza: si el PDF no tiene formulario o no se puede leer, devuelve [].
 */
export async function inspectFormFields(bytes) {
  try {
    const doc = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true, updateMetadata: false })
    const form = doc.getForm()
    const fields = []
    for (const field of form.getFields()) {
      const type = fieldKind(field)
      if (!type) continue
      const name = safeGet(() => field.getName(), '') || `campo_${fields.length + 1}`
      const entry = {
        name,
        type,
        value: type === 'checkbox' ? false : type === 'text' ? '' : '',
        options: [],
        multiline: false,
        multiselect: false,
        readOnly: safeGet(() => field.isReadOnly(), false),
      }
      if (type === 'text') {
        entry.value = safeGet(() => field.getText(), '') ?? ''
        entry.multiline = safeGet(() => field.isMultiline(), false)
      } else if (type === 'checkbox') {
        entry.value = safeGet(() => field.isChecked(), false)
      } else if (type === 'dropdown') {
        entry.options = safeGet(() => field.getOptions(), []) ?? []
        entry.value = safeGet(() => field.getSelected()[0], '') ?? ''
      } else if (type === 'radio') {
        entry.options = safeGet(() => field.getOptions(), []) ?? []
        entry.value = safeGet(() => field.getSelected(), '') ?? ''
      } else if (type === 'optionlist') {
        entry.options = safeGet(() => field.getOptions(), []) ?? []
        entry.multiselect = safeGet(() => field.isMultiselect(), false)
        const selected = safeGet(() => field.getSelected(), []) ?? []
        entry.value = entry.multiselect ? selected : selected[0] ?? ''
      }
      fields.push(entry)
    }
    return fields
  } catch {
    return []
  }
}

/** Valores iniciales de un formulario a partir de la inspección. */
export function defaultFormValues(fields) {
  const values = {}
  for (const f of fields || []) {
    values[f.name] = f.type === 'checkbox' ? !!f.value : f.type === 'optionlist' && f.multiselect ? [...(f.value || [])] : f.value ?? ''
  }
  return values
}

/** ¿Hay algún valor rellenado que merezca la pena aplicar al exportar? */
export function hasFormValues(values) {
  if (!values || typeof values !== 'object') return false
  return Object.values(values).some((v) => {
    if (Array.isArray(v)) return v.length > 0
    if (typeof v === 'boolean') return v
    return String(v ?? '').trim() !== ''
  })
}

/**
 * Aplica valores a un PDF con formulario, actualiza las apariencias y aplana
 * todos los campos para que el resultado se vea igual en cualquier lector.
 * No modifica el buffer original.
 */
export async function fillFormPdf(bytes, values) {
  const warnings = []
  const doc = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true, updateMetadata: false })
  const form = doc.getForm()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const fields = form.getFields()
  let applied = 0

  for (const field of fields) {
    const name = safeGet(() => field.getName(), '')
    if (!(name in values)) continue
    const type = fieldKind(field)
    if (!type) continue
    if (safeGet(() => field.isReadOnly(), false)) {
      warnings.push(`El campo "${name}" es de solo lectura y no se modificó.`)
      continue
    }
    const raw = values[name]
    try {
      if (type === 'text') {
        let text = sanitizeText(raw ?? '')
        const max = safeGet(() => field.getMaxLength(), undefined)
        if (typeof max === 'number' && max >= 0 && text.length > max) {
          text = text.slice(0, max)
          warnings.push(`El campo "${name}" admite como máximo ${max} caracteres; se recortó el texto.`)
        }
        if (text !== (safeGet(() => field.getText(), '') ?? '')) {
          field.setText(text)
          applied++
        }
      } else if (type === 'checkbox') {
        const want = raw === true || raw === 'true' || raw === 'on'
        if (want !== safeGet(() => field.isChecked(), false)) {
          if (want) field.check()
          else field.uncheck()
          applied++
        }
      } else if (type === 'dropdown') {
        const list = Array.isArray(raw) ? raw : [raw]
        const selected = list.map(String).filter((v) => v !== '')
        const options = field.getOptions()
        const editable = safeGet(() => field.isEditable(), false)
        const invalid = editable ? [] : selected.filter((v) => !options.includes(v))
        if (invalid.length) warnings.push(`La opción "${invalid[0]}" no existe en el campo "${name}".`)
        const valid = selected.filter((v) => options.includes(v) || editable)
        const current = safeGet(() => field.getSelected(), []) ?? []
        if (valid.join('\u0000') !== current.join('\u0000')) {
          if (valid.length) field.select(valid.length === 1 && !safeGet(() => field.isMultiselect(), false) ? valid[0] : valid)
          else field.clear()
          applied++
        }
      } else if (type === 'radio') {
        const current = safeGet(() => field.getSelected(), '') ?? ''
        if (raw === '' || raw == null) {
          if (current) {
            field.clear()
            applied++
          }
        } else if (field.getOptions().includes(String(raw))) {
          if (current !== String(raw)) {
            field.select(String(raw))
            applied++
          }
        } else {
          warnings.push(`La opción "${raw}" no existe en el campo "${name}".`)
        }
      } else if (type === 'optionlist') {
        const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : []
        const valid = list.filter((v) => field.getOptions().includes(v))
        if (valid.length !== list.length) warnings.push(`Alguna opción del campo "${name}" no existe y se omitió.`)
        const current = safeGet(() => field.getSelected(), []) ?? []
        const want = field.isMultiselect() ? valid : valid.slice(0, 1)
        if (want.join('\u0000') !== current.join('\u0000')) {
          if (want.length) field.select(field.isMultiselect() ? want : want[0])
          else field.clear()
          applied++
        }
      }
    } catch (err) {
      warnings.push(`No se pudo rellenar el campo "${name}": ${err?.message || 'error desconocido'}.`)
    }
  }

  if (!applied) return { bytes: bytes.slice(0), applied: 0, warnings }

  try {
    form.updateFieldAppearances(font)
  } catch (err) {
    warnings.push(`No se pudieron regenerar todas las apariencias del formulario: ${err?.message || 'error desconocido'}.`)
  }

  // Aplanar convierte cada campo en gráficos fijos de la página: el resultado
  // se ve igual en cualquier lector y ya no es editable.
  form.flatten({ updateFieldAppearances: false })
  const out = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false })
  return { bytes: out, applied, warnings }
}
