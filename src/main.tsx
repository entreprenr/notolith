import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Minimize,
  Minus,
  Plus,
  Sparkles,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Book } from './Book'
import { Sidebar } from './Sidebar'
import { Attachments } from './Attachments'
import { Recovery } from './Recovery'
import { Dialogs } from './Dialogs'
import { context, eligible, fullscreen, hint, label, run, shortcuts } from './commands'
import {
  dismiss,
  errorText,
  lang,
  listing,
  mac,
  narrow,
  native,
  patch,
  showUnsaved,
  startup,
  state,
  t,
  useDesk,
  useDeskLayout,
} from './store'
import { scheduleUpdates, UpdatePrompt } from './Updates'
import { startAssistant } from './assistant'
import { pageZoom } from './settingsStorage'
import { minimumSplash, showDesk } from './splash'
import './desk.css'
import './app.css'
import './themes/modern/theme.css'
import './themes/medieval/theme.css'

function WindowButtons() {
  const [maximized, setMaximized] = useState(false)
  const full = useDesk((store) => store.full)
  const window = native ? getCurrentWindow() : null
  useEffect(() => {
    if (!window) return
    async function update() {
      setMaximized(await window!.isMaximized())
      patch({ full: await window!.isFullscreen() })
    }
    void update()
    const unsubscribe = window.onResized(update)
    return () => {
      void unsubscribe.then((stop) => stop())
    }
  }, [])
  const button = (text: string) => ({ title: t(text), 'aria-label': t(text) })
  return (
    <div id="windowActions">
      {window && !mac && !full && (
        <div id="windowButtons">
          <button {...button('Minimise window')} onClick={() => void window.minimize()}>
            <Minus />
          </button>
          <button
            {...button(maximized ? 'Restore window' : 'Maximise window')}
            onClick={() => void window.toggleMaximize()}
          >
            {maximized ? <Copy /> : <Square />}
          </button>
          <button id="winClose" {...button('Close window')} onClick={() => void window.close()}>
            <X />
          </button>
        </div>
      )}
      {full && (
        <button
          id="exitFullscreen"
          {...hint('fullscreen', t('Exit fullscreen'))}
          onClick={() => void fullscreen()}
        >
          <Minimize />
        </button>
      )}
    </div>
  )
}
function ToolHint() {
  const [hint, setHint] = useState<{ text: string; x: number; y: number }>()
  useEffect(() => {
    function show(event: Event) {
      const target = (event.target as HTMLElement).closest<HTMLElement>(
        '.tools button,.addTag,.addField',
      )
      if (!target?.title) return
      const bounds = target.getBoundingClientRect()
      setHint({
        text: target.title,
        x: Math.max(6, Math.min(bounds.left, innerWidth - 260)),
        y: bounds.bottom + 6,
      })
    }
    function hide() {
      setHint(undefined)
    }
    document.addEventListener('focusin', show)
    document.addEventListener('focusout', hide)
    document.addEventListener('pointerover', show)
    document.addEventListener('pointerout', hide)
    document.addEventListener('pointerdown', hide)
    return () => {
      document.removeEventListener('focusin', show)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('pointerover', show)
      document.removeEventListener('pointerout', hide)
      document.removeEventListener('pointerdown', hide)
    }
  }, [])
  return hint ? (
    <div id="hint" role="tooltip" style={{ left: hint.x, top: hint.y }}>
      {hint.text}
    </div>
  ) : null
}
function ZoomControls() {
  const zoom = useDesk((desk) => desk.general.zoom)
  return (
    <div className="pageZoom" onMouseDown={(event) => event.preventDefault()}>
      <button {...hint('zoomOut')} disabled={zoom <= pageZoom.minimum} onClick={() => run('zoomOut')}>
        <Minus />
      </button>
      <button
        {...hint('resetZoom')}
        aria-label={label('resetZoom') + ', ' + zoom + '%'}
        onClick={() => run('resetZoom')}
      >
        <output>{zoom}%</output>
      </button>
      <button {...hint('zoomIn')} disabled={zoom >= pageZoom.maximum} onClick={() => run('zoomIn')}>
        <Plus />
      </button>
    </div>
  )
}

function observeViewer(viewer: HTMLElement | null) {
  if (!viewer) return
  const minimumPageWidth = 260
  const updatePages = () => {
    const { width, height } = viewer.getBoundingClientRect()
    const wide = !narrow.matches && width > height && width >= 2 * minimumPageWidth
    if (state().wide !== wide) patch({ wide })
  }
  const observer = new ResizeObserver(updatePages)
  observer.observe(viewer, { box: 'border-box' })
  observer.observe(document.body)
  updatePages()
  return () => observer.disconnect()
}

