import { useCallback, useEffect, useRef, useState } from 'react'
import { clamp, estimateTextHeight, hexToRgba, makeLineGeom, norm360, viewSize } from '../lib/coords.js'
import { startRender } from '../lib/pdfjs.js'

export const FONT_CSS = {
  helvetica: 'Helvetica, Arial, "Liberation Sans", sans-serif',
  times: '"Times New Roman", Times, "Liberation Serif", serif',
  courier: '"Courier New", Courier, "Liberation Mono", monospace',
}

const CORNERS = ['nw', 'ne', 'se', 'sw']

/**
 * Lienzo de la página actual: canvas con pdf.js + capa de anotaciones HTML
 * (mover, redimensionar, dibujar rectángulos y colocar texto).
 */
export default function PageCanvas(props) {
  const { page, source, anns, scale, tool, selectedAnnId } = props
  const canvasRef = useRef(null)
  const layerRef = useRef(null)
  const dragRef = useRef(null)
  const [preview, setPreview] = useState(null)
  const [rendering, setRendering] = useState(true)

  const total = norm360(page.srcRotate + page.rot)
  const vs = viewSize(page.w0, page.h0, total)
  const cssW = vs.width * scale
  const cssH = vs.height * scale

  // Referencia "viva" con props actuales para los listeners de window.
  const live = useRef({})
  live.current = { ...props, total, vs, layerRef }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || page.blank || !source?.pdf) {
      setRendering(false)
      return
    }
    let alive = true
    setRendering(true)
    const job = startRender(source.pdf, page.srcIndex + 1, canvas, {
      cssScale: scale,
      rotation: total,
      dpr: Math.min(2, window.devicePixelRatio || 1),
    })
    job.promise
      .then(() => {
        if (alive) setRendering(false)
      })
      .catch((err) => {
        if (alive && err?.name !== 'RenderingCancelledException') console.error('Error al renderizar la página:', err)
        if (alive) setRendering(false)
      })
    return () => {
      alive = false
      job.cancel()
    }
  }, [source, page.srcIndex, page.blank, total, scale])

  const endInteraction = useCallback(() => {
    dragRef.current = null
    window.removeEventListener('pointermove', onWindowMove)
    window.removeEventListener('pointerup', onWindowUp)
    window.removeEventListener('pointercancel', onWindowUp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onWindowMove = useCallback((e) => {
    const d = dragRef.current
    if (!d) return
    const L = live.current
    const W = L.vs.width
    const H = L.vs.height
    const dx = (e.clientX - d.startX) / L.scale
    const dy = (e.clientY - d.startY) / L.scale

    if (d.mode === 'draw' || d.mode === 'line') {
      const r = L.layerRef.current.getBoundingClientRect()
      const px = clamp((e.clientX - r.left) / L.scale, 0, W)
      const py = clamp((e.clientY - r.top) / L.scale, 0, H)
      const rect = {
        x: Math.min(d.startX, px),
        y: Math.min(d.startY, py),
        w: Math.abs(px - d.startX),
        h: Math.abs(py - d.startY),
      }
      if (d.mode === 'line') setPreview({ kind: 'line', x1: d.startX, y1: d.startY, x2: px, y2: py, ...rect })
      else setPreview({ kind: 'rect', ...rect, highlight: !!d.highlight })
      return
    }

    // Movimiento real: guardar instantánea para deshacer solo una vez por gesto.
    if (!d.snapped) {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
      d.snapped = true
      L.onSnapshot()
    }
    const o = d.orig

    if (d.mode === 'move') {
      const x = clamp(o.x + dx, 0, Math.max(0, W - Math.min(o.w, W)))
      const y = clamp(o.y + dy, 0, Math.max(0, H - Math.min(o.h, H)))
      L.onUpdateAnn(d.id, { x, y })
      return
    }

    if (d.mode === 'resize') {
      let x1 = o.x
      let y1 = o.y
      let x2 = o.x + o.w
      let y2 = o.y + o.h
      const h = d.handle
      if (h.includes('w')) x1 = clamp(x1 + dx, 0, x2 - d.minW)
      if (h.includes('e')) x2 = clamp(x2 + dx, x1 + d.minW, W)
      if (h.includes('n')) y1 = clamp(y1 + dy, 0, y2 - d.minH)
      if (h.includes('s')) y2 = clamp(y2 + dy, y1 + d.minH, H)
      let w = x2 - x1
      let hh = y2 - y1
      if (o.type === 'image' && e.shiftKey) {
        const ratio = o.w / o.h
        hh = w / ratio
        if (h.includes('n')) y1 = y2 - hh
        else y2 = y1 + hh
        if (y2 > H) {
          y2 = H
          hh = y2 - y1
          w = hh * ratio
          if (h.includes('w')) x1 = x2 - w
          else x2 = x1 + w
        }
      }
      if (o.type === 'text') L.onUpdateAnn(d.id, { x: x1, w, h: estimateTextHeight(o.text, o.fontSize, w) })
      else L.onUpdateAnn(d.id, { x: x1, y: y1, w, h: hh })
    }
  }, [])

  const onWindowUp = useCallback((e) => {
    const d = dragRef.current
    if (!d) return
    const L = live.current
    if (d.mode === 'draw' || d.mode === 'line') {
      setPreview(null)
      if (e.type === 'pointercancel') {
        L.onToolDone()
        endInteraction()
        return
      }
      const r = L.layerRef.current.getBoundingClientRect()
      const px = clamp((e.clientX - r.left) / L.scale, 0, L.vs.width)
      const py = clamp((e.clientY - r.top) / L.scale, 0, L.vs.height)
      if (d.mode === 'line') {
        if (Math.hypot(px - d.startX, py - d.startY) >= 5) {
          const style = L.lineStyle || {}
          L.onAddAnn({
            type: 'line',
            ...makeLineGeom(d.startX, d.startY, px, py),
            color: style.color || '#dc2626',
            opacity: style.opacity ?? 1,
            thickness: Math.max(0.5, Number(style.thickness) || 2),
          })
        }
      } else {
        const rect = {
          x: Math.min(d.startX, px),
          y: Math.min(d.startY, py),
          w: Math.abs(px - d.startX),
          h: Math.abs(py - d.startY),
        }
        if (d.highlight && rect.w >= 4 && rect.h >= 4) {
          const style = L.highlightStyle || {}
          L.onAddAnn({
            type: 'rect',
            ...rect,
            color: style.color || '#fde047',
            opacity: style.opacity ?? 0.4,
            borderColor: null,
            borderWidth: 0,
          })
        } else if (!d.highlight && rect.w >= 6 && rect.h >= 6) {
          L.onAddAnn({
            type: 'rect',
            ...rect,
            color: L.rectStyle.color,
            opacity: L.rectStyle.opacity,
            borderColor: L.rectStyle.borderColor || null,
            borderWidth: Number(L.rectStyle.borderWidth) || 0,
          })
        }
      }
      L.onToolDone()
    }
    endInteraction()
  }, [endInteraction])

  const startInteraction = (data) => {
    dragRef.current = data
    window.addEventListener('pointermove', onWindowMove)
    window.addEventListener('pointerup', onWindowUp)
    window.addEventListener('pointercancel', onWindowUp)
  }

  const handleAnnDown = (e, ann) => {
    const L = live.current
    if (e.button !== 0 || L.tool !== 'select') return
    e.stopPropagation()
    e.preventDefault()
    L.onSelectAnn(ann.id)
    startInteraction({
      mode: 'move',
      id: ann.id,
      startX: e.clientX,
      startY: e.clientY,
      orig: { x: ann.x, y: ann.y, w: ann.w, h: ann.h, type: ann.type },
      snapped: false,
    })
  }

  const handleResizeDown = (e, ann, handle) => {
    e.stopPropagation()
    e.preventDefault()
    dragRef.current = {
      mode: 'resize',
      id: ann.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { x: ann.x, y: ann.y, w: ann.w, h: ann.h, type: ann.type, text: ann.text, fontSize: ann.fontSize },
      minW: ann.type === 'text' ? 40 : ann.type === 'line' ? 4 : 10,
      minH: ann.type === 'line' ? 4 : 10,
      snapped: false,
    }
    window.addEventListener('pointermove', onWindowMove)
    window.addEventListener('pointerup', onWindowUp)
    window.addEventListener('pointercancel', onWindowUp)
  }

  const handleLayerDown = (e) => {
    if (e.button !== 0) return
    const L = live.current
    if (L.tool === 'select') {
      L.onSelectAnn(null)
      return
    }
    // Evita que el navegador robe el foco (p. ej. al enfocar el cuadro de texto recién creado).
    e.preventDefault()
    const r = layerRef.current.getBoundingClientRect()
    const px = clamp((e.clientX - r.left) / L.scale, 0, L.vs.width)
    const py = clamp((e.clientY - r.top) / L.scale, 0, L.vs.height)

    if (L.tool === 'text') {
      const fontSize = Math.max(6, Number(L.textStyle.fontSize) || 18)
      const lineH = fontSize * 1.25
      const w = clamp(L.textStyle.width || 220, 40, Math.max(40, L.vs.width))
      const x = clamp(px - 2, 0, Math.max(0, L.vs.width - w))
      const y = clamp(py - lineH / 2, 0, Math.max(0, L.vs.height - lineH))
      L.onAddAnn({
        type: 'text',
        x,
        y,
        w,
        h: lineH,
        text: '',
        fontFamily: L.textStyle.fontFamily,
        fontSize,
        bold: L.textStyle.bold,
        color: L.textStyle.color,
        opacity: 1,
        _fresh: true,
      })
      L.onToolDone()
      return
    }

    if (L.tool === 'rect') {
      startInteraction({ mode: 'draw', startX: px, startY: py })
      return
    }
    if (L.tool === 'highlight') {
      startInteraction({ mode: 'draw', startX: px, startY: py, highlight: true })
      return
    }
    if (L.tool === 'line') {
      startInteraction({ mode: 'line', startX: px, startY: py })
    }
  }

  const canEdit = tool === 'select'

  return (
    <div
      className="page-frame"
      style={{ width: cssW, height: cssH }}
      onDragStart={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="page-canvas"
        style={{ width: cssW, height: cssH, display: page.blank ? 'none' : 'block' }}
      />
      <div
        ref={layerRef}
        className={`ann-layer tool-${tool}`}
        style={{ width: cssW, height: cssH, cursor: tool === 'select' ? 'default' : 'crosshair' }}
        onPointerDown={handleLayerDown}
      >
        {anns.map((a) => {
          const selected = a.id === selectedAnnId
          const base = { position: 'absolute', left: a.x * scale, top: a.y * scale }

          if (a.type === 'line') {
            const wPx = Math.max(1, a.w * scale)
            const hPx = Math.max(1, a.h * scale)
            const stroke = Math.max(1, (Number(a.thickness) || 2) * scale)
            return (
              <div
                key={a.id}
                className={`ann ann-line${selected ? ' selected' : ''}`}
                style={{ ...base, width: wPx, height: hPx, opacity: a.opacity ?? 1 }}
                onPointerDown={(e) => handleAnnDown(e, a)}
              >
                <svg width={wPx} height={hPx} aria-hidden="true">
                  <line
                    x1={(a.u1 ?? 0) * wPx}
                    y1={(a.v1 ?? 0) * hPx}
                    x2={(a.u2 ?? 1) * wPx}
                    y2={(a.v2 ?? 1) * hPx}
                    stroke={a.color || '#dc2626'}
                    strokeWidth={stroke}
                    strokeLinecap="round"
                  />
                </svg>
                {selected &&
                  canEdit &&
                  CORNERS.map((h) => (
                    <span key={h} className={`handle handle-${h}`} onPointerDown={(e) => handleResizeDown(e, a, h)} />
                  ))}
              </div>
            )
          }

          if (a.type === 'text') {
            return (
              <div
                key={a.id}
                className={`ann ann-text${selected ? ' selected' : ''}`}
                style={{
                  ...base,
                  width: Math.max(8, a.w * scale),
                  height: Math.max(4, a.h * scale),
                  fontSize: a.fontSize * scale,
                  lineHeight: 1.25,
                  fontFamily: FONT_CSS[a.fontFamily] || FONT_CSS.helvetica,
                  fontWeight: a.bold ? 700 : 400,
                  color: a.color,
                  opacity: a.opacity ?? 1,
                }}
                onPointerDown={(e) => handleAnnDown(e, a)}
              >
                {a.text ? (
                  a.text
                ) : (
                  <span className="ann-placeholder">{selected ? 'Escribe el texto…' : ' '}</span>
                )}
                {selected && canEdit && (
                  <span
                    className="handle handle-e"
                    title="Cambiar ancho"
                    onPointerDown={(e) => handleResizeDown(e, a, 'e')}
                  />
                )}
              </div>
            )
          }

          if (a.type === 'rect') {
            return (
              <div
                key={a.id}
                className={`ann ann-rect${selected ? ' selected' : ''}`}
                style={{
                  ...base,
                  width: a.w * scale,
                  height: a.h * scale,
                  background: hexToRgba(a.color, a.opacity ?? 0.35),
                  border: a.borderWidth ? `${Math.max(1, a.borderWidth * scale)}px solid ${a.borderColor}` : undefined,
                }}
                onPointerDown={(e) => handleAnnDown(e, a)}
              >
                {selected &&
                  canEdit &&
                  CORNERS.map((h) => (
                    <span
                      key={h}
                      className={`handle handle-${h}`}
                      onPointerDown={(e) => handleResizeDown(e, a, h)}
                    />
                  ))}
              </div>
            )
          }

          if (a.type === 'image') {
            return (
              <div
                key={a.id}
                className={`ann ann-image${selected ? ' selected' : ''}`}
                style={{ ...base, width: a.w * scale, height: a.h * scale, opacity: a.opacity ?? 1 }}
                onPointerDown={(e) => handleAnnDown(e, a)}
              >
                <img src={a.url} alt="" draggable={false} />
                {selected &&
                  canEdit &&
                  CORNERS.map((h) => (
                    <span
                      key={h}
                      className={`handle handle-${h}`}
                      onPointerDown={(e) => handleResizeDown(e, a, h)}
                    />
                  ))}
              </div>
            )
          }
          return null
        })}

        {preview && preview.kind === 'line' && (
          <svg className="ann-preview-line" width={cssW} height={cssH} aria-hidden="true">
            <line
              x1={preview.x1 * scale}
              y1={preview.y1 * scale}
              x2={preview.x2 * scale}
              y2={preview.y2 * scale}
              stroke={props.lineStyle?.color || '#dc2626'}
              strokeWidth={Math.max(1, (Number(props.lineStyle?.thickness) || 2) * scale)}
              strokeLinecap="round"
              strokeDasharray="6 4"
            />
          </svg>
        )}
        {preview && preview.kind === 'rect' && (
          <div
            className="ann-preview"
            style={{
              left: preview.x * scale,
              top: preview.y * scale,
              width: preview.w * scale,
              height: preview.h * scale,
              background: preview.highlight
                ? hexToRgba(props.highlightStyle?.color || '#fde047', Math.max(0.2, props.highlightStyle?.opacity ?? 0.4))
                : hexToRgba(props.rectStyle.color, Math.max(0.15, props.rectStyle.opacity)),
              borderColor: preview.highlight ? 'transparent' : props.rectStyle.borderColor || undefined,
            }}
          />
        )}
      </div>

      {rendering && !page.blank && (
        <div className="page-loading">
          <span className="spinner" /> Renderizando…
        </div>
      )}
    </div>
  )
}
