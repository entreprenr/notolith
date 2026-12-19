import { settings as savedSettings } from './settingsStorage'
import { Channel, invoke } from '@tauri-apps/api/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Send, Square } from 'lucide-react'
import { Dropdown } from './Dropdown'
import { eligible } from './commands'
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
import { name, serverAddress, type McpCall, type Server } from './model'
import { libraryTools, type ToolCall } from './libraryTools'
import { openFile, renderAnswer } from './markdown'

type ChatResult = { answer: string; calls: (Omit<McpCall, 'server'> & { url: string })[] }

let generation = 0
function permission() {
  generation++
  const { root, connected, prefs } = state()
  const enabled = prefs.ai
  const servers =
    enabled && connected
      ? prefs.servers.filter((server) => server.enabled).map((server) => server.url)
      : []
  void invoke('permission', { root: enabled ? root : '', servers, chat: !!connected }).catch(notice)
}

async function request<T = string>(
  action: string,
  servers: Server[] = [],
  prompt?: object,
  library?: ReturnType<typeof libraryTools>,
  reconnect?: Set<string>,
) {
  const scoped = action === 'ask'
  if (scoped && (!state().prefs.ai || !state().connected)) throw Error(t('AI disabled'))
  if (state().assistantAction) throw Error(t('Request already in progress'))
  const token = generation
  const root = scoped ? state().root : ''
  const current = () => token === generation && eligible() && root === state().root
  const tools = new Channel<
    ToolCall | { kind: 'mcpUnavailable'; url: string; message: string; reconnect: boolean }
  >(async (call) => {
    if (!library || !current()) return
    if ('kind' in call) {
      const server = state().prefs.servers.find((item) => item.url === call.url)
      if (call.reconnect) reconnect?.add(call.url)
      return notice((server?.name ?? call.url) + ' · ' + t(call.message))
    }
    const result = await library.execute(call)
    if (current()) await invoke('tool_result', { callId: call.callId, result }).catch(notice)
  })
  patch({ assistantAction: action })
  try {
    const { model, effort } = state().general
    const selection = action === 'ask' ? { model, effort } : undefined
    return await invoke<T>('provider', { action, servers, prompt, root, tools, selection })
  } finally {
    patch({ assistantAction: '' })
  }
}
export function startAssistant() {
  if (!native && import.meta.env.MODE !== 'testdesk') return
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
  if (savedSettings.value.codex)
    void request('account')
      .then((connected) => patch({ connected }))
      .catch(notice)
}
type CodexModel = { id: string; name: string; default: boolean; efforts: string[]; fallback: string }

function effortLabel(level: string) {
  if (level === 'xhigh') return t('Extra high')
  return t(level.charAt(0).toUpperCase() + level.slice(1))
}

function ModelSettings() {
  const { general: settings, assistantAction } = useDesk()
  const [models, setModels] = useState<CodexModel[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (assistantAction || models || failed) return
    void request<CodexModel[]>('models')
      .then(setModels)
      .catch(() => setFailed(true))
  }, [assistantAction, models, failed])

  if (failed)
    return (
      <div role="alert">
        {t('Could not load models')} <button onClick={() => setFailed(false)}>{t('Retry')}</button>
      </div>
    )
  if (!models) return <p role="status">{t('Loading models…')}</p>
  const recommended = models.find((model) => model.default)
  const chosen = models.find((model) => model.id === settings.model)
  const active = chosen ?? recommended
  const effort =
    (!settings.model || chosen) && active?.efforts.includes(settings.effort) ? settings.effort : ''
  return (
    <>
      <label className="aiChoice">
        {t('Model')}
        <Dropdown
          value={chosen?.id ?? ''}
          onChange={(event) => {
            const model = event.target.value
            const next = models.find((item) => item.id === model) ?? recommended
            general({ model, effort: next?.efforts.includes(effort) ? effort : '' })
          }}
        >
          <option value="">
            {t('Default')}
            {recommended && ' · ' + recommended.name}
          </option>
          {models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </Dropdown>
      </label>
      <label className="aiChoice">
        {t('Reasoning effort')}
        <Dropdown
          disabled={!active?.efforts.length}
          value={effort}
          onChange={(event) => general({ effort: event.target.value })}
        >
          <option value="">
            {t('Default')}
            {active?.fallback && ' · ' + effortLabel(active.fallback)}
          </option>
          {active?.efforts.map((level) => (
            <option key={level} value={level}>
              {effortLabel(level)}
            </option>
          ))}
        </Dropdown>
      </label>
    </>
  )
}