function App() {
  const {
    section,
    active,
    files,
    root,
    full,
    prefs,
    notice,
    recovery,
    version,
    ready,
    paused,
    finishRecovery,
  } = useDeskLayout()
  const unsaved = Object.keys(paused).length
  const list = listing(),
    index = list.indexOf(active)
  useLayoutEffect(() => {
    if (ready) showDesk()
  }, [ready])
  useLayoutEffect(() => {
    const html = document.documentElement
    html.dataset.theme = prefs.theme === 'medieval' ? 'medieval' : 'modern'
    html.dataset.mode = prefs.mode === 'dark' ? 'dark' : 'light'
    if (html.dataset.theme === 'modern') html.dataset.palette = prefs.palette
    else delete html.dataset.palette
    html.toggleAttribute('data-fullscreen', full)
    html.toggleAttribute('data-native', native && !mac)
    html.toggleAttribute('data-mac', native && mac)
    html.lang = lang()
  })
  if (finishRecovery) return <Recovery finish={finishRecovery} />
  if (!ready) return null
  return (
    <>
      <Sidebar />
      <main ref={observeViewer} className={files ? 'browsing' : ''}>
        {files ? (
          <Attachments key={root} />
        ) : (
          <>
            <header data-tauri-drag-region>
              <button
                id="prev"
                {...hint('previous')}
                disabled={index <= 0}
                onClick={() => run('previous')}
              >
                <ChevronLeft />
                {label('previous')}
              </button>
              <strong data-tauri-drag-region id="heading">
                {root ? (section.startsWith('#') ? section.slice(1) : label(section)) : ''}
              </strong>
              <button
                id="next"
                {...hint('next')}
                disabled={index < 0 || index === list.length - 1}
                onClick={() => run('next')}
              >
                {label('next')}
                <ChevronRight />
              </button>
            </header>
            <Book key={root} />
          </>
        )}
        <WindowButtons />
        <footer>
          <div className="deskStatus">
            <span className="note" id="deskCaption">
              Notolith {version}
            </span>
            {!files && <ZoomControls />}
            {unsaved > 0 && (
              <button
                className="unsaved"
                title={t('Unsaved notes')}
                aria-label={t('Unsaved notes') + ' (' + unsaved + ')'}
                onClick={() => showUnsaved()}
              >
                <TriangleAlert />
                {unsaved}
              </button>
            )}
          </div>
          <span id="position" aria-live="polite">
            {!files && active && index + 1 + ' ' + t('of') + ' ' + list.length}
          </span>
          {!files && eligible() && (
            <button className="ask" {...hint('chat')} onClick={() => run('chat')}>
              <Sparkles />
              {label('chat')}
            </button>
          )}
        </footer>
      </main>
      <div id="notice" role="status">
        {notice}
      </div>
      {recovery && (
        <div className="updatePrompt">
          <button onClick={() => void invoke('reveal_copy', { name: recovery })}>
            {t('Reveal recovery copy')}
          </button>
          <button aria-label={t('Close')} onClick={() => patch({ recovery: '' })}>
            <X />
          </button>
        </div>
      )}
      <UpdatePrompt />
      <ToolHint />
      <Dialogs />
    </>
  )
}
let tabPressed = false
function hideFocusOutline() {
  tabPressed = false
  document.documentElement.removeAttribute('data-tab-focus')
}
document.addEventListener('pointerdown', hideFocusOutline, true)
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Shift') return
    hideFocusOutline()
    tabPressed = event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey
  },
  true,
)
document.addEventListener('keyup', () => {
  tabPressed = false
})
document.addEventListener('focusin', () => {
  document.documentElement.toggleAttribute('data-tab-focus', tabPressed)
})
document.addEventListener('contextmenu', (event) => {
  if (!state().ready) return
  let element = event.target as Element | null
  if (element?.closest('dialog.popup')) {
    event.preventDefault()
    if (element.closest('#actions')) return
    flushSync(dismiss)
    element = document.elementFromPoint(event.clientX, event.clientY)
  }
  if (!element || state().dialogs.length || element.closest('.sideSheet,textarea,input')) return
  event.preventDefault()
  context(element, { openedByPointer: true, position: { x: event.clientX, y: event.clientY } })
})
let hold = 0
document.addEventListener('pointerdown', (event) => {
  if (!state().ready || event.pointerType !== 'touch' || state().dialogs.length) return
  const element = event.target as HTMLElement
  hold = window.setTimeout(() => {
    if (element.closest('.addTag,.addField')) element.closest<HTMLElement>('button')?.focus()
    else if (!element.closest('.sideSheet,input,textarea'))
      context(element, { openedByPointer: true, position: { x: event.clientX, y: event.clientY } })
  }, 550)
})
for (const type of ['pointermove', 'pointerup', 'pointercancel'])
  document.addEventListener(type, () => clearTimeout(hold))
const application = createRoot(document.getElementById('root')!)
application.render(<App />)
void startup().then(
  async () => {
    await minimumSplash
    patch({ ready: true })
    document.addEventListener('keydown', shortcuts)
    startAssistant()
    scheduleUpdates()
  },
  async (error) => {
    await minimumSplash
    application.render(
      <main className="startupError" ref={showDesk}>
        <WindowButtons />
        <section role="alert">
          <h2>{t('Could not load settings')}</h2>
          <p>{errorText(error)}</p>
          <button onClick={() => location.reload()}>{t('Retry')}</button>
        </section>
      </main>,
    )
  },
)
