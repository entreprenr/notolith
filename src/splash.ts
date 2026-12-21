import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

const nativeWindow = isTauri() ? getCurrentWindow() : null
export const splashOnly = nativeWindow?.label === 'splash'

async function showSplash() {
  if (!splashOnly && (nativeWindow || import.meta.env.MODE === 'testdesk')) return
  const template = document.querySelector<HTMLTemplateElement>('#artwork')!
  document.body.prepend(template.content)
  const splash = document.getElementById('splash')!
  if (!nativeWindow) splash.classList.add('preview')
  try {
    await splash.querySelector('img')!.decode()
  } catch {
    splash.textContent = 'Notolith'
  }
  if (nativeWindow) await nativeWindow.show()
  await new Promise(requestAnimationFrame)
  await new Promise(requestAnimationFrame)
  await new Promise((resolve) => setTimeout(resolve, 2000))
  if (splashOnly) await invoke('window_ready')
}

export const minimumSplash = showSplash()

export function showDesk() {
  if (nativeWindow) void invoke('window_ready')
  else document.getElementById('splash')?.remove()
}