const providers = ['Codex']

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
    <div className="aiSettings">
      {roots.length > 0 && <small>{t('Libraries')}</small>}
      {roots.map((path) => {
        const prefs = preferences(path)
        return (
          <div role="group" aria-label={name(path)} className="prefRow aiLibrary" key={path}>
            <div className="aiName" title={path}>
              <strong>{name(path)}</strong>
              {path === root && <span className="badge">{t('Active')}</span>}
            </div>
            <label className="aiToggle">
              <input
                type="checkbox"
                checked={prefs.ai}
                onChange={(event) => preference({ ai: event.target.checked }, path)}
              />
              {t('Enable AI')}
            </label>
            {providers.length > 1 && (
              <Dropdown
                aria-label={t('AI provider')}
                value={prefs.provider}
                onChange={(event) => preference({ provider: event.target.value }, path)}
              >
                <option value="">{t('Default')}</option>
                {providers.map((provider) => (
                  <option key={provider}>{provider}</option>
                ))}
              </Dropdown>
            )}
          </div>
        )
      })}
      <small>{t('All libraries')}</small>
      {providers.length > 1 && (
        <label className="aiChoice">
          {t('Default provider')}
          <Dropdown
            value={settings.provider}
            onChange={(event) => general({ provider: event.target.value })}
          >
            {providers.map((provider) => (
              <option key={provider}>{provider}</option>
            ))}
          </Dropdown>
        </label>
      )}
      {connected && <ModelSettings key={connected} />}
      <div className="prefRow aiAccount">
        <div className="detail">
          <strong>ChatGPT</strong>
          {connected && <div className="badge">{connected}</div>}
          {signingIn && <p role="status">{t('Complete sign-in in your browser.')}</p>}
        </div>
        <button
          className={connected ? 'secondary' : 'primary'}
          disabled={!!assistantAction && !signingIn}
          onClick={() => (signingIn ? permission() : void connect())}
        >
          {t(signingIn ? 'Cancel' : connected ? 'Sign out' : 'Sign in to ChatGPT')}
        </button>
      </div>
      {error && <div role="alert">{error}</div>}
      <p className="subtext">
        {t(
          'Codex can search and read notes and attachments in enabled libraries. Questions, recent chat and requested content go to OpenAI. Signing out affects all libraries.',
        )}
      </p>
    </div>
  )
}

const example = { name: 'Frankfurter', url: 'https://mcp.frankfurter.dev/', enabled: false }

