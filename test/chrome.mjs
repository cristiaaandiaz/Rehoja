// Localiza un Chrome/Chromium utilizable (Windows, macOS o Linux).
// Se puede forzar una ruta concreta con la variable de entorno CHROME_PATH.
import fs from 'node:fs'

const candidates = [
  process.env.CHROME_PATH,
  process.env.CHROME_BIN,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  `${process.env.LOCALAPPDATA || ''}\\Google\\Chrome\\Application\\chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
].filter(Boolean)

export function findChrome() {
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p
    } catch {
      /* ruta no válida en este sistema */
    }
  }
  throw new Error(
    'No se encontró Chrome. Instálalo o define CHROME_PATH con la ruta al ejecutable (por ejemplo, CHROME_PATH=/usr/bin/google-chrome).',
  )
}
