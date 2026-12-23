import {
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  Globe,
  GripVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pin,
  Plus,
  Search,
  Settings,
  Tag,
} from 'lucide-react'
import { Dropdown } from './Dropdown'
import { OrderPreview, useOrderDrag } from './OrderPreview'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { drop, dropNote, external, hint, label, run } from './commands'
import {
  listing,
  moveBookmark,
  openNote,
  patch,
  select,
  sidebarSection,
  t,
  useDeskLayout,
  switchLibrary,
} from './store'
import { childBranches, key, name, parent, title, under } from './model'

export function arrow(event: React.KeyboardEvent, selector = 'button:not(:disabled)') {
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
  event.preventDefault()
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(selector))
  buttons[
    (buttons.indexOf(document.activeElement as HTMLElement) +
      (event.key === 'ArrowDown' ? 1 : -1) +
      buttons.length) %
      buttons.length
  ]?.focus()
}

export function Sidebar() {
  const { closed, full, root, roots, active, prefs, files, branches, snapshot } = useDeskLayout()
  const activeRow = useRef<HTMLButtonElement>(null)
  const [hover, setHover] = useState('')
  const [revealedTags, setRevealedTags] = useState<string[]>([])
  const timeout = useRef(0)
  const selected = files ? '' : sidebarSection()
  const expanded = hover || selected
  const tag = expanded.startsWith('#') ? expanded.slice(1) : ''
  useLayoutEffect(() => {
    if (!closed && !full) activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [active, selected, closed, full])
  const { start, dragged, target, pointer } = useOrderDrag<{ root: string; path: string }>(
    (source, element) => {
      const destination = element.closest('button')?.dataset
      if (source.root !== root || !destination) return
      if (destination.tag) void dropNote(root, source.path, destination.tag)
      else if (expanded === 'bookmarks' && destination.path) moveBookmark(source.path, destination.path)
    },
  )
  const row = target?.closest('button')?.dataset
  const hoveredTag = row?.tag
  const revealAll = row?.section === 'all' && expanded !== 'all' && !tag
  const revealTag = hoveredTag && !revealedTags.includes(hoveredTag) ? hoveredTag : ''
  useEffect(() => {
    if (!dragged || (!revealTag && !revealAll)) return
    const timer = window.setTimeout(() => {
      if (revealAll) setHover('all')
      if (revealTag) setRevealedTags((tags) => [...tags, revealTag])
    }, 450)
    return () => clearTimeout(timer)
  }, [dragged, revealTag, revealAll])
  useEffect(() => {
    if (!dragged) return
    return () => {
      setHover('')
      setRevealedTags([])
    }
  }, [dragged])

  function reset() {
    clearTimeout(timeout.current)
    setHover('')
  }
  useEffect(() => {
    document.addEventListener('dragend', reset)
    return () => document.removeEventListener('dragend', reset)
  }, [])
  function preview(event: React.DragEvent, target: string) {
    if (!event.dataTransfer.types.includes('application/x-notolith')) return
    event.preventDefault()
    if (event.type === 'dragenter') {
      clearTimeout(timeout.current)
      timeout.current = window.setTimeout(() => setHover(target), 450)
    }
  }
  function rows(paths: string[], empty: string) {
    const reorderable = expanded === 'bookmarks' && paths.length > 1
    const from = reorderable && dragged?.root === root ? paths.indexOf(dragged.path) : -1
    function dropPosition(path: string, index: number) {
      if (from < 0 || path !== row?.path || from === index) return
      return from < index ? 'after' : 'before'
    }
    return (
      <div className="inlineNotes">
        {!paths.length && empty && <div className="treeEmpty">{t(empty)}</div>}
        {paths.map((path, index) => (
          <button
            key={path}
            ref={active === path ? activeRow : undefined}
            tabIndex={-1}
            data-path={path}
            title={path}
            aria-current={active === path ? 'page' : undefined}
            className={active === path ? 'visibleNote on' : ''}
            data-drop={dropPosition(path, index)}
            onPointerDown={(event) => start(event, { root, path }, event.currentTarget.closest('nav')!)}
            onClick={() => openNote(path, expanded)}
          >
            {reorderable ? (
              <span className="bookmarkHandle" title={t('Drag to reorder')} aria-hidden="true">
                <GripVertical />
              </span>
            ) : (
              <FileText />
            )}
            <span className="treeLabel">{title(path)}</span>
            {prefs.home === path ? (
              <Pin />
            ) : prefs.bookmarks.includes(path) ? (
              <Bookmark className="filled" />
            ) : null}
          </button>
        ))}
      </div>
    )
  }
  function children(prefix: string): React.ReactNode {
    return childBranches(branches, prefix).map((item) => {
      const folder = item.folders.length > 0
      const revealed = revealedTags.includes(item.path)
      const opened = under(tag, item.path) || revealed
      const description =
        t(folder ? 'Folder' : 'Tag') + ' ' + (folder ? item.folders.join(', ') : item.path)
      return (
        <div key={item.path}>
          <button
            tabIndex={-1}
            data-tag={item.path}
            className={
              'treeRow ' +
              (selected === '#' + item.path ? 'on ' : '') +
              (hoveredTag === item.path || hover === '#' + item.path ? 'dropTarget' : '')
            }
            aria-label={description}
            title={description}
            aria-expanded={opened}
            onDragEnter={(event) => preview(event, '#' + item.path)}
            onDragOver={(event) => preview(event, '#' + item.path)}
            onDrop={(event) => {
              reset()
              void drop(event, item.path)
            }}
            onClick={() => select('#' + item.path)}
          >
            <span className="treeArrow">{opened ? <ChevronDown /> : <ChevronRight />}</span>
            {folder ? <Folder /> : <Tag />}
            <span className="treeLabel">{name(item.path)}</span>
            <span className="count">{item.notes.length}</span>
          </button>
          {opened && (
            <div className="treeChildren">
              {children(item.path)}
              {(revealed || key(tag) === key(item.path)) &&
                rows(item.directNotes, item.notes.length ? '' : 'No notes')}
            </div>
          )}
        </div>
      )
    })
  }
  return (
    <>
      <aside
        aria-label={t('Library')}
        className={closed ? 'closed' : ''}
        onDragEnd={reset}
        onDrop={reset}
      >
        <div className="tools">
          {(
            [
              ['sidebar', closed ? PanelLeftOpen : PanelLeftClose],
              ['search', Search],
              ['add', Plus],
              ['settings', Settings],
            ] as const
          ).map(([id, Icon]) => (
            <button
              id={id}
              key={id}
              disabled={!root && ['add', 'search'].includes(id)}
              {...hint(
                id,
                id === 'sidebar' ? t(closed ? 'Expand sidebar' : 'Collapse sidebar') : label(id),
              )}
              onClick={() => run(id)}
            >
              <Icon />
            </button>
          ))}
        </div>
        <div className="line">
          <BookOpen />
          <Dropdown
            {...hint('libraries')}
            value={root}
            onChange={(event) => void switchLibrary(event.target.value)}
          >
            {!roots.length && <option value="">{t('Libraries')}</option>}
            {roots.map((path) => (
              <option key={path} value={path}>
                {name(path)}
              </option>
            ))}
          </Dropdown>
        </div>
        {root && (
          <nav onKeyDown={(event) => arrow(event)} aria-label={t('Library')}>
            {(['bookmarks', 'recent', 'all'] as const).map((id, index) => {
              const Icon = [Bookmark, Clock, BookOpen][index]
              const opened = expanded === id || (id === 'all' && !!tag)
              const list = listing(id)
              return (
                <div key={id}>
                  <button
                    data-section={id}
                    className={'treeTop treeRow ' + (selected === id ? 'on' : '')}
                    tabIndex={index === 0 ? 0 : -1}
                    aria-expanded={opened}
                    onClick={() => select(id)}
                    onDragEnter={(event) => id === 'all' && preview(event, 'all')}
                    onDragOver={(event) => id === 'all' && preview(event, 'all')}
                  >
                    <span className="treeArrow">{opened ? <ChevronDown /> : <ChevronRight />}</span>
                    <Icon />
                    {label(id)}
                    <span className="count">{list.length}</span>
                  </button>
                  {opened && (
                    <div className="treeChildren">
                      {id === 'all' && children('')}
                      {expanded === id &&
                        rows(
                          id === 'all' ? list.filter((path) => !parent(path)) : list,
                          id === 'recent'
                            ? 'No recent notes'
                            : id === 'bookmarks'
                              ? 'No bookmarks'
                              : list.length
                                ? ''
                                : 'No notes',
                        )}
                    </div>
                  )}
                </div>
              )
            })}
            <button
              id="attachmentToggle"
              className={files ? 'on' : ''}
              tabIndex={-1}
              onClick={() => run('files')}
            >
              <Paperclip />
              {label('files')}
              <span className="count">{Object.keys(snapshot.attachments).length}</span>
            </button>
            {prefs.links.map(({ name, url }, index) => (
              <button
                className="sidebarLink"
                key={index}
                tabIndex={-1}
                onClick={() => external(url)}
                title={url}
              >
                <Globe />
                <span className="treeLabel">{name}</span>
              </button>
            ))}
          </nav>
        )}
        {dragged && pointer && <OrderPreview pointer={pointer} name={title(dragged.path)} />}
      </aside>
      <div id="shade" onClick={() => patch({ closed: true })} />
    </>
  )
}