export function Servers({ root }: { root: string }) {
  const { servers, ai } = preferences(root)
  const { assistantAction, root: active } = useDesk()
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState('')
  const available = root === active && ai
  const busy = assistantAction === 'connect' || assistantAction === 'disconnect'
  function update(items: Server[]) {
    setError('')
    preference({ servers: items }, root)
  }
  async function connect(server: Server) {
    const token = generation
    patch({ assistantAction: 'connect' })
    setConnecting(server.url)
    setError('')
    try {
      const oauth = await invoke<boolean>('connect_mcp', { root, url: server.url })
      if (token === generation && root === state().root)
        update(
          preferences(root).servers.map((item) =>
            item.url === server.url ? { ...item, enabled: true, oauth, reconnect: false } : item,
          ),
        )
    } catch (error) {
      if (token === generation) setError(t(String(error)))
    } finally {
      patch({ assistantAction: '' })
      setConnecting('')
    }
  }
  async function disconnect(server: Server, remove: boolean) {
    const disabled = { name: server.name, url: server.url, enabled: false }
    let warning: string | null = null
    if (server.oauth) {
      patch({ assistantAction: 'disconnect' })
      update(servers.map((item) => (item === server ? { ...server, enabled: false } : item)))
      try {
        warning = await invoke<string | null>('forget_mcp', { root, url: server.url })
      } catch (error) {
        setError(t(String(error)))
        return
      } finally {
        patch({ assistantAction: '' })
      }
    }
    update(
      remove
        ? servers.filter((item) => item !== server)
        : servers.map((item) => (item === server ? disabled : item)),
    )
    if (warning) setError(server.name + ' · ' + t(warning))
  }
  return (
    <>
      <p>
        {t(
          'Notolith connects to servers for this library independently of your AI account. Only tools marked read-only can run automatically. Servers receive tool arguments and OpenAI receives results. Connect only servers you trust.',
        )}
      </p>
      {servers.some(
        (server) => server.enabled && server.oauth === undefined && !server.url.startsWith('stdio:'),
      ) && (
        <p className="subtext">
          {t('If you signed in through Codex, disconnect and connect again to authorize Notolith.')}
        </p>
      )}
      {!available && <p>{t('Open this library and enable AI to connect.')}</p>}
      {servers.map((server) => (
        <div key={server.url} className="prefRow">
          <div className="detail">
            <strong>{server.name}</strong>
            <p className="copyable">{server.url}</p>
            {server.enabled && <p className="badge">{t('Connected')}</p>}
            {server.reconnect && <p>{t('Sign in again to use this server.')}</p>}
            {connecting === server.url && (
              <p role="status">{t('Checking tools… Complete sign-in in your browser if prompted.')}</p>
            )}
          </div>
          {server.enabled ? (
            <button disabled={busy} onClick={() => void disconnect(server, false)}>
              {t('Disconnect')}
            </button>
          ) : (
            <button disabled={!!assistantAction || !available} onClick={() => void connect(server)}>
              {t('Connect')}
            </button>
          )}
          <button disabled={busy} onClick={() => void disconnect(server, true)}>
            {t('Remove')}
          </button>
        </div>
      ))}
      {assistantAction === 'connect' && <button onClick={permission}>{t('Cancel')}</button>}
      {!servers.some((server) => serverAddress(server.url) === example.url) && (
        <div className="prefRow">
          <div className="detail">
            {t('Try public exchange rates without an API key.')}
            <p className="copyable">{example.url}</p>
          </div>
          <button disabled={busy} onClick={() => update([...servers, example])}>
            {t('Add Frankfurter')}
          </button>
        </div>
      )}
      <div role="alert">{error}</div>
      <form
        className="prefForm"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const name = String(data.get('name')).trim(),
            url = serverAddress(String(data.get('url')).trim())
          if (!name || !url) return setError(t('Invalid URL'))
          if (servers.some((item) => serverAddress(item.url) === url))
            return setError(t('Server already added'))
          update([...servers, { name, url, enabled: false }])
          event.currentTarget.reset()
        }}
      >
        <label>
          {t('Name')}
          <input name="name" required />
        </label>
        <label>
          URL
          <input name="url" placeholder="https://…/mcp" required />
        </label>
        <button disabled={busy} className="primary">
          {t('Add server')}
        </button>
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

