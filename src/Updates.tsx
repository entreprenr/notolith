import { ExternalLink } from 'lucide-react'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { create } from 'zustand'
import { flush, general, lang, native, notice, showUnsaved, state, t, useDesk } from './store'
import { settings, type Latest } from './settingsStorage'
import { selectableButton, external } from './commands'

const repository = 'https://github.com/entreprenr/notolith'
const useUpdates = create<{
  busy: boolean
  status: string
  latest: Latest | null
  ready: Update | null
  deferred: boolean
}>(() => ({ busy: false, status: '', latest: null, ready: null, deferred: false }))
const set = useUpdates.setState

async function checkRelease(automatic = false) {
  if (useUpdates.getState().busy || (automatic && !state().general.automatic) || !native) return
  set({ busy: true, status: 'Checking for updates…' })
  let update: Update | null = null
  try {
    update = await check({ timeout: 20000 })
    const version = update?.version ?? state().version
    const latest = { version, tag: 'v' + version, time: Date.now() }
    settings.value.release = latest
    settings.changed(notice)
    const { ready } = useUpdates.getState()
    set({ latest })
    if (ready && ready.version !== update?.version) {
      set({ ready: null })
      await ready.close()
    }
    if (!update) return set({ status: 'Up to date' })
    if (ready?.version === update.version) return set({ status: 'Update ready' })
    if (automatic && !state().general.automatic) return set({ status: '' })
    set({ status: 'Downloading update…' })
    let received = 0
    await update.download(
      (event) => {
        if (event.event === 'Progress') {
          received += event.data.chunkLength
          set({ status: Math.round(received / 1024) + ' ' + t('KB') })
        }
      },
      { timeout: 900000 },
    )
    set({ ready: update, status: 'Update ready', deferred: automatic && !state().general.automatic })
  } catch {
    set({ status: 'Update check failed. Retry.' })
  } finally {
    if (update && update !== useUpdates.getState().ready) await update.close().catch(() => {})
    set({ busy: false })
  }
}
export function scheduleUpdates() {
  set({ latest: settings.value.release })
  if (!native || (import.meta.env.DEV && import.meta.env.MODE !== 'testdesk')) return
  void checkRelease(true)
  setInterval(() => void checkRelease(true), 86400000)
}
async function install() {
  const { ready, busy } = useUpdates.getState()
  if (!ready || busy) return
  set({ busy: true })
  try {
    if (!(await flush())) {
      showUnsaved('restart')
      set({ status: 'Autosave paused' })
      return
    }
    await ready.install()
    set({ ready: null, status: '' })
    await ready.close().catch(() => {})
    await relaunch()
  } catch {
    set({ status: 'Update check failed. Retry.' })
  } finally {
    set({ busy: false })
  }
}
export function UpdatePrompt() {
  const { ready, deferred, busy } = useUpdates()
  if (!ready || deferred) return null
  return (
    <div className="updatePrompt">
      {t('Update ready')} · {ready.version}
      <button onClick={() => void install()} disabled={busy}>
        {t('Install and restart')}
      </button>
      <button onClick={() => set({ deferred: true })}>{t('Later')}</button>
    </div>
  )
}
export function Updates() {
  const { latest, busy, status, ready } = useUpdates()
  const { version, general: settings } = useDesk()
  const releaseLabel = t('Release notes on GitHub') + ' ' + latest?.version
  return (
    <div className="prefGroup" role="group" aria-labelledby="updatesTitle">
      <div className="prefRow">
        <strong id="updatesTitle" className="detail">
          {t('App updates')}
        </strong>
        <button className="link" onClick={() => external(repository)}>
          {t('GitHub repository')}
          <ExternalLink />
        </button>
      </div>
      <label>
        <input
          type="checkbox"
          checked={settings.automatic}
          onChange={(event) => general({ automatic: event.target.checked })}
        />
        {t('Automatic Updates')}
      </label>
      <div className="prefRow updateVersions">
        <div className="detail">
          {t('Current version')}
          <p className="copyable">{version}</p>
        </div>
        <div className="detail">
          {t('Latest version')}
          <p>
            {latest ? (
              <>
                <button
                  className="link copyable"
                  title={releaseLabel}
                  aria-label={releaseLabel}
                  {...selectableButton(() => external(repository + '/releases/tag/' + latest.tag))}
                >
                  {latest.version}
                  <ExternalLink />
                </button>{' '}
                · {new Date(latest.time).toLocaleString(lang())}
              </>
            ) : (
              t('Not checked yet')
            )}
          </p>
        </div>
      </div>
      <div className="actionBar">
        <button className="secondary" disabled={busy || !native} onClick={() => void checkRelease()}>
          {t('Check for updates')}
        </button>
        {ready && (
          <button disabled={busy} className="primary" onClick={() => void install()}>
            {t('Install and restart')}
          </button>
        )}
        <span role="status">{t(status)}</span>
      </div>
    </div>
  )
}
