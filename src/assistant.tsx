import { settings as savedSettings } from './settingsStorage'
import { Channel, invoke } from '@tauri-apps/api/core'
import { useEffect, useRef, useState } from 'react'
import { Send, Square } from 'lucide-react'
import { Dropdown } from './Dropdown'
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
import { name, webAddress, type Server } from './model'
import { libraryTools, type ToolCall } from './libraryTools'
import { openFile } from './markdown'

let generation = 0
function permission() {
  generation++
  void invoke('permission', { root: state().connected && state().prefs.ai ? state().root : '' }).catch(
    notice,
  )
}
async function request(
  action: string,
  servers: string[] = [],
  prompt = '',
  library?: ReturnType<typeof libraryTools>,
) {
  const scoped = ['connect', 'ask'].includes(action)
  if (scoped && !state().prefs.ai) throw Error('AI disabled')
  if (state().assistantAction) throw Error('Request already in progress')
  const token = generation
  const root = scoped ? state().root : ''
  const tools = new Channel<ToolCall>(async (call) => {
    if (!library || token !== generation || !eligible() || root !== state().root) return
    const result = await library.execute(call)
    if (token === generation && eligible() && root === state().root)
      await invoke('tool_result', { callId: call.callId, result }).catch(notice)
  })
  patch({ assistantAction: action })
  try {
    return await invoke<string>('provider', { action, servers, prompt, root, tools })
  } finally {
    patch({ assistantAction: '' })
  }
}
export function startAssistant() {
  useDesk.subscribe((next, previous) => {
    if (
      (next.connected &&
        (next.root !== previous.root ||
          next.prefs.ai !== previous.prefs.ai ||
          next.prefs.servers !== previous.prefs.servers)) ||
      next.connected !== previous.connected
    ) {
      permission()
    }
    if (!eligible() && next.clip === 'chat') patch({ clip: '' })
  })
  if ((native || import.meta.env.MODE === 'testdesk') && savedSettings.value.codex)
    void request('account')
      .then((connected) => patch({ connected }))
      .catch(notice)
}
export function Integration() {
  const { roots, root, connected, assistantAction, general: settings } = useDesk()
  const [error, setError] = useState('')
  const signingIn = assistantAction === 'login'
  async function connect() {
    const token = generation
    setError('')
    try {
      const account = await request(connected ? 'logout' : 'login')
      savedSettings.value.codex = Boolean(account)
      savedSettings.changed(notice)
      patch({ connected: account })
    } catch (error) {
      if (token === generation) setError(t(String(error)))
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
              <Dropdown
                value={prefs.provider}
                onChange={(event) => preference({ provider: event.target.value }, path)}
              >
                <option value="">{t('Default')}</option>
                <option>Codex</option>
              </Dropdown>
            </label>
          </div>
        )
      })}
      <label>
        {t('Default provider')}
        <Dropdown
          value={settings.provider}
          onChange={(event) => general({ provider: event.target.value })}
        >
          <option>Codex</option>
        </Dropdown>
      </label>
      <p>
        {t(
          'Codex can search and read notes and attachments in enabled libraries. Questions, recent chat and requested content go to OpenAI. Signing out affects all libraries.',
        )}
      </p>
      {connected} {signingIn && <p role="status">{t('Complete sign-in in your browser.')}</p>}
      <button
        className="primary"
        disabled={!!assistantAction && !signingIn}
        onClick={() => (signingIn ? permission() : void connect())}
      >
        {t(signingIn ? 'Cancel' : connected ? 'Sign out' : 'Sign in to ChatGPT')}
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
function openSource(path: string) {
  if (Object.hasOwn(state().snapshot.attachments, path)) openFile(path)
  else openNote(path)
}

export async function clearChat() {
  const { assistantAction, prefs, root } = state()
  const pending = assistantAction === 'ask'
  if (pending) permission()
  preference({ history: [], question: pending ? '' : prefs.question })
  try {
    await savedSettings.flush()
  } catch (error) {
    preference({ history: prefs.history, question: prefs.question }, root)
    throw error
  }
}

export function Chat() {
  const { prefs, root, active, assistantAction } = useDesk()
  const busy = assistantAction === 'ask'
  const [all, setAll] = useState(true)
  const thread = useRef<HTMLDivElement>(null)
  useEffect(() => {
    thread.current?.scrollTo(0, thread.current.scrollHeight)
  }, [prefs.history])
  async function send() {
    const question = prefs.question.trim()
    if (!eligible() || busy || !question || (!all && !active)) return
    const token = generation
    const { notes, snapshot } = state()
    const library = libraryTools(root, notes, snapshot, all ? undefined : active)
    try {
      const history = all ? prefs.history.slice(-4) : []
      const prompt = JSON.stringify({
        question,
        currentNote: active,
        scope: all ? 'library' : 'current note',
        history,
      })
      const answer = await request('ask', [], prompt, library)
      const sources = [...library.sources]
      if (token === generation && root === state().root && eligible())
        preference({ history: [...prefs.history, { question, answer, sources }], question: '' })
    } catch (error) {
      if (token === generation) notice(error)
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
                  <button className="link" key={path} onClick={() => openSource(path)}>
                    {path}
                  </button>
                ))}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="sourceOptions">
        <button disabled={busy || !active} onClick={() => setAll(!all)}>
          {t(all ? 'Entire library' : 'Current note')}
        </button>
        {busy && <span role="status"> {t('Searching your library…')}</span>}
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
          disabled={!busy && !prefs.question.trim()}
          aria-label={t(busy ? 'Cancel' : 'Send message')}
          onClick={() => (busy ? permission() : void send())}
        >
          {busy ? <Square /> : <Send />}
        </button>
      </div>
    </>
  )
}
