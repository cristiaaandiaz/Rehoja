// Genera los iconos PNG de la PWA a partir del logotipo de Rehoja.
// Uso: node scripts/generate-icons.mjs
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'public')
await fs.mkdir(outDir, { recursive: true })

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawIcon(size, { maskable = false } = {}) {
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  const s = size / 512
  ctx.scale(s, s)

  if (maskable) {
    ctx.fillStyle = '#e5484d'
    ctx.fillRect(0, 0, 512, 512)
  } else {
    const g = ctx.createLinearGradient(0, 0, 512, 512)
    g.addColorStop(0, '#f0565b')
    g.addColorStop(1, '#c93a40')
    ctx.fillStyle = g
    roundRect(ctx, 0, 0, 512, 512, 104)
    ctx.fill()
  }

  // Zona segura (la misma composición queda centrada también en modo maskable).
  ctx.save()
  ctx.translate(256, 256)
  ctx.scale(maskable ? 0.82 : 1, maskable ? 0.82 : 1)
  ctx.translate(-256, -256)

  // Hoja
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(160, 104)
  ctx.lineTo(292, 104)
  ctx.lineTo(372, 184)
  ctx.lineTo(372, 404)
  ctx.lineTo(160, 404)
  ctx.closePath()
  ctx.fill()

  // Esquina doblada
  ctx.fillStyle = '#f5c2c3'
  ctx.beginPath()
  ctx.moveTo(292, 104)
  ctx.lineTo(292, 184)
  ctx.lineTo(372, 184)
  ctx.closePath()
  ctx.fill()

  // Renglones
  ctx.strokeStyle = '#e5484d'
  ctx.lineWidth = 15
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(200, 232)
  ctx.lineTo(332, 232)
  ctx.moveTo(200, 272)
  ctx.lineTo(332, 272)
  ctx.moveTo(200, 312)
  ctx.lineTo(286, 312)
  ctx.stroke()

  // Marca de verificación / edición
  ctx.fillStyle = '#e5484d'
  ctx.beginPath()
  ctx.arc(368, 372, 64, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 17
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(340, 373)
  ctx.lineTo(360, 393)
  ctx.lineTo(398, 350)
  ctx.stroke()
  ctx.restore()

  return canvas.toBuffer('image/png')
}

const files = [
  ['pwa-192x192.png', drawIcon(192)],
  ['pwa-512x512.png', drawIcon(512)],
  ['pwa-maskable-512x512.png', drawIcon(512, { maskable: true })],
  ['apple-touch-icon.png', drawIcon(180, { maskable: true })],
]
for (const [name, buf] of files) {
  await fs.writeFile(path.join(outDir, name), buf)
  console.log(`  ${name.padEnd(28)} ${Math.round(buf.length / 1024)} KB`)
}
console.log('Iconos generados en public/')
