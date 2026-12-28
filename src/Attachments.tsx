import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  File,
  FileImage,
  FileText,
  Link,
  Link2Off,
  Maximize,
  Minimize,
  Minus,
  MoveHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react'
import {
  attachmentUsage,
  countLabel,
  date,
  dialog,
  dismiss,
  errorText,
  lang,
  patch,
  state,
  t,
  useDesk,
  type Dialog,
} from './store'
import { fullscreen, hint } from './commands'
import { name, parent } from './model'
import { image, loadImage, openFile } from './markdown'
import { arrow } from './Sidebar'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'

const sortColumns = [
  { id: 'name', label: 'Name' },
  { id: 'created', label: 'Created' },
  { id: 'modified', label: 'Modified' },
  { id: 'size', label: 'Size' },
] as const

function attachmentDate(value: number | null) {
  return value == null ? '—' : date(value)
}

function navigateAttachments(event: React.KeyboardEvent) {
  arrow(event, '[data-file]')
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const row = (event.target as HTMLElement).closest('tr')
  const selector = event.key === 'ArrowRight' ? '[data-refs]' : '[data-file]'
  const button = row?.querySelector<HTMLButtonElement>(selector)
  if (!button) return
  button.focus({ preventScroll: true })
  button.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' })
}

export function Attachments() {
  const { snapshot } = useDesk()
  const [query, setQuery] = useState(''),
    [order, setOrder] = useState<(typeof sortColumns)[number]['id']>('name'),
    [direction, setDirection] = useState(1)
  const attachments = snapshot.attachments
  const files = Object.keys(attachments)
    .filter((path) => path.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => {
      const compare =
        order === 'name'
          ? name(a).localeCompare(name(b), lang())
          : (attachments[a][order] ?? 0) - (attachments[b][order] ?? 0)
      return direction * (compare || a.localeCompare(b))
    })
  const { references } = attachmentUsage()
  return (
    <>
      <div id="fileBar" data-tauri-drag-region>
        <button id="backToNotes" onClick={() => patch({ files: false })} title={t('Back to notes')}>
          <ChevronLeft />
          <span>{t('Back to notes')}</span>
        </button>
        <strong>{t('Attachments')}</strong>
        <label>
          <Search />
          <input
            type="search"
            id="fileFilter"
            aria-label={t('Filter files…')}
            placeholder={t('Filter files…')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <section>
        <div className="filePageShade" aria-hidden="true" />
        <div id="fileBrowser" data-section="files">
          <table id="fileTable">
            <colgroup>
              <col className="typeCol" />
              <col />
              <col className="dateCol" span={2} />
              <col className="sizeCol" />
              <col className="linkCol" />
            </colgroup>
            <thead>
              <tr>
                <th>{files.length}</th>
                {sortColumns.map(({ id, label }) => (
                  <th
                    key={id}
                    aria-sort={id !== order ? 'none' : direction === 1 ? 'ascending' : 'descending'}
                  >
                    <button
                      onClick={() => {
                        setOrder(id)
                        setDirection(id === order ? -direction : 1)
                      }}
                    >
                      {t(label)}
                      <ArrowDown />
                    </button>
                  </th>
                ))}
                <th>{t('Links')}</th>
              </tr>
            </thead>
            <tbody onKeyDown={navigateAttachments}>
              {files.map((path, index) => {
                const sources = (references.get(path) ?? []).map((note) => note.path)
                const { size, created, modified } = attachments[path]
                const description = countLabel(sources.length, 'note', 'notes')
                return (
                  <tr
                    key={path}
                    data-section="files"
                    data-path={path}
                    onClick={(event) => {
                      event.currentTarget.querySelector('button')?.focus()
                      openFile(path)
                    }}
                  >
                    <td>
                      {image(path) ? <FileImage /> : path.endsWith('.txt') ? <FileText /> : <File />}
                    </td>
                    <td>
                      <button tabIndex={index ? -1 : 0} data-file title={path}>
                        {name(path)}
                        <span>{parent(path).split('/').slice(1).join('/')}</span>
                      </button>
                    </td>
                    <td>{attachmentDate(created)}</td>
                    <td>{attachmentDate(modified)}</td>
                    <td>
                      {new Intl.NumberFormat(lang(), { maximumFractionDigits: 1 }).format(
                        size > 1024 ? size / 1024 : size,
                      )}{' '}
                      {t(size > 1024 ? 'KB' : 'B')}
                    </td>
                    <td>
                      <button
                        data-refs
                        className={sources.length ? '' : 'unused'}
                        aria-label={description}
                        title={description}
                        onClick={(event) => {
                          event.stopPropagation()
                          dialog('references', {
                            path,
                            paths: sources,
                            openedByPointer: event.detail > 0,
                            position: { x: event.clientX, y: event.clientY },
                          })
                        }}
                      >
                        {sources.length ? <Link /> : <Link2Off />}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!files.length && <p className="empty">{t(query ? 'No matching files' : 'No attachments')}</p>}
        </div>
      </section>
    </>
  )
}

type Size = { width: number; height: number }
type FitMode = 'width' | 'page'
const cssPixelsPerPoint = 96 / 72

function zoomScale(zoom: FitMode, page: Size | undefined, viewer: Size | undefined) {
  if (!page || !viewer?.width || !viewer.height) return 1
  const widthScale = viewer.width / page.width
  const heightScale = viewer.height / page.height
  if (zoom === 'width') return widthScale
  return Math.min(widthScale, heightScale)
}

export function Viewer({ item }: { item: Dialog }) {
  const path = item.path!
  const plain = /\.txt$/i.test(path)
  const isImage = image(path)
  const full = useDesk((store) => store.full)
  const [text, setText] = useState('')
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(item.page || 1)
  const [zoom, setZoom] = useState<number | FitMode>(plain || isImage ? 1 : 'width')
  const [contentSize, setContentSize] = useState<Size>()
  const [viewerSize, setViewerSize] = useState<Size>()
  const viewer = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)

  const scale = typeof zoom === 'number' ? zoom : zoomScale(zoom, contentSize, viewerSize)
  const displayScale = isImage ? zoomScale('page', contentSize, viewerSize) * scale : scale
  const percentage =
    new Intl.NumberFormat(lang(), { maximumFractionDigits: 2 }).format(scale * 100) + '%'
  const previewSize = contentSize
    ? { width: contentSize.width * displayScale, height: contentSize.height * displayScale }
    : { width: scale * 100 + '%' }

  useEffect(() => {
    let disposed = false
    let document: PDFDocumentProxy | undefined
    async function open() {
      if (isImage) {
        const element = new Image()
        element.addEventListener('load', () => {
          setContentSize({ width: element.naturalWidth, height: element.naturalHeight })
        })
        surface.current!.append(element)
        return loadImage(element, path)
      }
      const data = await invoke<ArrayBuffer>('attachment', { root: state().root, path })
      if (plain) return setText(new TextDecoder().decode(data))
      const library = await import('pdfjs-dist')
      library.GlobalWorkerOptions.workerSrc = worker
      document = await library.getDocument({ data }).promise
      if (disposed) return document.destroy()
      setPdf(document)
      setPage((value) => Math.min(Math.max(value, 1), document!.numPages))
    }
    void open().catch((error) => setText(errorText(error)))
    return () => {
      disposed = true
      void document?.destroy()
    }
  }, [path])
  useEffect(() => {
    if (plain) return
    const observer = new ResizeObserver(([entry]) => setViewerSize(entry.contentRect))
    observer.observe(viewer.current!)
    return () => observer.disconnect()
  }, [plain])
  useEffect(() => {
    if (!pdf) return
    let stopped = false
    void pdf
      .getPage(page)
      .then(async (value) => {
        const canvas = document.createElement('canvas')
        const viewport = value.getViewport({ scale: 1.6 })
        canvas.width = viewport.width
        canvas.height = viewport.height
        await value.render({ canvas, viewport }).promise
        if (stopped) return
        setContentSize(value.getViewport({ scale: cssPixelsPerPoint }))
        surface.current?.replaceChildren(canvas)
      })
      .catch((error) => {
        if (!stopped) setText(errorText(error))
      })
    function keys(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (event.key === 'ArrowLeft') setPage(Math.max(1, page - 1))
      if (event.key === 'ArrowRight') setPage(Math.min(pdf!.numPages, page + 1))
    }
    window.addEventListener('keydown', keys)
    return () => {
      stopped = true
      window.removeEventListener('keydown', keys)
    }
  }, [page, pdf])
  return (
    <>
      <div id="fileHead" data-tauri-drag-region="deep">
        <h2>{name(path)}</h2>
        {full && (
          <button {...hint('fullscreen', t('Exit fullscreen'))} onClick={() => void fullscreen()}>
            <Minimize />
          </button>
        )}
        <button data-initial aria-label={t('Close')} onClick={dismiss}>
          <X />
        </button>
      </div>
      <div id="fileSurface">
        <div id="fileCanvas" ref={viewer}>
          <div className="preview" style={previewSize} ref={surface}>
            {text && <pre>{text}</pre>}
          </div>
        </div>
      </div>
      <div id="fileTools">
        {pdf && (
          <div>
            <button disabled={page <= 1} aria-label={t('Previous')} onClick={() => setPage(page - 1)}>
              <ChevronLeft />
            </button>
            <span className="pageCount">
              {page} / {pdf.numPages}
            </span>
            <button
              disabled={page >= pdf.numPages}
              aria-label={t('Next')}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        {contentSize && viewerSize && (
          <div>
            <button
              aria-label={t('Zoom out')}
              disabled={scale <= 0.25}
              onClick={() => setZoom(Math.max(0.25, scale - 0.25))}
            >
              <Minus />
            </button>
            <button
              title={t('Reset zoom')}
              aria-label={t('Reset zoom') + ', ' + percentage}
              onClick={() => setZoom(1)}
            >
              <output>{percentage}</output>
            </button>
            <button aria-label={t('Zoom in')} onClick={() => setZoom(scale + 0.25)}>
              <Plus />
            </button>
          </div>
        )}
        {pdf && (
          <div>
            <button
              title={t('Fit width')}
              aria-label={t('Fit width')}
              aria-pressed={zoom === 'width'}
              onClick={() => setZoom('width')}
            >
              <MoveHorizontal />
            </button>
            <button
              title={t('Fit page')}
              aria-label={t('Fit page')}
              aria-pressed={zoom === 'page'}
              onClick={() => setZoom('page')}
            >
              <Maximize />
            </button>
          </div>
        )}
      </div>
    </>
  )
}
