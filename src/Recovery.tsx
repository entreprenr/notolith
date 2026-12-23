import { invoke } from '@tauri-apps/api/core'
import { useEffect, useRef, useState } from 'react'
import { draftsFile } from './settingsStorage'
import { minimumSplash, showDesk } from './splash'
import { errorText, notice, t } from './store'

type InterruptedSave = {
  name: string
  target: {
    root: string
    path: string
    original: string
    current: string | null
    preview: string
    diskPreview: string | null
  }
}

function draftFor({ target }: InterruptedSave) {
  return draftsFile.value[target.root]?.[target.path]
}

async function resolve(item: InterruptedSave, restore: boolean) {
  const draft = draftFor(item)
  if (restore && draft) {
    draft.review = true
    draftsFile.changed(notice)
    await draftsFile.flush()
  }
  await invoke('resolve_interrupted_save', { item, restore })
}

export function Recovery({ finish }: { finish: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [items, setItems] = useState<InterruptedSave[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function attempt(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function check() {
    const pending = await invoke<InterruptedSave[]>('interrupted_saves')
    if (!pending.length) return finish()
    setItems(pending)
  }

  useEffect(() => {
    void attempt(check)
  }, [])
  useEffect(() => {
    if (items.length || error) {
      void minimumSplash.then(() => {
        if (dialog.current && !dialog.current.open) {
          dialog.current.showModal()
          showDesk()
        }
      })
    }
  }, [items, error])

  return (
    <dialog
      data-tauri-drag-region
      id="interruptedSaves"
      aria-labelledby="recoveryHeading"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) finish()
      }}
    >
      <div className="line" data-tauri-drag-region="deep">
        <h2 id="recoveryHeading">{t('Interrupted saves')}</h2>
        <button disabled={busy} onClick={finish}>
          {t('Later')}
        </button>
      </div>
      {!!items.length && (
        <p>
          {t(
            'Restore a note to its version before the save. Any file you replace will be kept in the recovery folder.',
          )}
        </p>
      )}
      {error && (
        <div role="alert">
          {t('Could not complete recovery.')} {error}{' '}
          <button disabled={busy} onClick={() => attempt(check)}>
            {t('Retry')}
          </button>
        </div>
      )}
      {items.map((item) => {
        const { name, target } = item
        const decide = (restore: boolean) =>
          attempt(async () => {
            await resolve(item, restore)
            await check()
          })
        return (
          <section key={name}>
            <strong>{target.path}</strong>
            <small>{target.root}</small>
            <div className="versions">
              <div>
                <b>{t('Before save')}</b>
                <pre>{target.preview || t('Empty file')}</pre>
              </div>
              <div>
                <b>{t('On disk')}</b>
                <pre>
                  {target.current === null ? t('Missing file') : target.diskPreview || t('Empty file')}
                </pre>
              </div>
            </div>
            {draftFor(item) && (
              <p>{t('If you restore this note, you can review your unsaved draft separately.')}</p>
            )}
            <div className="buttons">
              <button disabled={busy} onClick={() => attempt(() => invoke('reveal_copy', { name }))}>
                {t('Reveal recovery copy')}
              </button>
              <button disabled={busy} onClick={() => decide(false)}>
                {t('Archive copy')}
              </button>
              <button className="ask" disabled={busy} onClick={() => decide(true)}>
                {t('Restore note')}
              </button>
            </div>
          </section>
        )
      })}
    </dialog>
  )
}
