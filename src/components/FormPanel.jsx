import { defaultFormValues } from '../lib/forms.js'
import { IconForm } from './Icons.jsx'

/**
 * Panel para rellenar los campos AcroForm del PDF de origen de la página actual.
 * Los valores se aplican al guardar: el PDF resultante se aplana.
 */
export default function FormPanel({ fields, values, onChange, onClear }) {
  if (!fields || !fields.length) return null
  const defaults = defaultFormValues(fields)
  const val = (name) => (values && name in values ? values[name] : defaults[name])

  return (
    <section className="insp-section form-section">
      <h3>
        <IconForm size={15} /> Formulario
        <span className="badge">{fields.length}</span>
        <button className="link-btn" onClick={onClear} title="Restablecer los campos a sus valores originales">
          Limpiar
        </button>
      </h3>
      <p className="hint form-hint">
        Rellena los campos; se aplicarán al guardar y el PDF resultante quedará aplanado (sin campos editables).
      </p>
      {fields.map((f, i) => {
        const id = `form-field-${i}`
        const value = val(f.name)
        if (f.type === 'checkbox') {
          return (
            <label key={f.name} className={`check-field${f.readOnly ? ' is-readonly' : ''}`} htmlFor={id}>
              <input
                id={id}
                type="checkbox"
                checked={!!value}
                disabled={f.readOnly}
                onChange={(e) => onChange(f.name, e.target.checked)}
              />
              <span>{f.name}</span>
            </label>
          )
        }
        if (f.type === 'text') {
          return (
            <label key={f.name} className="field" htmlFor={id}>
              <span>{f.name}</span>
              {f.multiline ? (
                <textarea
                  id={id}
                  rows={3}
                  value={value ?? ''}
                  readOnly={f.readOnly}
                  placeholder="Escribe aquí…"
                  onChange={(e) => onChange(f.name, e.target.value)}
                />
              ) : (
                <input
                  id={id}
                  type="text"
                  value={value ?? ''}
                  readOnly={f.readOnly}
                  autoComplete="off"
                  onChange={(e) => onChange(f.name, e.target.value)}
                />
              )}
            </label>
          )
        }
        if (f.type === 'dropdown' || f.type === 'radio' || f.type === 'optionlist') {
          const multi = f.type === 'optionlist' && f.multiselect
          const selected = multi ? (Array.isArray(value) ? value : []) : value ?? ''
          const allowEmpty = f.type !== 'optionlist' || !multi
          return (
            <label key={f.name} className="field" htmlFor={id}>
              <span>{f.name}</span>
              <select
                id={id}
                multiple={multi}
                size={multi ? Math.min(4, Math.max(2, f.options.length)) : undefined}
                value={selected}
                disabled={f.readOnly}
                onChange={(e) => {
                  if (multi) onChange(f.name, Array.from(e.target.selectedOptions).map((o) => o.value))
                  else onChange(f.name, e.target.value)
                }}
              >
                {allowEmpty && <option value="">{multi ? '' : '— Sin seleccionar —'}</option>}
                {f.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          )
        }
        return null
      })}
    </section>
  )
}
