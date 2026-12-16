import { useEffect, useRef, useState } from 'react'
import { norm360, viewSize } from '../lib/coords.js'
import { startRender } from '../lib/pdfjs.js'

/** Miniatura de una página. Solo renderiza cuando es visible (IntersectionObserver). */
export default function Thumbnail({ source, page, width = 132 }) {
  const canvasRef = useRef(null)
  const [visible, setVisible] = useState(false)
  const total = norm360(page.srcRotate + page.rot)
  const vs = viewSize(page.w0, page.h0, total)
  const height = Math.max(1, Math.round((width * vs.height) / vs.width))

  useEffect(() => {
    const el = canvasRef.current
    if (!el || page.blank) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '400px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [page.blank])

  useEffect(() => {
    if (!visible || page.blank || !source?.pdf || !canvasRef.current) return
    const job = startRender(source.pdf, page.srcIndex + 1, canvasRef.current, {
      cssScale: width / vs.width,
      rotation: total,
      dpr: Math.min(2, window.devicePixelRatio || 1),
    })
    job.promise.catch(() => {
      /* cancelado o error de render: la miniatura queda en blanco */
    })
    return () => job.cancel()
  }, [visible, source, page.srcIndex, page.blank, total, vs.width, width])

  if (page.blank) {
    return (
      <div className="thumb-blank" style={{ width, height }}>
        <span>Página en blanco</span>
      </div>
    )
  }
  return <canvas ref={canvasRef} className="thumb-canvas" style={{ width, height }} />
}
