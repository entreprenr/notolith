import { useShallow } from 'zustand/react/shallow'
import { memo, useEffect, useLayoutEffect, useRef, useState, Fragment, useMemo } from 'react'
import { BookOpen, Folder, Link, PenLine, Pin, Plus, Tag, Trash2, X } from 'lucide-react'
import { Editor, editMargin } from './Editor'
import brassPin from './themes/medieval/brass-pin.svg'
import { positionDropdown } from './Dropdown'
import { headings, label, references } from './links'
import {
  canonicalTag,
  key,
  metadata,
  orderedProperties,
  parent,
  tagChoices,
  title,
  validTag,
  type Note,
} from './model'
import { selectableButton, context, drag, external, hint, renameNote, run, tagNote } from './commands'
import {
  current,
  dialog,
  edit,
  errorText,
  files,
  lang,
  listing,
  noteDates,
  notice,
  openNote,
  patch,
  paths,
  preference,
  state,
  t,
  tree,
  turn,
  useDesk,
} from './store'
import { jump, renderMarkdown } from './markdown'
import { Chat, providerLogo, useConversation } from './assistant'

export function TagInput({
  existing,
  folder = '',
  commit,
  cancel,
  value,
  setValue,
}: {
  existing: string[]
  folder?: string
  commit: (tag: string) => void
  cancel: () => void
  value: string
  setValue: (value: string) => void
}) {
  const [index, setIndex] = useState(-1)
  const branches = tree()
  const candidate = canonicalTag(branches, value)
  const options = tagChoices(branches, existing, folder, value)
  const assigned = key(candidate) === key(folder) || existing.some((tag) => key(tag) === key(candidate))
  const add = validTag(candidate) && !assigned && !branches.has(key(candidate))
  const input = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const field = input.current!
    const list = menu.current
    const dialog = field.closest('dialog')
    if (!dialog || !list) return
    const buttons = dialog.querySelector('.buttons button')
    const position = () => positionDropdown(field, list, 230, { avoid: buttons })
    position()
    dialog.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    return () => {
      dialog.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
    }
  }, [value, options.length, add, existing, folder])
  useLayoutEffect(() => {
    menu.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])

  function accept(selection: string) {
    setIndex(-1)
    if (selection.endsWith('/')) {
      setValue(selection)
      return
    }
    if (!validTag(selection)) return
    commit(selection)
    setValue('')
  }
  return (
    <div className="tagEditor">
      <input
        ref={input}
        autoFocus
        aria-label={t('Add tag')}
        placeholder={t('Add tag')}
        value={value}
        onChange={(event) => {
          setIndex(-1)
          setValue(event.target.value)
        }}
        onBlur={cancel}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            setValue('')
            cancel()
          }
          if (
            event.key === 'Tab' &&
            !event.shiftKey &&
            !event.ctrlKey &&
            !event.altKey &&
            !event.metaKey
          ) {
            const suggestion = options[index] ?? (candidate ? options[0] : undefined)
            if (!suggestion) return
            event.preventDefault()
            const path = suggestion.value
            accept(path.endsWith('/') ? path : path + '/')
          }
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault()
            accept(options[index]?.value ?? (assigned && candidate ? candidate + '/' : candidate))
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setIndex(
              Math.max(-1, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))),
            )
          }
        }}
      />
      {(!!options.length || add) && (
        <div
          ref={menu}
          id="tagChoices"
          className="dropdownOptions"
          role="listbox"
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((item, position) => (
            <div
              role="option"
              key={item.value}
              aria-selected={position === index}
              onClick={() => accept(item.value)}
            >
              {item.folder ? <Folder /> : <Tag />}
              {item.value}
            </div>
          ))}
          {add && (
            <div role="option" onClick={() => accept(candidate)}>
              <Plus />
              {t('Create')} {candidate}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
function Tags({ note }: { note: Note }) {
  const [adding, setAdding] = useState(false),
    [value, setValue] = useState('')
  return (
    <div className="tags">
      <div className="tagItems">
        {note.tags.map((tag) => {
          const folder = tag === note.folder
          const description = t(folder ? 'Folder' : 'Tag') + ' ' + tag
          return (
            <button
              className="tagChip"
              key={tag}
              aria-label={description}
              title={folder ? parent(note.path) : description}
              data-path={note.path}
              data-chip="yes"
              data-tag={tag}
              data-directory={folder ? parent(note.path) : undefined}
              onClick={(event) => context(event.currentTarget, { openedByPointer: event.detail > 0 })}
            >
              {folder ? <Folder /> : <Tag />}
              <span>{tag}</span>
            </button>
          )
        })}
        {adding && (
          <TagInput
            value={value}
            setValue={setValue}
            existing={note.manual}
            folder={note.folder}
            cancel={() => {
              setAdding(false)
              setValue('')
            }}
            commit={(tag) => {
              tagNote(note.path, tag)
              setAdding(false)
            }}
          />
        )}
      </div>
      <button className="addTag" {...hint('tag')} onClick={() => setAdding(true)}>
        <Plus />
      </button>
    </div>
  )
}
function Outline({ note }: { note: Note }) {
  const [outline, setOutline] = useState(() => ({ body: note.body, items: headings(note.body) }))
  const worker = useRef<Worker | null>(null)
  const revision = useRef(0)
  useEffect(() => () => worker.current?.terminate(), [])
  useEffect(() => {
    const version = ++revision.current
    if (note.body === outline.body) return
    const timer = window.setTimeout(() => {
      const parser = (worker.current ??= new Worker(new URL('./outline.worker.ts', import.meta.url), {
        type: 'module',
      }))
      parser.onmessage = ({ data }) => {
        if (data.revision === revision.current) setOutline({ body: note.body, items: data.items })
      }
      parser.postMessage({ body: note.body, revision: version })
    }, 150)
    return () => clearTimeout(timer)
  }, [note.body, outline.body])
  return <OutlineItems outline={outline} title={t('Table of contents')} />
}
const OutlineItems = memo(function OutlineItems({
  outline,
  title,
}: {
  outline: { body: string; items: ReturnType<typeof headings> }
  title: string
}) {
  const { items, body } = outline
  type Entry = (typeof items)[number] & { children: Entry[] }
  function follow(entry: Entry) {
    const latest = current()?.body
    if (latest === undefined) return
    if (latest === body) return jump(entry.start)
    const sameHeading = (item: (typeof items)[number]) =>
      item.level === entry.level && item.text === entry.text
    const occurrence = items.filter((item) => item.start < entry.start && sameHeading(item)).length
    const target = headings(latest).filter(sameHeading)[occurrence]
    if (target) jump(target.start)
  }
  const roots: Entry[] = [],
    stack: Entry[] = []
  for (const item of items) {
    if (item.level < 2) continue
    while (stack.length && stack.at(-1)!.level >= item.level) stack.pop()
    const entry = { ...item, children: [] }
    const siblings = stack.at(-1)?.children ?? roots
    siblings.push(entry)
    stack.push(entry)
  }
  function list(entries: Entry[]): React.ReactNode {
    return (
      <ol>
        {entries.map((item) => (
          <li key={item.start}>
            <button data-level={item.level} onClick={() => follow(item)}>
              {item.text}
            </button>
            {item.children.length > 0 && list(item.children)}
          </li>
        ))}
      </ol>
    )
  }
  return (
    <div className="detailGroup outline">
      <div className="detailLabel">{title}</div>
      {roots.length ? list(roots) : <p>{t('No headings yet')}</p>}
    </div>
  )
})
function Properties({ note }: { note: Note }) {
  const order = useDesk((store) => store.prefs.properties)
  const editing = useDesk((store) => store.property)
  const setEditing = (property: string) => patch({ property })
  useLayoutEffect(() => {
    function activate(event: Event) {
      const field = (event as CustomEvent).detail
      setEditing(field)
    }
    window.addEventListener('property', activate)
    return () => window.removeEventListener('property', activate)
  }, [])
  return (
    <div className="detailGroup fields">
      <div className="detailLabel">
        {t('Properties')}
        <button
          className="addField"
          {...hint('property')}
          onClick={(event) => run('property', { openedByPointer: event.detail > 0 })}
        >
          <Plus />
        </button>
      </div>
      <dl className="fileDetails">
        {orderedProperties(note, order, editing).map((field) => {
          const value = note.properties[field] ?? ''
          const parts = value.split(/((?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"',.!?:;)\]])/gi)
          return (
            <Fragment key={field}>
              <dt>{field}</dt>
              <dd>
                {note.structured.has(field) ? (
                  value
                ) : editing === field ? (
                  <textarea
                    autoFocus
                    aria-label={field}
                    value={value}
                    onChange={(event) => {
                      try {
                        edit(note.path, metadata(note.text, field, event.target.value || null))
                      } catch (error) {
                        notice(error)
                      }
                    }}
                    onBlur={() => {
                      setEditing('')
                    }}
                  />
                ) : parts.length > 1 ? (
                  <>
                    {parts.map((part, index) =>
                      index % 2 ? (
                        <button
                          className="link"
                          key={index}
                          {...selectableButton(() =>
                            external(/^www\./i.test(part) ? 'https://' + part : part),
                          )}
                        >
                          {part}
                        </button>
                      ) : (
                        part
                      ),
                    )}
                    <button
                      aria-label={t('Edit')}
                      onClick={() => {
                        setEditing(field)
                      }}
                    >
                      <PenLine />
                    </button>
                  </>
                ) : (
                  <button className="value" {...selectableButton(() => setEditing(field))}>
                    {value || '—'}
                  </button>
                )}
              </dd>
            </Fragment>
          )
        })}
        {noteDates(note.path).map(([label, value]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </div>
  )
}
function Details({ note, showOutline }: { note: Note; showOutline?: boolean }) {
  return (
    <>
      <div className="detailGroup tagGroup">
        <div className="detailLabel">{t('Tags')}</div>
        <Tags note={note} />
      </div>
      {showOutline && <Outline note={note} />}
      <Backlinks path={note.path} title={t('Backlinks')} />
      <Properties note={note} />
    </>
  )
}
const Backlinks = memo(function Backlinks({ path, title }: { path: string; title: string }) {
  const sources = useDesk(useShallow((store) => store.notes.filter((source) => source.path !== path)))
  const attachments = useDesk(useShallow((store) => Object.keys(store.snapshot.attachments)))
  const incoming = useMemo(() => references(path, sources, files()), [sources, attachments, path])
  if (!incoming.length) return null
  const libraryPaths = paths()
  return (
    <div className="detailGroup backlinks">
      <div className="detailLabel">{title}</div>
      {incoming.map((item) => (
        <button
          key={item.path}
          onClick={() => {
            openNote(item.path)
            requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.noteTitle')?.focus())
          }}
        >
          <Link />
          {label(item.path, libraryPaths)}
        </button>
      ))}
    </div>
  )
})
const graphemes = new Intl.Segmenter()

function TitleText({ path }: { path: string }) {
  const medieval = useDesk((store) => store.prefs.theme === 'medieval')
  const name = title(path)
  if (!medieval) return name
  const initial = graphemes.segment(name).containing(0)?.segment
  if (!initial) return name
  return (
    <>
      <span className="titleInitial">{initial}</span>
      {name.slice(initial.length)}
    </>
  )
}

function Title({ path }: { path: string }) {
  const [editing, setEditing] = useState(false),
    [error, setError] = useState('')
  const busy = useRef(false)
  async function save(value: string, blur: boolean) {
    if (busy.current) return
    busy.current = true
    try {
      await renameNote(path, value)
      setEditing(false)
    } catch (error) {
      if (blur) {
        setEditing(false)
        notice(error)
      } else setError(errorText(error))
    } finally {
      busy.current = false
    }
  }
  return (
    <h1>
      <button
        className="noteTitle"
        aria-hidden={editing}
        aria-label={title(path)}
        draggable
        onDragStart={(event) => drag(event, path)}
        onClick={() => {
          setEditing(true)
          setError('')
        }}
      >
        <TitleText path={path} />
      </button>
      {editing && (
        <>
          <input
            className="titleField"
            aria-label={t('Title')}
            defaultValue={title(path)}
            autoFocus
            onFocus={(event) => event.target.select()}
            onBlur={(event) => void save(event.target.value, true)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void save(event.currentTarget.value, false)
              }
              if (event.key === 'Escape') {
                event.stopPropagation()
                setEditing(false)
              }
            }}
          />
          {error && <span role="alert">{error}</span>}
        </>
      )}
    </h1>
  )
}
export function Sheet({ note }: { note?: Note }) {
  const language = lang()
  const conversation = useConversation()
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (note) body.current?.replaceChildren(renderMarkdown(note.body, note.path))
  }, [note?.text, note?.path, language])
  return (
    <div
      className={'sideSheet ' + (!note ? 'chat' : '')}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <svg className="wireClip" viewBox="0 0 30 88">
        <path
          d="M5 24V11Q5 1 15 1T25 11V70Q25 85 15 85T5 70V31Q5 22 13 22T20 31V65"
          fill="none"
          strokeWidth="4"
        />
      </svg>
      <div className="sheetBar">
        {!note && providerLogo(conversation.provider)}
        {note ? t('Read-only') : t('Conversation') + ' · ' + conversation.provider}
        {!note && (
          <button
            aria-label={t('Clear chat')}
            title={t('Clear chat')}
            disabled={!conversation.busy && !conversation.messages.length}
            onClick={() => dialog('clearChat')}
          >
            <Trash2 />
          </button>
        )}
        <button aria-label={t(note ? 'Unclip note' : 'Close chat')} onClick={() => patch({ clip: '' })}>
          <X />
        </button>
      </div>
      {note ? (
        <div className="paper clipText">
          <h1>
            <TitleText path={note.path} />
          </h1>
          <div ref={body} />
        </div>
      ) : (
        <Chat {...conversation} />
      )}
    </div>
  )
}
export function Book() {
  const { wide, active, root, prefs, section, paused, clip, general } = useDesk()
  const zoom = general.zoom / 100
  const pageStyle = { zoom, '--edit-margin': editMargin / zoom + 'px' }
  const note = current()
  const paper = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number; time: number } | null>(null)
  useLayoutEffect(() => {
    if (paper.current) paper.current.scrollTop = prefs.positions[active] ?? 0
  }, [active, root])
  if (!note)
    return (
      <section>
        <article className={clip === 'chat' ? 'empty covered' : 'empty'} style={pageStyle}>
          {clip === 'chat' && <Sheet />}
          <div>
            <BookOpen size={42} />
            <h1>
              {!root
                ? 'Notolith'
                : section === 'recent'
                  ? t('No recent notes')
                  : section === 'bookmarks'
                    ? t('No bookmarks')
                    : t('No notes')}
            </h1>
            {!root && <p>{t('Open a folder of Markdown notes.')}</p>}
            <button
              className="ask"
              onClick={() => (root ? run('add') : dialog('settings', { tab: 'Libraries' }))}
            >
              <Plus />
              {t(root ? 'Add note' : 'Add library')}
            </button>
          </div>
        </article>
      </section>
    )
  const bookmarked = prefs.bookmarks.includes(active),
    home = prefs.home === active
  const content = (
    <>
      <div className="paper readingTitle">
        <Title path={active} />
      </div>
      <div
        ref={paper}
        className="paper reading"
        onScroll={(event) => {
          const position = event.currentTarget.scrollTop
          if (state().active === active && position !== prefs.positions[active])
            preference({ positions: { ...state().prefs.positions, [active]: position } })
        }}
      >
        {note.invalid && <div role="alert">{t('Invalid YAML')}</div>}
        {paused[active] === 'conflict' && (
          <div role="alert">
            {t('Autosave paused')}{' '}
            <button onClick={() => dialog('conflict', { path: active })}>{t('Resolve')}</button>
          </div>
        )}
        <Editor note={note} />
        {!wide && <Details note={note} />}
      </div>
      <div className="number">{listing().indexOf(active) + 1}</div>
      <button
        className={'bookmark ' + (home ? 'home' : bookmarked ? 'yes' : '')}
        aria-pressed={bookmarked}
        {...hint(
          'bookmark',
          t(home ? 'Remove bookmark and unpin' : bookmarked ? 'Remove bookmark' : 'Add bookmark'),
        )}
        onClick={() => run('bookmark')}
      >
        {home &&
          (prefs.theme === 'medieval' ? <img src={brassPin} alt="" draggable={false} /> : <Pin />)}
      </button>
    </>
  )
  return (
    <section>
      <article
        key={active}
        style={pageStyle}
        data-path={active}
        className={!wide && clip === 'chat' ? 'covered' : ''}
        onTouchStart={(event) => {
          const point = event.touches[0]
          touch.current =
            event.touches.length === 1 &&
            point.clientX > 24 &&
            point.clientX < innerWidth - 24 &&
            !(event.target as HTMLElement).closest('input,button,textarea,.sideSheet,.cm-focused')
              ? { x: point.clientX, y: point.clientY, time: Date.now() }
              : null
        }}
        onTouchCancel={() => (touch.current = null)}
        onTouchEnd={(event) => {
          const start = touch.current,
            point = event.changedTouches[0]
          touch.current = null
          if (!start || Date.now() - start.time > 500 || !getSelection()?.isCollapsed) return
          const distance = point.clientX - start.x
          if (Math.abs(distance) > Math.max(72, 2 * Math.abs(point.clientY - start.y)))
            turn(distance < 0 ? 1 : -1)
        }}
      >
        {content}
        {!wide && clip === 'chat' && <Sheet />}
      </article>
      {wide && (
        <article className={'details ' + (clip ? 'covered' : '')} data-path={active} style={pageStyle}>
          <div key={active} className="paper" inert={!!clip}>
            <Details note={note} showOutline />
          </div>
          <div className="number">&nbsp;</div>
          {clip && <Sheet key={clip} note={current(clip)} />}
        </article>
      )}
    </section>
  )
}
