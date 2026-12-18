import { settings as savedSettings } from './settingsStorage'
import { invoke } from '@tauri-apps/api/core'
import { useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { SettingsSelect } from './SettingsSelect'
import { eligible, external } from './commands'
import {
  general,
  native,
  notice,
  openNote,
  patch,
  preference,
  preferences,
  state,
  t,
  useDesk,
} from './store'
import { name, webAddress, type Note, type Server } from './model'

let generation = 0
function permission() {
  generation++
  if (native) void invoke('permission', { root: state().prefs.ai ? state().root : '' })
}
function request(action: string, servers: string[] = [], prompt = '') {
  const scoped = ['connect', 'ask'].includes(action)
  if (scoped && !state().prefs.ai) throw Error('AI disabled')
  return invoke<string>('provider', { action, servers, prompt, root: scoped ? state().root : '' })
}
export function startAssistant() {
  permission()
  useDesk.subscribe((next, previous) => {
    if (
      next.root !== previous.root ||
      next.prefs.ai !== previous.prefs.ai ||
      next.prefs.servers !== previous.prefs.servers ||
      next.connected !== previous.connected
    ) {
      permission()
    }
    if (!eligible() && next.clip === 'chat') patch({ clip: '' })
  })
  if (native && savedSettings.value.codex)
    void request('account')
      .then((connected) => patch({ connected }))
      .catch(() => patch({ connected: '' }))
}
export function Integration() {
  const { roots, root, connected, general: settings } = useDesk()
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function connect() {
    setBusy(true)
    try {
      const account = await request(connected ? 'logout' : 'login')
      savedSettings.value.codex = Boolean(account)
      savedSettings.changed(notice)
      patch({ connected: account })
      setError('')
    } catch (error) {
      setError(String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {roots.map((path) => {
        const prefs = preferences(path)
        return (
          <div role="group" aria-label={name(path)} className="prefRow" key={path}>
            <b>
              {name(path)} {path === root && t('Active')}
            </b>
            <label>
              <input
                type="checkbox"
                checked={prefs.ai}
                onChange={(event) => preference({ ai: event.target.checked }, path)}
              />
              {t('Enable AI')}
            </label>
            <label>
              {t('AI provider')}
              <SettingsSelect
                value={prefs.provider}
                onChange={(event) => preference({ provider: event.target.value }, path)}
              >
                <option value="">{t('Default')}</option>
                <option>Codex</option>
              </SettingsSelect>
            </label>
          </div>
        )
      })}
      <label>
        {t('Default provider')}
        <SettingsSelect
          value={settings.provider}
          onChange={(event) => general({ provider: event.target.value })}
        >
          <option>Codex</option>
        </SettingsSelect>
      </label>
      <p>
        {t('Questions and matching passages go to Codex. Disconnecting affects every enabled library.')}
      </p>
      {connected}{' '}
      <button className="primary" onClick={() => (busy ? permission() : void connect())}>
        {t(busy ? 'Cancel' : connected ? 'Sign out' : 'Connect')}
      </button>
      <div role="alert">{error}</div>
    </>
  )
}
export function Servers({ root }: { root: string }) {
  const { servers, ai } = preferences(root)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  function update(items: Server[]) {
    preference({ servers: items }, root)
  }
  async function toggle(server: Server) {
    setBusy(true)
    try {
      if (!server.enabled && !server.url.startsWith('stdio:')) await request('connect', [server.url])
      if (root === state().root && preferences(root).ai)
        update(servers.map((item) => (item === server ? { ...item, enabled: !server.enabled } : item)))
      setError('')
    } catch (error) {
      setError(String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p>{t('Connect only trusted, read-only sources. Open the library and enable AI first.')}</p>
      {servers.map((server) => (
        <div key={server.url} className="prefRow">
          <div className="detail">
            {server.name}
            <p className="copyable">{server.url}</p>
          </div>
          <button disabled={busy || root !== state().root || !ai} onClick={() => void toggle(server)}>
            {t(server.enabled ? 'Disconnect' : 'Connect')}
          </button>
          <button disabled={busy} onClick={() => update(servers.filter((item) => item !== server))}>
            {t('Remove')}
          </button>
        </div>
      ))}
      {busy && <button onClick={permission}>{t('Cancel')}</button>}
      <form
        className="prefForm"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const name = String(data.get('name')).trim(),
            url = String(data.get('url')).trim()
          if (
            !name ||
            !((webAddress(url) && url.startsWith('https://')) || /^stdio:[a-zA-Z0-9-]+$/.test(url)) ||
            servers.some((item) => item.url === url)
          )
            return setError(t('Invalid URL'))
          update([...servers, { name, url, enabled: false }])
          setError('')
          event.currentTarget.reset()
        }}
      >
        <label>
          {t('Name')}
          <input name="name" required />
        </label>
        <label>
          URL
          <input name="url" required />
        </label>
        <button className="primary">{t('Add server')}</button>
        <div role="alert">{error}</div>
      </form>
    </>
  )
}
function passages(notes: Note[], question: string) {
  const words = question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  return notes
    .map((note) => {
      const content = (note.path + '\n' + note.body).toLowerCase()
      const positions = words.map((word) => content.indexOf(word)).filter((index) => index >= 0)
      const start = Math.max(0, Math.min(...positions, content.length) - 400)
      return { path: note.path, text: note.body.slice(start, start + 3200), score: positions.length }
    })
    .filter((item) => item.score || notes.length === 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
}
export function Chat() {
  const { prefs, root } = useDesk()
  const [busy, setBusy] = useState(false),
    [all, setAll] = useState(true),
    [excluded, setExcluded] = useState<string[]>([])
  const thread = useRef<HTMLDivElement>(null)
  useEffect(() => {
    thread.current?.scrollTo(0, thread.current.scrollHeight)
  }, [prefs.history])
  async function send() {
    const question = prefs.question.trim()
    if (!eligible() || busy || !question) return
    const token = generation
    const context = passages(
      state().notes.filter((note) => all || note.path === state().active),
      question,
    )
    const sources = context.map((item) => item.path)
    const servers = prefs.servers
      .filter((item) => item.enabled && !excluded.includes(item.url))
      .map((item) => item.url)
    setBusy(true)
    try {
      const history = all ? prefs.history.slice(-4) : []
      const answer = await request('ask', servers, JSON.stringify({ question, context, history }))
      if (token === generation && root === state().root && eligible())
        preference({ history: [...prefs.history, { question, answer, sources }], question: '' })
    } catch (error) {
      if (token === generation) notice(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="thread" role="log" ref={thread}>
        {prefs.history.map((message, index) => (
          <div key={index}>
            <div className="question">{message.question}</div>
            <div className="reply">
              {message.answer.split(/(https?:\/\/[^\s)]+)/g).map((part, i) =>
                i % 2 ? (
                  <button key={i} className="link" onClick={() => external(part)}>
                    {part}
                  </button>
                ) : (
                  part
                ),
              )}
              <p>
                {message.sources.map((path) => (
                  <button className="link" key={path} onClick={() => openNote(path)}>
                    {path}
                  </button>
                ))}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="sourceOptions">
        <button onClick={() => setAll(!all)}>{t(all ? 'All notes' : 'Current note')}</button>
        {prefs.servers
          .filter((server) => server.enabled)
          .map((server) => (
            <label key={server.url}>
              <input
                type="checkbox"
                checked={!excluded.includes(server.url)}
                onChange={(event) =>
                  setExcluded(
                    event.target.checked
                      ? excluded.filter((item) => item !== server.url)
                      : [...excluded, server.url],
                  )
                }
              />
              {server.name}
            </label>
          ))}
      </div>
      <div className="composer">
        <textarea
          autoFocus
          disabled={busy}
          value={prefs.question}
          aria-label={t('Message')}
          placeholder={t('Ask a question…')}
          onChange={(event) => preference({ question: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send()
            }
          }}
        />
        <button
          disabled={!prefs.question.trim() || busy}
          aria-label={t('Send message')}
          onClick={() => void send()}
        >
          <Send />
        </button>
      </div>
    </>
  )
}
