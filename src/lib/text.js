// Utilidades de texto compartidas por la exportación y los formularios.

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

/** Sustituye {n}, {total} y {title} en pies, encabezados y numeraciones. */
export function fillTokens(template, { n, total, title = '' }) {
  return String(template ?? '')
    .replace(/\{n\}/g, String(n))
    .replace(/\{total\}/g, String(total))
    .replace(/\{title\}/g, String(title ?? ''))
}