function McpReceipt({ calls }: { calls: McpCall[] }) {
  const first = calls[0]
  const failures = calls.filter((call) => !call.success).length
  const servers = [...new Set(calls.map((call) => call.server))].join(', ')
  const summary =
    calls.length === 1
      ? [first.server, first.tool, t(first.success ? 'Succeeded' : 'Failed')]
      : [
          calls.length + ' ' + t('calls'),
          failures ? failures + ' ' + t('failed') : t('Succeeded'),
          servers,
        ]
  return (
    <details className="mcpReceipt">
      <summary>MCP · {summary.join(' · ')}</summary>
      {calls.length === 1
        ? first.preview && <pre>{first.preview}</pre>
        : calls.map((call, index) => (
            <details key={index}>
              <summary>
                {call.server} · {call.tool} · {t(call.success ? 'Succeeded' : 'Failed')}
              </summary>
              {call.preview && <pre>{call.preview}</pre>}
            </details>
          ))}
    </details>
  )
}

function Answer({ markdown }: { markdown: string }) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    body.current?.replaceChildren(renderAnswer(markdown))
  }, [markdown])
  return <div ref={body} />
}

export function Chat() {
  const { prefs, root, active, assistantAction } = useDesk()
  const busy = assistantAction === 'ask'
  const [all, setAll] = useState(true)
  const [excluded, setExcluded] = useState<string[]>([])
  const servers = prefs.servers.filter((server) => server.enabled)
  const selected = servers.filter((server) => !excluded.includes(server.url))
  const thread = useRef<HTMLDivElement>(null)
  useEffect(() => {
    thread.current?.scrollTo(0, thread.current.scrollHeight)
  }, [prefs.history])
  async function send() {
    const question = prefs.question.trim()
    if (!eligible() || busy || !question || (!all && !active)) return
    const token = generation
    const { notes, snapshot } = state()
    const reconnect = new Set<string>()
    const library = libraryTools(root, notes, snapshot, all ? undefined : active)
    try {
      const history = all
        ? prefs.history.slice(-4).map(({ question, answer, sources }) => ({ question, answer, sources }))
        : []
      const prompt = {
        question,
        currentNote: active,
        scope: all ? 'library' : 'current note',
        history,
      }
      const { answer, calls: results } = await request<ChatResult>(
        'ask',
        selected,
        prompt,
        library,
        reconnect,
      )
      const calls = results.map(({ url, ...result }) => ({
        ...result,
        server: selected.find((server) => server.url === url)?.name ?? 'MCP',
      }))
      const sources = [...library.sources]
      if (token === generation && root === state().root && eligible())
        preference({ history: [...prefs.history, { question, answer, sources, calls }], question: '' })
    } catch (error) {
      if (token === generation) notice(error)
    } finally {
      if (token === generation && reconnect.size)
        preference({
          servers: prefs.servers.map((server) =>
            reconnect.has(server.url) ? { ...server, enabled: false, reconnect: true } : server,
          ),
        })
    }
  }
  return (
    <>
      <div className="thread" role="log" ref={thread}>
        {prefs.history.map((message, index) => (
          <div key={index}>
            <div className="question">{message.question}</div>
            <div className="reply">
              <Answer markdown={message.answer} />
              <p>
                {message.sources.map((path) => (
                  <button className="link" key={path} onClick={() => openSource(path)}>
                    {path}
                  </button>
                ))}
              </p>
              {message.calls && message.calls.length > 0 && <McpReceipt calls={message.calls} />}
            </div>
          </div>
        ))}
      </div>
      <div className="sourceOptions">
        <button disabled={busy || !active} onClick={() => setAll(!all)}>
          {t(all ? 'Entire library' : 'Current note')}
        </button>
        {servers.map(({ name, url }) => (
          <label key={url} title={url}>
            <input
              type="checkbox"
              checked={!excluded.includes(url)}
              disabled={busy}
              onChange={(event) =>
                setExcluded(
                  event.target.checked ? excluded.filter((item) => item !== url) : [...excluded, url],
                )
              }
            />
            {name}
          </label>
        ))}
        {busy && (
          <span role="status">{t(selected.length ? 'Asking Codex…' : 'Searching your library…')}</span>
        )}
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
