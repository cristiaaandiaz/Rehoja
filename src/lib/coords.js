// Matemática de rotación de páginas.
// Convención: /Rotate y la rotación del usuario son en sentido horario (grados).
// Las anotaciones se guardan en "espacio de vista": origen arriba-izquierda,
// en puntos PDF, sobre la página YA rotada (lo que el usuario ve).

export const norm360 = (r) => ((r % 360) + 360) % 360

/** Tamaño visible (rotado) de una página de tamaño base w0 x h0. */
export function viewSize(w0, h0, rot) {
  const r = norm360(rot)
  return r % 180 === 90 ? { width: h0, height: w0 } : { width: w0, height: h0 }
}

/**
 * Parámetros para page.drawPage() en pdf-lib de forma que la página origen
 * (w0 x h0, sin rotar) quede "horneada" con rotación total `total` en una
 * página destino de tamaño viewSize(w0, h0, total).
 *
 * pdf-lib aplica: translate(x, y) -> rotate(theta) -> scale(1) -> XObject.
 * Deducción (r = rotación horaria):
 *   r=0   : (ux,uy) -> (ux, uy)
 *   r=90  : (ux,uy) -> (uy, w0-ux)
 *   r=180 : (ux,uy) -> (w0-ux, h0-uy)
 *   r=270 : (ux,uy) -> (h0-uy, ux)
 */
export function drawParams(total, w0, h0) {
  switch (norm360(total)) {
    case 90:
      return { x: 0, y: w0, rotate: -90 }
    case 180:
      return { x: w0, y: h0, rotate: 180 }
    case 270:
      return { x: h0, y: 0, rotate: 90 }
    default:
      return { x: 0, y: 0, rotate: 0 }
  }
}

/** Rota el rectángulo (espacio de vista) de una anotación al rotar la página +90° (horario). */
export function rotateAnnRect(a, oldW, oldH) {
  const x = oldH - (a.y + a.h)
  const y = a.x
  return { x, y, w: a.h, h: a.w }
}

/**
 * Geometría de una línea guardada como caja (x, y, w, h) + extremos
 * normalizados (u1, v1) y (u2, v2) dentro de esa caja. Así se puede mover,
 * redimensionar y rotar con la misma lógica que un rectángulo.
 */
export function makeLineGeom(x1, y1, x2, y2) {
  let x = Math.min(x1, x2)
  let y = Math.min(y1, y2)
  let w = Math.abs(x2 - x1)
  let h = Math.abs(y2 - y1)
  if (w < 1) {
    x -= 0.5
    w = 1
  }
  if (h < 1) {
    y -= 0.5
    h = 1
  }
  return {
    x,
    y,
    w,
    h,
    u1: (x1 - x) / w,
    v1: (y1 - y) / h,
    u2: (x2 - x) / w,
    v2: (y2 - y) / h,
  }
}

/** Extremos absolutos (espacio de vista) de una anotación de tipo línea. */
export function lineEndpoints(a) {
  return {
    x1: a.x + (a.u1 ?? 0) * a.w,
    y1: a.y + (a.v1 ?? 0) * a.h,
    x2: a.x + (a.u2 ?? 1) * a.w,
    y2: a.y + (a.v2 ?? 1) * a.h,
  }
}

/** Rota un punto normalizado (u, v) dentro de su caja `steps` cuartos de vuelta horarios. */
export function rotateUnitPoint(u, v, steps = 1) {
  let p = { u, v }
  for (let i = 0; i < ((steps % 4) + 4) % 4; i++) p = { u: 1 - p.v, v: p.u }
  return p
}

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

/**
 * Alto aproximado (en puntos) de un cuadro de texto según su contenido, tamaño
 * y ancho. Se usa para el recuadro de selección y para recolocar anotaciones al
 * rotar; el PDF final calcula las líneas reales con las métricas de la fuente.
 */
export function estimateTextHeight(text, fontSize, width) {
  const size = Math.max(1, Number(fontSize) || 12)
  const charsPerLine = Math.max(1, Math.floor(Math.max(20, width) / (size * 0.52)))
  let lines = 0
  for (const para of String(text || '').split('\n')) lines += Math.max(1, Math.ceil(para.length / charsPerLine))
  return Math.max(1, lines) * size * 1.25
}

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/** Color hex "#rrggbb" -> {r,g,b} en 0..1 para pdf-lib. */
export function hexToRgb01(hex) {
  let h = String(hex || '#000000').replace('#', '').trim()
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (h.length !== 6 || /[^0-9a-f]/i.test(h)) h = '000000'
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  }
}

export function hexToRgba(hex, alpha = 1) {
  const { r, g, b } = hexToRgb01(hex)
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${alpha})`
}
