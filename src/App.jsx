import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PageCanvas from './components/PageCanvas.jsx'
import Thumbnail from './components/Thumbnail.jsx'
import FormPanel from './components/FormPanel.jsx'
import {
  IconBold,
  IconChevronL,
  IconChevronR,
  IconClose,
  IconCopy,
  IconCursor,
  IconDownload,
  IconDroplet,
  IconFit,
  IconFolder,
  IconHash,
  IconHighlight,
  IconImage,
  IconLine,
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
import { clamp, estimateTextHeight, norm360, rotateAnnRect, rotateUnitPoint, uid, viewSize } from './lib/coords.js'
import { buildPdf, FONT_OPTIONS } from './lib/export.js'
import { defaultFormValues, hasFormValues, inspectFormFields } from './lib/forms.js'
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
  const [rectStyle, setRectStyle] = useState({ color: '#facc15', opacity: 0.35, borderColor: '#b45309', borderWidth: 0 })
  const [highlightStyle, setHighlightStyle] = useState({ color: '#fde047', opacity: 0.4 })
  const [lineStyle, setLineStyle] = useState({ color: '#dc2626', opacity: 1, thickness: 2 })
  const [formValues, setFormValues] = useState({})
  const [selectedPageIds, setSelectedPageIds] = useState([])
  const [meta, setMeta] = useState({ title: '', author: '', subject: '', keywords: '' })
  const [footer, setFooter] = useState({ text: '', position: 'footer', align: 'center', size: 10, color: '#444444' })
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
  const annClipboardRef = useRef(null)
  const nudgeAtRef = useRef(0)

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
  const selectedPageIdsRef = useRef(selectedPageIds)
  selectedPageIdsRef.current = selectedPageIds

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

  // La selección múltiple de páginas siempre apunta a páginas existentes.
  useEffect(() => {
    setSelectedPageIds((prev) => {
      if (!pages.length) return prev.length ? [] : prev
      const valid = prev.filter((id) => pages.some((p) => p.id === id))
      if (!valid.length) return [currentPageIdRef.current && pages.some((p) => p.id === currentPageIdRef.current) ? currentPageIdRef.current : pages[0].id]
      return valid.length === prev.length ? prev : valid
    })
  }, [pages])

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
        const nextFormValues = {}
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
          const fields = await inspectFormFields(bytes)
          const id = uid()
          nextSources[id] = { id, name: file.name, bytes, pdf, metas, fields }
          if (fields.length) nextFormValues[id] = defaultFormValues(fields)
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
          setFormValues(nextFormValues)
          setHistory({ past: [], present: { pages: newPages, anns: [] }, future: [] })
          setSelectedAnnId(null)
          setTool('select')
          setCurrentPageId(newPages[0].id)
          setSelectedPageIds([newPages[0].id])
        } else {
          setFormValues((prev) => ({ ...prev, ...nextFormValues }))
          mutate((prev) => ({ pages: [...prev.pages, ...newPages], anns: prev.anns }))
          if (!currentPageIdRef.current) {
            setCurrentPageId(newPages[0].id)
            setSelectedPageIds([newPages[0].id])
          }
        }
        const fieldCount = Object.values(nextFormValues).reduce((n, v) => n + Object.keys(v).length, 0)
        notify(
          'ok',
          `${files.length === 1 ? `"${files[0].name}"` : `${files.length} PDF`} · ${newPages.length} página${newPages.length === 1 ? '' : 's'}${fieldCount ? ` · ${fieldCount} campo${fieldCount === 1 ? '' : 's'} de formulario` : ''}`,
        )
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
    setSelectedPageIds([p.id])
    setSelectedAnnId(null)
  }

  const deletePages = useCallback(
    (ids) => {
      const list = pagesRef.current
      const doomed = new Set(ids)
      if (!doomed.size || !list.some((p) => doomed.has(p.id))) return
      const cur = currentPageIdRef.current
      let nextCurrent = cur
      if (doomed.has(cur)) {
        const ci = list.findIndex((p) => p.id === cur)
        const candidate = list.slice(ci + 1).find((p) => !doomed.has(p.id)) || list.slice(0, ci).reverse().find((p) => !doomed.has(p.id))
        nextCurrent = candidate ? candidate.id : null
      }
      mutate((prev) => ({
        pages: prev.pages.filter((p) => !doomed.has(p.id)),
        anns: prev.anns.filter((a) => !doomed.has(a.pageId)),
      }))
      if (nextCurrent !== cur) {
        setCurrentPageId(nextCurrent)
        setSelectedAnnId(null)
      }
      setSelectedPageIds((prev) => {
        const rest = prev.filter((id) => !doomed.has(id))
        if (rest.length) return rest
        return nextCurrent ? [nextCurrent] : []
      })
    },
    [mutate],
  )

  const deletePage = useCallback((id) => deletePages([id]), [deletePages])

  const deleteSelectedPages = useCallback(() => {
    deletePages(selectedPageIdsRef.current)
  }, [deletePages])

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
    setSelectedPageIds([copy.id])
    setSelectedAnnId(null)
  }

  /** Rota una o varias páginas 90° (dir = 1 derecha, -1 izquierda) en una sola acción de historial. */
  const rotatePages = useCallback(
    (ids, dir) => {
      const target = new Set(ids)
      if (!target.size) return
      const steps = dir > 0 ? 1 : 3
      mutate((prev) => {
        const oldSizes = new Map()
        for (const p of prev.pages) {
          if (target.has(p.id)) oldSizes.set(p.id, viewSize(p.w0, p.h0, p.srcRotate + p.rot))
        }
        const mapAnn = (a) => {
          const old = oldSizes.get(a.pageId)
          if (!old) return a
          let W = old.width
          let H = old.height
          let r = { x: a.x, y: a.y, w: a.w, h: a.h }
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
          const next = {
            ...a,
            x: clamp(r.x, 0, Math.max(0, W - r.w)),
            y: clamp(r.y, 0, Math.max(0, H - r.h)),
            w: r.w,
            h: r.h,
          }
          if (a.type === 'line') {
            // Los extremos normalizados giran también dentro de la nueva caja.
            const p1 = rotateUnitPoint(a.u1 ?? 0, a.v1 ?? 0, steps)
            const p2 = rotateUnitPoint(a.u2 ?? 1, a.v2 ?? 1, steps)
            next.u1 = p1.u
            next.v1 = p1.v
            next.u2 = p2.u
            next.v2 = p2.v
          }
          return next
        }
        return {
          pages: prev.pages.map((x) => (target.has(x.id) ? { ...x, rot: norm360(x.rot + dir * 90) } : x)),
          anns: prev.anns.map(mapAnn),
        }
      })
    },
    [mutate],
  )

  const rotatePage = (id, dir) => rotatePages([id], dir)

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

  // ---------------------------------------------- duplicar / copiar / mover
  /** Clona una anotación en la página actual, desplazada un poco. */
  const duplicateAnn = useCallback(
    (sourceAnn) => {
      const page = pagesRef.current.find((p) => p.id === currentPageIdRef.current)
      if (!page || !sourceAnn) return
      const vs = viewSize(page.w0, page.h0, page.srcRotate + page.rot)
      const off = 14
      const w = Math.min(sourceAnn.w, vs.width)
      const h = Math.min(sourceAnn.h, vs.height)
      const { id: _id, pageId: _pageId, ...rest } = sourceAnn
      addAnn({
        ...rest,
        w,
        h,
        x: clamp(sourceAnn.x + off, 0, Math.max(0, vs.width - w)),
        y: clamp(sourceAnn.y + off, 0, Math.max(0, vs.height - h)),
      })
    },
    [addAnn],
  )

  const duplicateSelectedAnn = useCallback(() => {
    const a = annsRef.current.find((x) => x.id === selectedAnnIdRef.current)
    if (a) duplicateAnn(a)
  }, [duplicateAnn])

  const copySelectedAnn = useCallback(() => {
    const a = annsRef.current.find((x) => x.id === selectedAnnIdRef.current)
    if (a) annClipboardRef.current = { ...a }
  }, [])

  const pasteClipboardAnn = useCallback(() => {
    if (annClipboardRef.current) duplicateAnn(annClipboardRef.current)
  }, [duplicateAnn])

  /** Mueve la anotación seleccionada con las flechas (1 pt, o 10 pt con Shift). */
  const nudgeSelectedAnn = useCallback(
    (key, big) => {
      const id = selectedAnnIdRef.current
      const page = pagesRef.current.find((p) => p.id === currentPageIdRef.current)
      const a = annsRef.current.find((x) => x.id === id)
      if (!id || !page || !a) return
      const step = big ? 10 : 1
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
      const vs = viewSize(page.w0, page.h0, page.srcRotate + page.rot)
      const x = clamp(a.x + dx, 0, Math.max(0, vs.width - a.w))
      const y = clamp(a.y + dy, 0, Math.max(0, vs.height - a.h))
      if (x === a.x && y === a.y) return
      const now = Date.now()
      if (now - nudgeAtRef.current > 700) snapshot()
      nudgeAtRef.current = now
      updateAnn(id, { x, y })
    },
    [snapshot, updateAnn],
  )

  // ---------------------------------------------------------------- imágenes
  const addImageFile = useCallback(async (file) => {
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
  }, [addAnn, notify])

  // Pegar una imagen desde el portapapeles (Ctrl+V) cuando no se está escribiendo.
  useEffect(() => {
    const onPaste = (e) => {
      const t = e.target
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      if (typing || !pagesRef.current.length) return
      const items = Array.from(e.clipboardData?.items || [])
      const item = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'))
      if (!item) return
      const file = item.getAsFile()
      if (!file) return
      e.preventDefault()
      addImageFile(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addImageFile])

  // ------------------------------------------------------------------ guardar
  /**
   * Genera y descarga el PDF. Si se pasa una lista de ids de página, exporta
   * solo esas páginas (y solo los PDF de origen que usan).
   */
  const handleSave = useCallback(
    async (onlyPageIds = null) => {
      const cur = pagesRef.current
      if (!cur.length) return
      const subset = Array.isArray(onlyPageIds) && onlyPageIds.length && onlyPageIds.length < cur.length
      const chosen = subset ? cur.filter((p) => onlyPageIds.includes(p.id)) : cur
      if (!chosen.length) return
      setBusy(subset ? `Generando PDF con ${chosen.length} páginas…` : 'Generando PDF…')
      try {
        const usedSources = new Set(chosen.map((p) => p.sourceId).filter(Boolean))
        const payloadSources = {}
        const payloadForms = {}
        for (const [id, s] of Object.entries(sourcesRef.current)) {
          if (!usedSources.has(id)) continue
          payloadSources[id] = { bytes: s.bytes, name: s.name }
          if (formValues[id] && hasFormValues(formValues[id])) payloadForms[id] = formValues[id]
        }
        const firstSrc = chosen.map((p) => (p.sourceId ? sourcesRef.current[p.sourceId] : null)).find(Boolean)
        const baseName = (firstSrc?.name || 'documento').replace(/\.pdf$/i, '')
        const docTitle = meta.title.trim() || baseName
        const { bytes, warnings } = await buildPdf({
          sources: payloadSources,
          pages: chosen.map((p) => ({ ...p })),
          anns: annsRef.current.filter((a) => chosen.some((p) => p.id === a.pageId)).map((a) => ({ ...a })),
          options: {
            title: docTitle,
            metadata: {
              title: docTitle,
              author: meta.author.trim(),
              subject: meta.subject.trim(),
              keywords: meta.keywords.trim(),
            },
            forms: payloadForms,
            watermark: wm.text.trim() ? wm : null,
            pageNumbers: pn,
            footer: footer.text.trim() ? footer : null,
          },
        })
        const fileName = `${baseName}${subset ? '-seleccion' : '-editado'}.pdf`
        const blob = new Blob([bytes], { type: 'application/pdf' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = fileName
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
        const kb = Math.max(1, Math.round(bytes.length / 1024))
        if (warnings.length) notify('warn', `PDF guardado (${fileName}), pero: ${warnings[0]}`)
        else notify('ok', `PDF guardado: ${fileName} (${kb} KB)`)
      } catch (err) {
        console.error(err)
        notify('error', `No se pudo guardar el PDF: ${err?.message || 'error desconocido'}`)
      } finally {
        setBusy(null)
      }
    },
    [notify, wm, pn, meta, footer, formValues],
  )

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
  keyRef.current = {
    handleSave,
    undo,
    redo,
    deleteAnn,
    setTool,
    duplicateSelectedAnn,
    copySelectedAnn,
    pasteClipboardAnn,
    hasAnnClipboard: () => !!annClipboardRef.current,
    nudgeSelectedAnn,
    zoomBy,
    fitToScreen,
    deleteSelectedPages,
  }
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
      if (mod && key === 'd' && selectedAnnIdRef.current) {
        e.preventDefault()
        k.duplicateSelectedAnn()
        return
      }
      if (mod && key === 'c' && selectedAnnIdRef.current) {
        e.preventDefault()
        k.copySelectedAnn()
        return
      }
      if (mod && key === 'v' && k.hasAnnClipboard()) {
        e.preventDefault()
        k.pasteClipboardAnn()
        return
      }
      if (selectedAnnIdRef.current && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault()
        k.nudgeSelectedAnn(e.key, e.shiftKey)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedAnnIdRef.current) {
          e.preventDefault()
          k.deleteAnn(selectedAnnIdRef.current)
          return
        }
        if (selectedPageIdsRef.current.length > 1) {
          e.preventDefault()
          k.deleteSelectedPages()
          return
        }
      }
      if (!mod && !e.altKey && (e.key === '+' || e.key === '=')) {
        e.preventDefault()
        k.zoomBy(1.2)
        return
      }
      if (!mod && !e.altKey && (e.key === '-' || e.key === '_')) {
        e.preventDefault()
        k.zoomBy(1 / 1.2)
        return
      }
      if (!mod && !e.altKey && e.key === '0') {
        e.preventDefault()
        k.fitToScreen()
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
  const selectSinglePage = (id) => {
    setCurrentPageId(id)
    setSelectedPageIds([id])
    setSelectedAnnId(null)
  }
  const handlePageClick = (e, p, i) => {
    if (e.shiftKey && currentIndex >= 0) {
      const [a, b] = [Math.min(currentIndex, i), Math.max(currentIndex, i)]
      const range = pages.slice(a, b + 1).map((x) => x.id)
      setSelectedPageIds((prev) => (e.ctrlKey || e.metaKey ? Array.from(new Set([...prev, ...range])) : range))
      setSelectedAnnId(null)
      return
    }
    if (e.ctrlKey || e.metaKey) {
      if (selectedPageIds.includes(p.id)) {
        const next = selectedPageIds.filter((id) => id !== p.id)
        if (next.length) {
          setSelectedPageIds(next)
          if (currentPageId === p.id) {
            setCurrentPageId(next[0])
            setSelectedAnnId(null)
          }
        }
      } else {
        setSelectedPageIds([...selectedPageIds, p.id])
        setCurrentPageId(p.id)
        setSelectedAnnId(null)
      }
      return
    }
    selectSinglePage(p.id)
  }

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

        <button className="btn primary" onClick={() => handleSave()} disabled={!hasPages || !!busy} title="Descargar el PDF editado (Ctrl+S)">
          <IconSave /> Guardar PDF
        </button>

        <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; addFiles(f, { replace: true }) }} />
        <input ref={mergeInputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; addFiles(f, { replace: false }) }} />
      </header>

      <div className="workspace">
        {hasPages && (
          <aside className="pages-panel">
            <div className="panel-head" title="Ctrl+clic o Shift+clic para seleccionar varias páginas">
              <span>Páginas</span>
              <span className="badge">{pages.length}</span>
            </div>
            {selectedPageIds.length > 1 && (
              <div className="bulk-bar" role="group" aria-label="Acciones para las páginas seleccionadas">
                <span className="bulk-count">{selectedPageIds.length} seleccionadas</span>
                <div className="bulk-actions">
                  <button onClick={() => rotatePages(selectedPageIds, -1)} title="Rotar seleccionadas a la izquierda">
                    <IconRotateL size={14} />
                  </button>
                  <button onClick={() => rotatePages(selectedPageIds, 1)} title="Rotar seleccionadas a la derecha">
                    <IconRotateR size={14} />
                  </button>
                  <button onClick={() => handleSave(selectedPageIds)} title="Exportar solo las páginas seleccionadas">
                    <IconDownload size={14} />
                  </button>
                  <button className="danger" onClick={() => deletePages(selectedPageIds)} title="Eliminar páginas seleccionadas">
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>
            )}
            <div className="pages-list">
              {pages.map((p, i) => {
                const src = p.sourceId ? sources[p.sourceId] : null
                const isSelected = selectedPageIds.includes(p.id)
                return (
                  <div
                    key={p.id}
                    className={`page-item${p.id === currentPageId ? ' active' : ''}${isSelected ? ' selected' : ''}${thumbDrag === i ? ' dragging' : ''}`}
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
                    onClick={(e) => handlePageClick(e, p, i)}
                    aria-selected={isSelected}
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
                      highlightStyle={highlightStyle}
                      lineStyle={lineStyle}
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
                <button className="btn icon sm" disabled={currentIndex <= 0} onClick={() => selectSinglePage(pages[currentIndex - 1].id)} title="Página anterior">
                  <IconChevronL size={16} />
                </button>
                <span className="stage-bar-text">
                  Página {currentIndex + 1} de {pages.length}
                  {currentSource ? <em> · {currentSource.name}</em> : currentPage?.blank ? <em> · página en blanco</em> : null}
                </span>
                <button className="btn icon sm" disabled={currentIndex >= pages.length - 1} onClick={() => selectSinglePage(pages[currentIndex + 1].id)} title="Página siguiente">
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
                  <button className={`tool${tool === 'rect' ? ' active' : ''}`} onClick={() => { setTool('rect'); setSelectedAnnId(null) }} disabled={!currentPage} title="Dibujar rectángulo (con borde opcional)">
                    <IconSquare /> Rectángulo
                  </button>
                  <button className={`tool${tool === 'highlight' ? ' active' : ''}`} onClick={() => { setTool('highlight'); setSelectedAnnId(null) }} disabled={!currentPage} title="Resaltador: subraya con un color translúcido">
                    <IconHighlight /> Resaltador
                  </button>
                  <button className={`tool${tool === 'line' ? ' active' : ''}`} onClick={() => { setTool('line'); setSelectedAnnId(null) }} disabled={!currentPage} title="Dibujar una línea">
                    <IconLine /> Línea
                  </button>
                </div>
                <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; addImageFile(f) }} />
                {tool === 'text' && <p className="hint">Haz clic en la página para colocar un cuadro de texto y escribe su contenido aquí.</p>}
                {tool === 'rect' && <p className="hint">Arrastra el ratón sobre la página para dibujar el rectángulo. Luego puedes añadirle borde y grosor.</p>}
                {tool === 'highlight' && <p className="hint">Arrastra sobre la zona que quieras resaltar. Después puedes cambiar su color y opacidad.</p>}
                {tool === 'line' && <p className="hint">Arrastra desde el punto inicial hasta el final para dibujar una línea.</p>}
                {!['text', 'rect', 'highlight', 'line'].includes(tool) && <p className="hint">Consejo: pulsa <kbd>Ctrl</kbd>+<kbd>V</kbd> para pegar una imagen del portapapeles.</p>}
              </section>

              {currentSource?.fields?.length > 0 && currentPage?.sourceId && (
                <FormPanel
                  fields={currentSource.fields}
                  values={formValues[currentPage.sourceId] || {}}
                  onChange={(name, value) =>
                    setFormValues((prev) => ({
                      ...prev,
                      [currentPage.sourceId]: { ...(prev[currentPage.sourceId] || {}), [name]: value },
                    }))
                  }
                  onClear={() =>
                    setFormValues((prev) => ({
                      ...prev,
                      [currentPage.sourceId]: defaultFormValues(currentSource.fields),
                    }))
                  }
                />
              )}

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
                    Rectángulo / Resaltado
                    <button className="link-danger" onClick={() => deleteAnn(selectedAnn.id)}>
                      <IconTrash size={15} /> Eliminar
                    </button>
                  </h3>
                  <div className="row">
                    <label className="field">
                      <span>Relleno</span>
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
                  <div className="row">
                    <label className="field">
                      <span>Borde</span>
                      <input
                        type="color"
                        value={selectedAnn.borderColor || '#b45309'}
                        onFocus={snapshot}
                        onChange={(e) => updateAnn(selectedAnn.id, { borderColor: e.target.value, borderWidth: Math.max(1, Number(selectedAnn.borderWidth) || 1) })}
                      />
                    </label>
                    <label className="field grow">
                      <span>Grosor del borde · {Number(selectedAnn.borderWidth) || 0} pt</span>
                      <input
                        type="range"
                        min="0"
                        max="12"
                        step="1"
                        value={Number(selectedAnn.borderWidth) || 0}
                        onPointerDown={snapshot}
                        onKeyDown={snapshot}
                        onChange={(e) => {
                          const bw = Number(e.target.value)
                          updateAnn(selectedAnn.id, { borderWidth: bw, borderColor: selectedAnn.borderColor || '#b45309' })
                        }}
                      />
                    </label>
                  </div>
                  <button className="btn ghost sm" onClick={() => bringToFront(selectedAnn.id)}>Traer al frente</button>
                </section>
              )}

              {selectedAnn?.type === 'line' && (
                <section className="insp-section">
                  <h3>
                    Línea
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
                  </div>
                  <label className="field">
                    <span>Grosor · {Number(selectedAnn.thickness) || 2} pt</span>
                    <input
                      type="range"
                      min="0.5"
                      max="20"
                      step="0.5"
                      value={Number(selectedAnn.thickness) || 2}
                      onPointerDown={snapshot}
                      onKeyDown={snapshot}
                      onChange={(e) => updateAnn(selectedAnn.id, { thickness: Number(e.target.value) })}
                    />
                  </label>
                  <p className="hint">Arrastra la línea para moverla o cualquiera de sus esquinas para cambiar su longitud y dirección.</p>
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
                <h3>Pie de página / encabezado</h3>
                <label className="field">
                  <span>Texto libre (vacío = ninguno)</span>
                  <input
                    type="text"
                    value={footer.text}
                    placeholder="p. ej. {title} · {n}/{total}"
                    onChange={(e) => setFooter((s) => ({ ...s, text: e.target.value }))}
                  />
                </label>
                <div className="row">
                  <label className="field grow">
                    <span>Posición</span>
                    <select value={footer.position} onChange={(e) => setFooter((s) => ({ ...s, position: e.target.value }))}>
                      <option value="footer">Pie de página</option>
                      <option value="header">Encabezado</option>
                    </select>
                  </label>
                  <label className="field grow">
                    <span>Alineación</span>
                    <select value={footer.align} onChange={(e) => setFooter((s) => ({ ...s, align: e.target.value }))}>
                      <option value="left">Izquierda</option>
                      <option value="center">Centro</option>
                      <option value="right">Derecha</option>
                    </select>
                  </label>
                </div>
                <div className="row">
                  <label className="field grow">
                    <span>Tamaño · {footer.size} pt</span>
                    <input type="range" min="6" max="24" step="1" value={footer.size} onChange={(e) => setFooter((s) => ({ ...s, size: Number(e.target.value) }))} />
                  </label>
                  <label className="field">
                    <span>Color</span>
                    <input type="color" value={footer.color} onChange={(e) => setFooter((s) => ({ ...s, color: e.target.value }))} />
                  </label>
                </div>
                <p className="hint">Se repite en todas las páginas. Admite <code>{'{n}'}</code> (número de página), <code>{'{total}'}</code> y <code>{'{title}'}</code> (título del documento).</p>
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

              <section className="insp-section">
                <h3>Metadatos del PDF</h3>
                <label className="field">
                  <span>Título</span>
                  <input type="text" value={meta.title} placeholder="Si está vacío, se usa el nombre del archivo" onChange={(e) => setMeta((s) => ({ ...s, title: e.target.value }))} />
                </label>
                <div className="row">
                  <label className="field grow">
                    <span>Autor</span>
                    <input type="text" value={meta.author} onChange={(e) => setMeta((s) => ({ ...s, author: e.target.value }))} />
                  </label>
                  <label className="field grow">
                    <span>Asunto</span>
                    <input type="text" value={meta.subject} onChange={(e) => setMeta((s) => ({ ...s, subject: e.target.value }))} />
                  </label>
                </div>
                <label className="field">
                  <span>Palabras clave (separadas por comas)</span>
                  <input type="text" value={meta.keywords} onChange={(e) => setMeta((s) => ({ ...s, keywords: e.target.value }))} />
                </label>
              </section>

              <section className="insp-section tips">
                <h3>Atajos</h3>
                <ul>
                  <li><kbd>Supr</kbd> elimina la anotación seleccionada (o las páginas seleccionadas)</li>
                  <li><kbd>Ctrl</kbd>+<kbd>D</kbd> duplica · <kbd>Ctrl</kbd>+<kbd>C</kbd>/<kbd>V</kbd> copia y pega anotaciones</li>
                  <li><kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd> mueven la anotación (con <kbd>Shift</kbd>, 10 pt)</li>
                  <li><kbd>Ctrl</kbd>+clic o <kbd>Shift</kbd>+clic selecciona varias páginas</li>
                  <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> deshacer / rehacer · <kbd>Ctrl</kbd>+<kbd>S</kbd> guardar</li>
                  <li><kbd>+</kbd> / <kbd>-</kbd> zoom · <kbd>0</kbd> ajustar · <kbd>Esc</kbd> volver a «Seleccionar»</li>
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
          <li>Reordenar, rotar, duplicar, eliminar y exportar páginas seleccionadas</li>
          <li>Unir varios PDF y añadir páginas en blanco</li>
          <li>Texto, imágenes, rectángulos con borde, resaltador y líneas</li>
          <li>Rellenar formularios PDF y aplanarlos al guardar</li>
          <li>Marca de agua, numeración, pie de página y metadatos</li>
          <li>Funciona sin conexión y se puede instalar como aplicación</li>
        </ul>
      </div>
    </div>
  )
}
