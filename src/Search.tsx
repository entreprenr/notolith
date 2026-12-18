import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { batch, dismiss, native, openNote, t, useDesk } from './store'
import { name, rankSearchResults } from './model'
import { openFile } from './markdown'
import { binding, chord, label } from './commands'
import { Heading } from './Dialogs'
import { expansion, replace, type Row } from './matches'

type SearchResult = { path: string; text?: string }

function snippet(text: string, needle: string) {
  const start = Math.max(0, text.toLowerCase().indexOf(needle) - 40)
  return text.slice(start, start + 125)
}

export function Search() {
  const { root, notes, snapshot } = useDesk()
  const [query, setQuery] = useState(''),
    [mode, setMode] = useState(0),
    [selectedPath, setSelectedPath] = useState('')
  const [hits, setHits] = useState<string[]>([])
  useEffect(() => {
    let cancelled = false
    if (native && query.length >= 3)
      invoke<string[]>('search', { root, query })
        .then((paths) => {
          if (!cancelled) setHits(paths)
        })
        .catch(() => {
          if (!cancelled) setHits([])
        })
    else setHits([])
    return () => {
      cancelled = true
    }
  }, [query, root, notes])
  const needle = query.toLowerCase()
  const matches = notes.filter(
    (note) =>
      (mode !== 2 && name(note.path).toLowerCase().includes(needle)) ||
      (mode !== 1 && note.text.toLowerCase().includes(needle)),
  )
  const noteResults = rankSearchResults(matches, mode === 2 ? '' : query, hits)
  const attachmentResults =
    mode === 2
      ? []
      : Object.keys(snapshot.attachments)
          .filter((path) => name(path).toLowerCase().includes(needle))
          .map((path) => ({ path }))
  const results: SearchResult[] = [...noteResults, ...attachmentResults]
  const index = Math.max(
    0,
    results.findIndex((result) => result.path === selectedPath),
  )
  function changeMode(option: number) {
    setMode(option)
    setSelectedPath('')
  }
  function choose(result: SearchResult) {
    dismiss()
    if (result.text === undefined) openFile(result.path)
    else openNote(result.path)
  }
  return (
    <div
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape') {
          event.preventDefault()
          return dismiss()
        }
        const inSearchBox = event.target instanceof HTMLInputElement
        if (event.key === 'Enter' && inSearchBox) {
          event.preventDefault()
          if (results[index]) choose(results[index])
          return
        }
        const position = [0, 1, 2].find((index) => binding('mode' + index) === chord(event.nativeEvent))
        if (position !== undefined) {
          event.preventDefault()
          return changeMode(position)
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!results.length) return
          const next = Math.max(
            0,
            Math.min(results.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
          )
          setSelectedPath(results[next].path)
          const button = event.currentTarget.querySelectorAll<HTMLButtonElement>('#results button')[next]
          if (!inSearchBox) button.focus({ preventScroll: true })
          button.scrollIntoView({ block: 'nearest' })
        }
      }}
    >
      <Heading text={t('Search')} />
      <input
        data-initial
        type="search"
        aria-label={t('Search')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setSelectedPath('')
        }}
      />
      <div id="modes">
        {[0, 1, 2].map((option) => (
          <button
            key={option}
            className={mode === option ? 'on' : ''}
            onClick={() => changeMode(option)}
          >
            {label('mode' + option)}
          </button>
        ))}
      </div>
      <div id="results">
        {results.map((result, position) => (
          <button
            key={result.path}
            className={'result ' + (position === index ? 'on' : '')}
            onFocus={() => setSelectedPath(result.path)}
            onClick={() => choose(result)}
          >
            {result.text !== undefined ? (
              <>
                {result.path.replace(/\.md$/i, '')}
                <span>{snippet(result.text, needle)}</span>
              </>
            ) : (
              result.path
            )}
          </button>
        ))}
        {!results.length && <p>{t('No results')}</p>}
      </div>
    </div>
  )
}
type Update = ReturnType<typeof replace>
const total = (rows: Row[]) => rows.reduce((sum, row) => sum + row.matches.length, 0)
export function Replace({ path }: { path: string }) {
  const { notes, root } = useDesk()
  const [query, setQuery] = useState(''),
    [value, setValue] = useState(''),
    [all, setAll] = useState(false),
    [regex, setRegex] = useState(false)
  const [rows, setRows] = useState<Row[]>([]),
    [checked, setChecked] = useState<string[]>([]),
    [error, setError] = useState('')
  const [review, setReview] = useState<{ rows: Row[]; all: boolean } | null>(null),
    [undo, setUndo] = useState<Update[]>([])
  const [cursor, setCursor] = useState<Record<string, number>>({}),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState('')
  const selectAll = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setChecked([])
    setCursor({})
    setStatus('')
  }, [query, regex, all])
  useEffect(() => {
    setRows([])
    setError('')
    if (!query) return
    const worker = new Worker(new URL('./replace.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => {
      worker.terminate()
      setError('Pattern took too long. Simplify it.')
    }, 1600)
    worker.onmessage = (event) => {
      clearTimeout(timer)
      if (typeof event.data === 'string') setError(event.data)
      else setRows(event.data)
    }
    worker.postMessage({
      query,
      regex,
      notes: notes
        .filter((note) => all || note.path === path)
        .sort((a, b) => Number(b.path === path) - Number(a.path === path))
        .map(({ path, prefix, body, text }) => ({ path, prefix, body, before: text })),
    })
    return () => {
      clearTimeout(timer)
      worker.terminate()
    }
  }, [query, regex, all, notes, path])
  const selected = rows.filter((row) => checked.includes(row.path))
  const candidates = selected.length ? selected : rows
  const next = candidates
    .map((row) => ({
      ...row,
      matches: row.matches.filter((match) => match.index >= (cursor[row.path] ?? 0)),
    }))
    .find((row) => row.matches.length)
  useEffect(() => {
    if (selectAll.current)
      selectAll.current.indeterminate = !!selected.length && selected.length < rows.length
  }, [rows, checked])
  async function apply(updates: Update[], reverse = false) {
    setBusy(true)
    try {
      const result = await batch(updates)
      setStatus(
        result.skipped.length
          ? t('Skipped') + ' ' + result.skipped.join(', ')
          : '✓ ' + result.done.length,
      )
      if (result.done.length)
        setUndo(
          reverse
            ? []
            : result.done.map(({ path, before, after }) => ({ path, before: after, after: before })),
        )
      setReview(null)
    } catch (error) {
      setStatus(String(error))
    } finally {
      setBusy(false)
    }
  }
  function replaceNext() {
    if (!next) return
    const match = next.matches[0]
    const offset =
      match.index +
      expansion(match, value, regex).length +
      (match.value ? 0 : (next.body.codePointAt(match.index) ?? 0) > 65535 ? 2 : 1)
    setCursor({ ...cursor, [next.path]: offset })
    void apply([replace({ ...next, matches: [match] }, value, regex)])
  }
  const first = review?.rows[0].matches[0]
  if (review && first)
    return (
      <div
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            setReview(null)
          }
        }}
      >
        <h2>
          {t('Replace')} · {total(review.rows)} {t('matches')} · {review.rows.length} {t('files')}
        </h2>
        <p>{t(review.all ? 'Includes unchecked files.' : 'Checked files only.')}</p>
        <p>
          {first.value} → {expansion(first, value, regex)}
        </p>
        <div className="rpActions">
          <button autoFocus disabled={busy} onClick={() => setReview(null)}>
            {t('Cancel')}
          </button>
          <button
            className="rpPrimary"
            disabled={busy}
            onClick={() => void apply(review.rows.map((row) => replace(row, value, regex)))}
          >
            {t('Replace')}
          </button>
        </div>
      </div>
    )
  return (
    <>
      <Heading text={t('Replace')} />
      <div className="rpOptions">
        {(
          [
            [all, setAll, 'Current note', 'All notes'],
            [regex, setRegex, 'Regular', 'Regex'],
          ] as const
        ).map(([enabled, set, off, on]) => (
          <fieldset key={off}>
            {[off, on].map((text, index) => (
              <label key={text}>
                <input type="radio" checked={enabled === !!index} onChange={() => set(!!index)} />
                <span>{t(text)}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div id="rpTarget">{all ? name(root) : path}</div>
      <div className="rpInputs">
        <label htmlFor="find">{t('Find')}</label>
        <input id="find" data-initial value={query} onChange={(event) => setQuery(event.target.value)} />
        <label htmlFor="replacement">{t('Replace with')}</label>
        <input id="replacement" value={value} onChange={(event) => setValue(event.target.value)} />
      </div>
      <div className="rpSummary">
        <label>
          <input
            ref={selectAll}
            type="checkbox"
            checked={!!rows.length && rows.length === selected.length}
            onChange={(event) => setChecked(event.target.checked ? rows.map((row) => row.path) : [])}
          />{' '}
          {t('Select all')}
        </label>
        <span role="status">
          {total(rows)} {t('matches')} · {rows.length} {t('files')}
        </span>
      </div>
      <div id="rpRows">
        {error && <p role="alert">{t(error)}</p>}
        {rows.map((row) => {
          const match = next?.path === row.path ? next.matches[0] : row.matches[0]
          return (
            <label key={row.path} className={next?.path === row.path ? 'matching next' : 'matching'}>
              <input
                type="checkbox"
                checked={checked.includes(row.path)}
                onChange={(event) =>
                  setChecked(
                    event.target.checked
                      ? [...checked, row.path]
                      : checked.filter((path) => path !== row.path),
                  )
                }
              />
              <span>
                {row.path} · {row.matches.length}
                <br />
                {row.body.slice(Math.max(0, match.index - 26), match.index)}
                <mark>{match.value || '│'}</mark>
                {row.body.slice(match.index + match.value.length, match.index + match.value.length + 40)}
              </span>
            </label>
          )
        })}
      </div>
      <div className="rpFeedback">
        <span role="status">{status}</span>
        {!!undo.length && (
          <button
            disabled={busy}
            onClick={() => {
              setCursor({})
              void apply(undo, true)
            }}
          >
            {t('Undo')}
          </button>
        )}
      </div>
      <div className="rpActions">
        <button disabled={!next || busy} onClick={replaceNext}>
          {t('Replace next')}
        </button>
        <button
          className="rpPrimary"
          disabled={!selected.length || busy}
          onClick={() => setReview({ rows: selected, all: false })}
        >
          {t('Replace in')} {selected.length} {t(selected.length === 1 ? 'file' : 'files')}
        </button>
        <button disabled={!rows.length || busy} onClick={() => setReview({ rows, all: true })}>
          {t('Replace all')}
        </button>
      </div>
    </>
  )
}
