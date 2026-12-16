import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PageCanvas from './components/PageCanvas.jsx'
import Thumbnail from './components/Thumbnail.jsx'
import {
  IconBold,
  IconChevronL,
  IconChevronR,
  IconClose,
  IconCopy,
  IconCursor,
  IconDroplet,
  IconFit,
  IconFolder,
  IconHash,
  IconImage,
  IconMerge,
  IconPlus,
  IconRedo,
  IconRotateL,
  IconRotateR,
  IconSave,
  IconSquare,
  IconText,
  IconTrash,
  IconUndo,
  IconZoomIn,
  IconZoomOut,
} from './components/Icons.jsx'
import { clamp, estimateTextHeight, norm360, rotateAnnRect, uid, viewSize } from './lib/coords.js'
import { buildPdf, FONT_OPTIONS } from './lib/export.js'
import { openPdfSource, readPageMetas } from './lib/pdfjs.js'

const A4 = { w0: 595.28, h0: 841.89 }
const emptyHistory = { past: [], present: { pages: [], anns: [] }, future: [] }

export default function App() {
  const [sources, setSources] = useState({})
  const [history, setHistory] = useState(emptyHistory)
  const [currentPageId, setCurrentPageId] = useState(null)
  const [selectedAnnId, setSelectedAnnId] = useState(null)
  const [tool, setTool] = useState('select')
  const [zoom, setZoom] = useState(1)
  const [stageW, setStageW] = useState(0)
  const [textStyle, setTextStyle] = useState({ fontFamily: 'helvetica', fontSize: 18, bold: false, color: '#1d4ed8', width: 240 })
  const [rectStyle, setRectStyle] = useState({ color: '#facc15', opacity: 0.4 })
  const [wm, setWm] = useState({ text: '', size: 56, opacity: 0.22, color: '#6b7280' })
  const [pn, setPn] = useState({ enabled: false, format: '{n} / {total}', position: 'center', size: 10, color: '#444444' })
  const [busy, setBusy] = useState(null)
  const [toast, setToast] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const [thumbDrag, setThumbDrag] = useState(null)
  const [focusEdit, setFocusEdit] = useState(0)

  const fileInputRef = useRef(null)
  const mergeInputRef = useRef(null)
  const imageInputRef = useRef(null)
  const stageRef = useRef(null)
  const textAreaRef = useRef(null)
  const toastTimer = useRef(null)

  const pages = history.present.pages
  const anns = history.present.anns
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  const annsRef = useRef(anns)
  annsRef.current = anns
  const sourcesRef = useRef(sources)
  sourcesRef.current = sources
  const currentPageIdRef = useRef(currentPageId)
  currentPageIdRef.current = currentPageId
  const selectedAnnIdRef = useRef(selectedAnnId)
  selectedAnnIdRef.current = selectedAnnId

  const currentIndex = pages.findIndex((p) => p.id === currentPageId)
  const currentPage = currentIndex >= 0 ? pages[currentIndex] : null
  const currentSource = currentPage && currentPage.sourceId ? sources[currentPage.sourceId] : null
  const currentVS = currentPage ? viewSize(currentPage.w0, currentPage.h0, currentPage.srcRotate + currentPage.rot) : null
  const pageAnns = useMemo(() => anns.filter((a) => a.pageId === currentPageId), [anns, currentPageId])
  const selectedAnn = anns.find((a) => a.id === selectedAnnId) || null
  const fitScale = currentVS && stageW ? clamp((stageW - 96) / currentVS.width, 0.15, 3) : 1

  const notify = useCallback((type, text) => {
    setToast({ type, text })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), type === 'error' ? 6500 : 3500)
  }, [])

  // ---------------------------------------------------------------- historial
  const mutate = useCallback((fn, push = true) => {
    setHistory((d) => {
      const next = fn(d.present)
      if (next === d.present) return d
      if (!push) return { ...d, present: next }
      return { past: [...d.past, d.present].slice(-80), present: next, future: [] }
    })
  }, [])

  const snapshot = useCallback(() => {
    setHistory((d) => ({ past: [...d.past, d.present].slice(-80), present: d.present, future: [] }))
  }, [])

  const undo = useCallback(() => {
    setHistory((d) => {
      if (!d.past.length) return d
      return { past: d.past.slice(0, -1), present: d.past[d.past.length - 1], future: [d.present, ...d.future].slice(0, 80) }
    })
  }, [])

  const redo = useCallback(() => {
    setHistory((d) => {
      if (!d.future.length) return d
      return { past: [...d.past, d.present].slice(-80), present: d.future[0], future: d.future.slice(1) }
    })
  }, [])

  // ------------------------------------------------------- selección / página
  useEffect(() => {
    if (pages.length && !pages.some((p) => p.id === currentPageId)) setCurrentPageId(pages[0].id)
    if (!pages.length && currentPageId) setCurrentPageId(null)
  }, [pages, currentPageId])

  useEffect(() => {
    if (selectedAnnId && !anns.some((a) => a.id === selectedAnnId)) setSelectedAnnId(null)
  }, [anns, selectedAnnId])

  // Al crear un texto nuevo, enfocar su cuadro de edición en el inspector.
  useEffect(() => {
    if (focusEdit > 0 && selectedAnn?.type === 'text') {
      const annId = selectedAnn.id
      setFocusEdit(0)
      // Se aplaza al siguiente tick para que el clic que creó el texto termine antes.
      setTimeout(() => {
        if (selectedAnnIdRef.current === annId) textAreaRef.current?.focus({ preventScroll: true })
      }, 0)
    }
  }, [focusEdit, selectedAnn])

  // -------------------------------------------------------------- zoom / fit
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    setStageW(el.clientWidth)
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width
      if (w) setStageW(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fittedFor = useRef('')
  useEffect(() => {
    if (!currentPage || !stageW || !currentVS) return
    if (fittedFor.current !== currentPage.id) {
      fittedFor.current = currentPage.id
      setZoom(clamp((stageW - 96) / currentVS.width, 0.15, 3))
    }
  }, [currentPage, stageW, currentVS])

  const zoomBy = (factor) => setZoom((z) => clamp(z * factor, 0.15, 5))
  const fitToScreen = () => {
    fittedFor.current = currentPageId
    setZoom(fitScale)
  }

  // ------------------------------------------------------------ abrir / unir
  const addFiles = useCallback(
    async (fileList, { replace = false } = {}) => {
      const files = Array.from(fileList || []).filter(
        (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name),
      )
      if (!files.length) {
        notify('error', 'Selecciona archivos PDF.')
        return
      }
      setBusy(files.length > 1 ? `Abriendo ${files.length} PDF…` : 'Abriendo PDF…')
      try {
        const nextSources = replace ? {} : { ...sourcesRef.current }
        const newPages = []
        for (const file of files) {
          const bytes = new Uint8Array(await file.arrayBuffer())
          if (!bytes.length) throw new Error(`"${file.name}" está vacío.`)
          let pdf
          try {
            pdf = await openPdfSource(bytes)
          } catch (err) {
            if (err?.name === 'PasswordException') {
              throw new Error(`"${file.name}" está protegido con contraseña y no se puede abrir.`)
            }
            throw new Error(`No se pudo abrir "${file.name}": ${err?.message || 'PDF inválido'}`)
          }
          const metas = await readPageMetas(pdf)
          const id = uid()
          nextSources[id] = { id, name: file.name, bytes, pdf, metas }
          metas.forEach((m, idx) => {
            newPages.push({
              id: uid(),
              sourceId: id,
              srcIndex: idx,
              blank: false,
              w0: m.w0,
              h0: m.h0,
              srcRotate: m.srcRotate,
              rot: 0,
              view: m.view,
            })
          })
        }
        if (!newPages.length) throw new Error('El PDF no contiene páginas.')
        setSources(nextSources)
        if (replace) {
          setHistory({ past: [], present: { pages: newPages, anns: [] }, future: [] })
          setSelectedAnnId(null)
          setTool('select')
          setCurrentPageId(newPages[0].id)
        } else {
          mutate((prev) => ({ pages: [...prev.pages, ...newPages], anns: prev.anns }))
          if (!currentPageIdRef.current) setCurrentPageId(newPages[0].id)
        }
        notify('ok', `${files.length === 1 ? `"${files[0].name}"` : `${files.length} PDF`} · ${newPages.length} página${newPages.length === 1 ? '' : 's'}`)
      } catch (err) {
        console.error(err)
        notify('error', err?.message || 'No se pudo abrir el archivo.')
      } finally {
        setBusy(null)
      }
    },
    [mutate, notify],
  )

  // ----------------------------------------------------------- ops. páginas
  const addBlankPage = () => {
    const p = { id: uid(), sourceId: null, srcIndex: -1, blank: true, w0: A4.w0, h0: A4.h0, srcRotate: 0, rot: 0, view: null }
    const idx = pagesRef.current.findIndex((x) => x.id === currentPageIdRef.current)
    mutate((prev) => {
      const list = [...prev.pages]
      list.splice(idx >= 0 ? idx + 1 : list.length, 0, p)
      return { ...prev, pages: list }
    })
    setCurrentPageId(p.id)
    setSelectedAnnId(null)
  }

  const deletePage = useCallback(
    (id) => {
      const list = pagesRef.current
      const idx = list.findIndex((p) => p.id === id)
      if (idx < 0) return
      mutate((prev) => ({
        pages: prev.pages.filter((p) => p.id !== id),
        anns: prev.anns.filter((a) => a.pageId !== id),
      }))
      if (currentPageIdRef.current === id) {
        const next = list[idx + 1] || list[idx - 1]
        setCurrentPageId(next ? next.id : null)
        setSelectedAnnId(null)
      }
    },
    [mutate],
  )

  const duplicatePage = (id) => {
    const src = pagesRef.current.find((p) => p.id === id)
    if (!src) return
    const copy = { ...src, id: uid() }
    const clonedAnns = annsRef.current
      .filter((a) => a.pageId === id)
      .map((a) => ({ ...a, id: uid(), pageId: copy.id }))
    mutate((prev) => {
      const list = [...prev.pages]
      const at = list.findIndex((p) => p.id === id)
      list.splice(at + 1, 0, copy)
      return { pages: list, anns: [...prev.anns, ...clonedAnns] }
    })
    setCurrentPageId(copy.id)
    setSelectedAnnId(null)
  }

  const rotatePage = (id, dir) => {
    const p = pagesRef.current.find((x) => x.id === id)
    if (!p) return
    const old = viewSize(p.w0, p.h0, p.srcRotate + p.rot)
    mutate((prev) => {
      const mapAnn = (a) => {
        if (a.pageId !== id) return a
        let W = old.width
        let H = old.height
        let r = { x: a.x, y: a.y, w: a.w, h: a.h }
        const steps = dir > 0 ? 1 : 3
        for (let i = 0; i < steps; i++) {
          r = rotateAnnRect(r, W, H)
          const t = W
          W = H
          H = t
        }
        if (a.type === 'text') {
          // El texto se mantiene horizontal (legible) al girar la página: se mueve su
          // ancla y se conserva el ancho (recortado si ya no cabe), recalculando el alto.
          const w = Math.min(a.w, W)
          const x = clamp(r.x, 0, Math.max(0, W - w))
          const y = clamp(r.y, 0, Math.max(0, H - a.fontSize * 1.25))
          return { ...a, x, y, w, h: estimateTextHeight(a.text, a.fontSize, w) }
        }
        return {
          ...a,
          x: clamp(r.x, 0, Math.max(0, W - r.w)),
          y: clamp(r.y, 0, Math.max(0, H - r.h)),
          w: r.w,
          h: r.h,
        }
      }
      return {
        pages: prev.pages.map((x) => (x.id === id ? { ...x, rot: norm360(x.rot + dir * 90) } : x)),
        anns: prev.anns.map(mapAnn),
      }
    })
  }

  const movePage = (from, to) => {
    if (from === to || from < 0 || to < 0) return
    mutate((prev) => {
      if (from >= prev.pages.length || to >= prev.pages.length) return prev
      const list = [...prev.pages]
      const [p] = list.splice(from, 1)
      list.splice(to, 0, p)
      return { ...prev, pages: list }
    })
  }

  // ------------------------------------------------------------ anotaciones
  const addAnn = useCallback(
    (partial) => {
      const page = pagesRef.current.find((p) => p.id === currentPageIdRef.current)
      if (!page) return
      const vs = viewSize(page.w0, page.h0, page.srcRotate + page.rot)
      const { _fresh, ...rest } = partial
      const ann = { ...rest, id: uid(), pageId: page.id }
      ann.w = Math.min(ann.w, vs.width)
      ann.h = Math.min(ann.h, vs.height)
      ann.x = clamp(ann.x, 0, Math.max(0, vs.width - ann.w))
      ann.y = clamp(ann.y, 0, Math.max(0, vs.height - ann.h))
      mutate((prev) => ({ ...prev, anns: [...prev.anns, ann] }))
      setSelectedAnnId(ann.id)
      if (ann.type === 'text') setFocusEdit((n) => n + 1)
    },
    [mutate],
  )

  const updateAnn = useCallback(
    (id, patch) => {
      mutate((prev) => ({ ...prev, anns: prev.anns.map((a) => (a.id === id ? { ...a, ...patch } : a)) }), false)
    },
    [mutate],
  )

  const patchText = useCallback(
    (id, patch, push = false) => {
      mutate((prev) => ({
        ...prev,
        anns: prev.anns.map((a) => {
          if (a.id !== id) return a
          const next = { ...a, ...patch }
          if (next.type === 'text') next.h = estimateTextHeight(next.text, next.fontSize, next.w)
          return next
        }),
      }), push)
    },
    [mutate],
  )

  const deleteAnn = useCallback(
    (id) => {
      mutate((prev) => ({ ...prev, anns: prev.anns.filter((a) => a.id !== id) }))
      if (selectedAnnIdRef.current === id) setSelectedAnnId(null)
    },
    [mutate],
  )

  const bringToFront = (id) => {
    mutate((prev) => {
      const target = prev.anns.find((a) => a.id === id)
      if (!target) return prev
      return { ...prev, anns: [...prev.anns.filter((a) => a.id !== id), target] }
    })
  }

  // ---------------------------------------------------------------- imágenes
  const addImageFile = async (file) => {
    if (!file) return
    const page = pagesRef.current.find((p) => p.id === currentPageIdRef.current)
    if (!page) return
    try {
      let bytes
      let mime
      if (file.type === 'image/png' || file.type === 'image/jpeg') {
        bytes = new Uint8Array(await file.arrayBuffer())
        mime = file.type
      } else {
        // Cualquier otro formato (webp, gif, bmp…) se convierte a PNG.
        const bmp = await createImageBitmap(file)
        const c = document.createElement('canvas')
        c.width = bmp.width
        c.height = bmp.height
        c.getContext('2d').drawImage(bmp, 0, 0)
        const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo convertir la imagen.'))), 'image/png'))
        bytes = new Uint8Array(await blob.arrayBuffer())
        mime = 'image/png'
        bmp.close?.()
      }
      if (!bytes.length) throw new Error('La imagen está vacía.')
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
      const dims = await new Promise((res, rej) => {
        const img = new Image()
        img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight })
        img.onerror = () => rej(new Error('La imagen no es válida.'))
        img.src = url
      })
      const vs = viewSize(page.w0, page.h0, page.srcRotate + page.rot)
      const maxW = vs.width * 0.7
      const maxH = vs.height * 0.7
      const k = Math.min(maxW / dims.w, maxH / dims.h, 1)
      const w = dims.w * k
      const h = dims.h * k
      addAnn({ type: 'image', bytes, mime, url, x: (vs.width - w) / 2, y: (vs.height - h) / 2, w, h, opacity: 1 })
      setTool('select')
    } catch (err) {
      console.error(err)
      notify('error', `No se pudo insertar la imagen: ${err?.message || 'formato no soportado'}`)
    }
  }

  // ------------------------------------------------------------------ guardar
  const handleSave = useCallback(async () => {
    const cur = pagesRef.current
    if (!cur.length) return
    setBusy('Generando PDF…')
    try {
      const payloadSources = {}
      for (const [id, s] of Object.entries(sourcesRef.current)) payloadSources[id] = { bytes: s.bytes, name: s.name }
      const firstSrc = cur.map((p) => (p.sourceId ? sourcesRef.current[p.sourceId] : null)).find(Boolean)
      const baseName = (firstSrc?.name || 'documento').replace(/\.pdf$/i, '')
      const { bytes, warnings } = await buildPdf({
        sources: payloadSources,
        pages: cur.map((p) => ({ ...p })),
        anns: annsRef.current.map((a) => ({ ...a })),
        options: {
          title: baseName,
          watermark: wm.text.trim() ? wm : null,
          pageNumbers: pn,
        },
      })
      const blob = new Blob([bytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${baseName}-editado.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      if (warnings.length) notify('warn', `PDF guardado, pero: ${warnings[0]}`)
      else notify('ok', `PDF guardado: ${baseName}-editado.pdf (${Math.max(1, Math.round(bytes.length / 1024))} KB)`)
    } catch (err) {
      console.error(err)
      notify('error', `No se pudo guardar el PDF: ${err?.message || 'error desconocido'}`)
    } finally {
      setBusy(null)
    }
  }, [mutate, notify, wm, pn])

  // Aviso del navegador si se intenta cerrar la pestaña con un documento abierto.
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!pagesRef.current.length) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  // ----------------------------------------------------------------- teclado
  const keyRef = useRef({})
  keyRef.current = { handleSave, undo, redo, deleteAnn, setTool }
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      const k = keyRef.current
      const mod = e.ctrlKey || e.metaKey
      const key = (e.key || '').toLowerCase()
      if (mod && key === 's') {
        e.preventDefault()
        if (pagesRef.current.length) k.handleSave()
        return
      }
      if (typing) return
      if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) k.redo()
        else k.undo()
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        k.redo()
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnIdRef.current) {
        e.preventDefault()
        k.deleteAnn(selectedAnnIdRef.current)
        return
      }
      if (e.key === 'Escape') {
        k.setTool('select')
        setSelectedAnnId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ------------------------------------------------------------------- render
  const hasPages = pages.length > 0

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
          e.preventDefault()
          if (!dragOver) setDragOver(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget)) setDragOver(false)
      }}
      onDrop={(e) => {
        if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
        e.preventDefault()
        setDragOver(false)
        if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files, { replace: !pagesRef.current.length })
      }}
    >
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="26" height="26">
              <rect width="32" height="32" rx="8" fill="#e5484d" />
              <path d="M9 7h9l5 5v13H9z" fill="#fff" />
              <path d="M18 7v5h5" fill="#f5c2c3" />
              <path d="M12.5 16h7M12.5 19h7M12.5 22h4" stroke="#e5484d" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </span>
          <span className="brand-name">
            Rehoja <small>Editor PDF · local</small>
          </span>
        </div>

        <div className="topbar-group">
          <button className="btn" onClick={() => fileInputRef.current?.click()} title="Abrir un PDF (reemplaza el documento actual)">
            <IconFolder /> Abrir PDF
          </button>
          <button className="btn" onClick={() => mergeInputRef.current?.click()} disabled={!hasPages} title="Añadir las páginas de otro PDF al final">
            <IconMerge /> Añadir PDF
          </button>
        </div>

        <div className="topbar-group">
          <button className="btn icon" onClick={undo} disabled={!history.past.length} title="Deshacer (Ctrl+Z)">
            <IconUndo />
          </button>
          <button className="btn icon" onClick={redo} disabled={!history.future.length} title="Rehacer (Ctrl+Y)">
            <IconRedo />
          </button>
        </div>

        <div className="topbar-spacer" />

        {hasPages && (
          <div className="topbar-group zoom-group">
            <button className="btn icon" onClick={() => zoomBy(1 / 1.2)} title="Alejar">
              <IconZoomOut />
            </button>
            <span className="zoom-label" title="Zoom">
              {Math.round(zoom * 100)}%
            </span>
            <button className="btn icon" onClick={() => zoomBy(1.2)} title="Acercar">
              <IconZoomIn />
            </button>
            <button className="btn icon" onClick={fitToScreen} title="Ajustar a la ventana">
              <IconFit />
            </button>
          </div>
        )}

        <button className="btn primary" onClick={handleSave} disabled={!hasPages || !!busy} title="Descargar el PDF editado (Ctrl+S)">
          <IconSave /> Guardar PDF
        </button>

        <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; addFiles(f, { replace: true }) }} />
        <input ref={mergeInputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; addFiles(f, { replace: false }) }} />
      </header>

      <div className="workspace">
        {hasPages && (
          <aside className="pages-panel">
            <div className="panel-head">
              <span>Páginas</span>
              <span className="badge">{pages.length}</span>
            </div>
            <div className="pages-list">
              {pages.map((p, i) => {
                const src = p.sourceId ? sources[p.sourceId] : null
                return (
                  <div
                    key={p.id}
                    className={`page-item${p.id === currentPageId ? ' active' : ''}${thumbDrag === i ? ' dragging' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      setThumbDrag(i)
                      e.dataTransfer.effectAllowed = 'move'
                      try {
                        e.dataTransfer.setData('text/plain', String(i))
                      } catch { /* algunos navegadores lo exigen */ }
                    }}
                    onDragOver={(e) => {
                      if (thumbDrag !== null) e.preventDefault()
                    }}
                    onDrop={(e) => {
                      if (thumbDrag === null) return
                      e.preventDefault()
                      e.stopPropagation()
                      movePage(thumbDrag, i)
                      setThumbDrag(null)
                    }}
                    onDragEnd={() => setThumbDrag(null)}
                    onClick={() => {
                      setCurrentPageId(p.id)
                      setSelectedAnnId(null)
                    }}
                  >
                    <span className="page-num">{i + 1}</span>
                    <div className="thumb-box">
                      <Thumbnail source={src} page={p} width={128} />
                    </div>
                    <div className="page-actions">
                      <button title="Rotar a la izquierda" onClick={(e) => { e.stopPropagation(); rotatePage(p.id, -1) }}>
                        <IconRotateL size={14} />
                      </button>
                      <button title="Rotar a la derecha" onClick={(e) => { e.stopPropagation(); rotatePage(p.id, 1) }}>
                        <IconRotateR size={14} />
                      </button>
                      <button title="Duplicar página" onClick={(e) => { e.stopPropagation(); duplicatePage(p.id) }}>
                        <IconCopy size={14} />
                      </button>
                      <button className="danger" title="Eliminar página" onClick={(e) => { e.stopPropagation(); deletePage(p.id) }}>
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="panel-foot">
              <button className="btn ghost" onClick={addBlankPage} title="Insertar una página en blanco (A4) después de la actual">
                <IconPlus size={16} /> Página en blanco
              </button>
            </div>
          </aside>
        )}

        <section className={`stage${hasPages ? '' : ' empty'}`} ref={stageRef}>
          {hasPages ? (
            <>
              <div className="stage-scroll">
                <div className="stage-inner">
                  {currentPage && (
                    <PageCanvas
                      page={currentPage}
                      source={currentSource}
                      anns={pageAnns}
                      scale={zoom}
                      tool={tool}
                      selectedAnnId={selectedAnnId}
                      textStyle={textStyle}
                      rectStyle={rectStyle}
                      onSelectAnn={setSelectedAnnId}
                      onUpdateAnn={updateAnn}
                      onSnapshot={snapshot}
                      onAddAnn={addAnn}
                      onToolDone={() => setTool('select')}
                    />
                  )}
                </div>
              </div>
              <div className="stage-bar">
                <button className="btn icon sm" disabled={currentIndex <= 0} onClick={() => { setCurrentPageId(pages[currentIndex - 1].id); setSelectedAnnId(null) }} title="Página anterior">
                  <IconChevronL size={16} />
                </button>
                <span className="stage-bar-text">
                  Página {currentIndex + 1} de {pages.length}
                  {currentSource ? <em> · {currentSource.name}</em> : currentPage?.blank ? <em> · página en blanco</em> : null}
                </span>
                <button className="btn icon sm" disabled={currentIndex >= pages.length - 1} onClick={() => { setCurrentPageId(pages[currentIndex + 1].id); setSelectedAnnId(null) }} title="Página siguiente">
                  <IconChevronR size={16} />
                </button>
              </div>
            </>
          ) : (
            <Welcome onOpen={() => fileInputRef.current?.click()} />
          )}
        </section>

        {hasPages && (
          <aside className="inspector">
            <div className="inspector-scroll">
              <section className="insp-section">
                <h3>Herramientas</h3>
                <div className="tools-grid">
                  <button className={`tool${tool === 'select' ? ' active' : ''}`} onClick={() => setTool('select')} title="Seleccionar y mover (Esc)">
                    <IconCursor /> Seleccionar
                  </button>
                  <button className={`tool${tool === 'text' ? ' active' : ''}`} onClick={() => { setTool('text'); setSelectedAnnId(null) }} disabled={!currentPage} title="Añadir texto">
                    <IconText /> Texto
                  </button>
                  <button className="tool" onClick={() => imageInputRef.current?.click()} disabled={!currentPage} title="Insertar imagen (PNG/JPG)">
                    <IconImage /> Imagen
                  </button>
                  <button className={`tool${tool === 'rect' ? ' active' : ''}`} onClick={() => { setTool('rect'); setSelectedAnnId(null) }} disabled={!currentPage} title="Dibujar rectángulo">
                    <IconSquare /> Rectángulo
                  </button>
                </div>
                <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; addImageFile(f) }} />
                {tool === 'text' && <p className="hint">Haz clic en la página para colocar un cuadro de texto y escribe su contenido aquí.</p>}
                {tool === 'rect' && <p className="hint">Arrastra el ratón sobre la página para dibujar el rectángulo.</p>}
              </section>

              {selectedAnn?.type === 'text' && (
                <section className="insp-section">
                  <h3>
                    Texto seleccionado
                    <button className="link-danger" onClick={() => deleteAnn(selectedAnn.id)} title="Eliminar (Supr)">
                      <IconTrash size={15} /> Eliminar
                    </button>
                  </h3>
                  <label className="field">
                    <span>Contenido</span>
                    <textarea
                      key={selectedAnn.id}
                      ref={textAreaRef}
                      value={selectedAnn.text}
                      placeholder="Escribe aquí…"
                      rows={3}
                      onFocus={() => snapshot()}
                      onChange={(e) => patchText(selectedAnn.id, { text: e.target.value })}
                    />
                  </label>
                  <div className="row">
                    <label className="field grow">
                      <span>Fuente</span>
                      <select value={selectedAnn.fontFamily} onChange={(e) => patchText(selectedAnn.id, { fontFamily: e.target.value }, true)}>
                        {FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field w-num">
                      <span>Tamaño</span>
                      <input
                        type="number"
                        min="4"
                        max="400"
                        value={Math.round(selectedAnn.fontSize)}
                        onFocus={snapshot}
                        onChange={(e) => patchText(selectedAnn.id, { fontSize: clamp(Number(e.target.value) || 12, 4, 400) })}
                      />
                    </label>
                  </div>
                  <div className="row">
                    <label className="field">
                      <span>Color</span>
                      <input type="color" value={selectedAnn.color} onFocus={snapshot} onChange={(e) => patchText(selectedAnn.id, { color: e.target.value })} />
                    </label>
                    <button
                      className={`btn toggle${selectedAnn.bold ? ' on' : ''}`}
                      onClick={() => patchText(selectedAnn.id, { bold: !selectedAnn.bold }, true)}
                      title="Negrita"
                    >
                      <IconBold size={16} /> Negrita
                    </button>
                  </div>
                  <p className="hint">Arrastra el cuadro para moverlo o el tirador derecho para cambiar su ancho. Letras fuera del alfabeto latino (emoji, chino, cirílico…) no se pueden dibujar con las fuentes estándar del PDF.</p>
                </section>
              )}

              {selectedAnn?.type === 'rect' && (
                <section className="insp-section">
                  <h3>
                    Rectángulo
                    <button className="link-danger" onClick={() => deleteAnn(selectedAnn.id)}>
                      <IconTrash size={15} /> Eliminar
                    </button>
                  </h3>
                  <div className="row">
                    <label className="field">
                      <span>Color</span>
                      <input type="color" value={selectedAnn.color} onFocus={snapshot} onChange={(e) => updateAnn(selectedAnn.id, { color: e.target.value })} />
                    </label>
                    <label className="field grow">
                      <span>Opacidad · {Math.round((selectedAnn.opacity ?? 0.35) * 100)}%</span>
                      <input
                        type="range"
                        min="0.05"
                        max="1"
                        step="0.05"
                        value={selectedAnn.opacity ?? 0.35}
                        onPointerDown={snapshot}
                        onKeyDown={snapshot}
                        onChange={(e) => updateAnn(selectedAnn.id, { opacity: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                  <button className="btn ghost sm" onClick={() => bringToFront(selectedAnn.id)}>Traer al frente</button>
                </section>
              )}

              {selectedAnn?.type === 'image' && (
                <section className="insp-section">
                  <h3>
                    Imagen
                    <button className="link-danger" onClick={() => deleteAnn(selectedAnn.id)}>
                      <IconTrash size={15} /> Eliminar
                    </button>
                  </h3>
                  <label className="field">
                    <span>Opacidad · {Math.round((selectedAnn.opacity ?? 1) * 100)}%</span>
                    <input
                      type="range"
                      min="0.05"
                      max="1"
                      step="0.05"
                      value={selectedAnn.opacity ?? 1}
                      onPointerDown={snapshot}
                      onKeyDown={snapshot}
                      onChange={(e) => updateAnn(selectedAnn.id, { opacity: Number(e.target.value) })}
                    />
                  </label>
                  <div className="row">
                    <button className="btn ghost sm" onClick={() => bringToFront(selectedAnn.id)}>Traer al frente</button>
                    <button className="btn ghost sm" onClick={() => imageInputRef.current?.click()}>Cambiar imagen</button>
                  </div>
                  <p className="hint">Mantén Shift mientras arrastras una esquina para conservar la proporción.</p>
                </section>
              )}

              {selectedAnn?.type === 'text' ? null : (
                <section className="insp-section">
                  <h3>Estilo del texto</h3>
                  <div className="row">
                    <label className="field grow">
                      <span>Fuente</span>
                      <select value={textStyle.fontFamily} onChange={(e) => setTextStyle((s) => ({ ...s, fontFamily: e.target.value }))}>
                        {FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>{f.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field w-num">
                      <span>Tamaño</span>
                      <input type="number" min="4" max="400" value={textStyle.fontSize} onChange={(e) => setTextStyle((s) => ({ ...s, fontSize: clamp(Number(e.target.value) || 18, 4, 400) }))} />
                    </label>
                  </div>
                  <div className="row">
                    <label className="field">
                      <span>Color</span>
                      <input type="color" value={textStyle.color} onChange={(e) => setTextStyle((s) => ({ ...s, color: e.target.value }))} />
                    </label>
                    <button className={`btn toggle${textStyle.bold ? ' on' : ''}`} onClick={() => setTextStyle((s) => ({ ...s, bold: !s.bold }))}>
                      <IconBold size={16} /> Negrita
                    </button>
                  </div>
                </section>
              )}

              <section className="insp-section">
                <h3><IconDroplet size={15} /> Marca de agua</h3>
                <label className="field">
                  <span>Texto (vacío = sin marca)</span>
                  <input type="text" value={wm.text} placeholder="p. ej. CONFIDENCIAL" onChange={(e) => setWm((s) => ({ ...s, text: e.target.value }))} />
                </label>
                <div className="row">
                  <label className="field grow">
                    <span>Tamaño · {wm.size} pt</span>
                    <input type="range" min="12" max="160" step="2" value={wm.size} onChange={(e) => setWm((s) => ({ ...s, size: Number(e.target.value) }))} />
                  </label>
                  <label className="field grow">
                    <span>Opacidad · {Math.round(wm.opacity * 100)}%</span>
                    <input type="range" min="0.05" max="1" step="0.05" value={wm.opacity} onChange={(e) => setWm((s) => ({ ...s, opacity: Number(e.target.value) }))} />
                  </label>
                </div>
                <p className="hint">Se dibuja en diagonal sobre todas las páginas al guardar.</p>
              </section>

              <section className="insp-section">
                <h3>
                  <IconHash size={15} /> Numerar páginas
                  <label className="switch" title="Activar numeración">
                    <input type="checkbox" checked={pn.enabled} onChange={(e) => setPn((s) => ({ ...s, enabled: e.target.checked }))} />
                    <span />
                  </label>
                </h3>
                <div className={pn.enabled ? '' : 'disabled-block'}>
                  <label className="field">
                    <span>Formato</span>
                    <select value={pn.format} onChange={(e) => setPn((s) => ({ ...s, format: e.target.value }))}>
                      <option value="{n} / {total}">1 / 10</option>
                      <option value="Página {n} de {total}">Página 1 de 10</option>
                      <option value="{n}">1</option>
                    </select>
                  </label>
                  <div className="row">
                    <label className="field grow">
                      <span>Posición</span>
                      <select value={pn.position} onChange={(e) => setPn((s) => ({ ...s, position: e.target.value }))}>
                        <option value="center">Centro inferior</option>
                        <option value="left">Izquierda inferior</option>
                        <option value="right">Derecha inferior</option>
                      </select>
                    </label>
                    <label className="field w-num">
                      <span>Tamaño</span>
                      <input type="number" min="5" max="36" value={pn.size} onChange={(e) => setPn((s) => ({ ...s, size: clamp(Number(e.target.value) || 10, 5, 36) }))} />
                    </label>
                  </div>
                </div>
              </section>

              <section className="insp-section tips">
                <h3>Atajos</h3>
                <ul>
                  <li><kbd>Supr</kbd> elimina la anotación seleccionada</li>
                  <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> deshacer / rehacer</li>
                  <li><kbd>Ctrl</kbd>+<kbd>S</kbd> guardar PDF</li>
                  <li><kbd>Esc</kbd> volver a «Seleccionar»</li>
                </ul>
              </section>
            </div>
          </aside>
        )}
      </div>

      {dragOver && (
        <div className="drop-overlay">
          <div className="drop-box">
            <IconFolder size={40} />
            <strong>Suelta el PDF para {hasPages ? 'añadirlo al final' : 'abrirlo'}</strong>
          </div>
        </div>
      )}

      {busy && (
        <div className="busy-overlay">
          <div className="busy-box">
            <span className="spinner big" />
            <span>{busy}</span>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label="Cerrar aviso">
            <IconClose size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

function Welcome({ onOpen }) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-icon">
          <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
            <rect x="8" y="4" width="40" height="52" rx="5" fill="#2a2f3a" stroke="#4b5563" strokeWidth="2" />
            <path d="M36 4l12 12H40a4 4 0 01-4-4V4z" fill="#3f4654" />
            <path d="M17 26h22M17 33h22M17 40h14" stroke="#8b93a1" strokeWidth="3" strokeLinecap="round" />
            <circle cx="48" cy="48" r="13" fill="#e5484d" />
            <path d="M48 41v14M41 48h14" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </div>
        <h1>Rehoja</h1>
        <p className="welcome-sub">
          Tu editor de PDF que funciona directamente en el navegador. <strong>Ningún archivo sale de tu equipo.</strong>
        </p>
        <button className="btn primary big" onClick={onOpen}>
          <IconFolder /> Abrir PDF
        </button>
        <p className="welcome-hint">…o arrastra y suelta uno o varios PDF aquí</p>
        <ul className="welcome-features">
          <li>Reordenar, rotar, duplicar, eliminar y añadir páginas</li>
          <li>Unir varios PDF y añadir páginas en blanco</li>
          <li>Añadir texto, imágenes y rectángulos</li>
          <li>Marca de agua y numeración de páginas</li>
          <li>Deshacer / rehacer y guardar el resultado</li>
        </ul>
      </div>
    </div>
  )
}
