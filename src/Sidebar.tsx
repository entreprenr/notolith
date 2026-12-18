import {
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pin,
  Plus,
  Search,
  Settings,
  Tag,
} from 'lucide-react'
import { useRef, useState, useEffect } from 'react'
import { drag, drop, external, hint, label, run } from './commands'
import { listing, openNote, patch, select, t, tree, useDesk, switchLibrary } from './store'
import { key, name, parent, title, under } from './model'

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
  const { closed, root, roots, active, section, prefs, files } = useDesk()
  const branches = tree()
  const [hover, setHover] = useState('')
  const timeout = useRef(0)
  const selected = files ? '' : section
  const expanded = hover || selected
  const tag = expanded.startsWith('#') ? expanded.slice(1) : ''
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
    return (
      <div className="inlineNotes">
        {!paths.length && empty && <div className="treeEmpty">{t(empty)}</div>}
        {paths.map((path) => (
          <button
            key={path}
            tabIndex={-1}
            data-path={path}
            title={path}
            aria-current={active === path ? 'page' : undefined}
            className={active === path ? 'visibleNote on' : ''}
            draggable
            onDragStart={(event) => drag(event, path)}
            onClick={() => openNote(path)}
          >
            <FileText />
            <span className="treeLabel">{title(path)}</span>
            {prefs.home === path ? (
              <Pin />
            ) : prefs.marks.includes(path) ? (
              <Bookmark className="filled" />
            ) : null}
          </button>
        ))}
      </div>
    )
  }
  function children(prefix: string): React.ReactNode {
    const items = [...branches.values()]
      .filter((item) => key(parent(item.tag)) === key(prefix))
      .sort((a, b) => a.tag.localeCompare(b.tag))
    return items.map((item) => {
      const folder = item.folders.length > 0
      const opened = under(tag, item.tag)
      const description =
        t(folder ? 'Folder' : 'Tag') + ' ' + item.tag + (folder ? ' · ' + item.folders.join(', ') : '')
      return (
        <div key={item.tag}>
          <button
            tabIndex={-1}
            data-tag={item.tag}
            className={
              'treeRow ' +
              (selected === '#' + item.tag ? 'on ' : '') +
              (hover === '#' + item.tag ? 'dropTarget' : '')
            }
            aria-label={description}
            title={description}
            aria-expanded={opened}
            onDragEnter={(event) => preview(event, '#' + item.tag)}
            onDragOver={(event) => preview(event, '#' + item.tag)}
            onDrop={(event) => {
              reset()
              void drop(event, item.tag)
            }}
            onClick={() => select('#' + item.tag)}
          >
            <span className="treeArrow">{opened ? <ChevronDown /> : <ChevronRight />}</span>
            {folder ? <Folder /> : <Tag />}
            <span className="treeLabel">{name(item.tag)}</span>
            <span className="count">{item.notes.length}</span>
          </button>
          {opened && (
            <div className="treeChildren">
              {children(item.tag)}
              {key(tag) === key(item.tag) && rows(item.notes, 'No notes')}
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
          <select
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
          </select>
          <ChevronDown />
        </div>
        {root && (
          <nav onKeyDown={(event) => arrow(event)} aria-label={t('Library')}>
            {(['marks', 'recent', 'all'] as const).map((id, index) => {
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
                            : id === 'marks'
                              ? 'No earmarked notes'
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
      </aside>
      <div id="shade" onClick={() => patch({ closed: true })} />
    </>
  )
}
