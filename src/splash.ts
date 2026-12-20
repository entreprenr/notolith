import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

async function showSplash() {
  const native = isTauri()
  if (!native && import.meta.env.MODE === 'testdesk') return
  const splash = document.getElementById('splash')!
  try {
    await splash.querySelector('img')!.decode()
  } catch {
    splash.textContent = 'Notolith'
  }
  if (native) await getCurrentWindow().show()
  await new Promise(requestAnimationFrame)
  await new Promise(requestAnimationFrame)
  await new Promise((resolve) => setTimeout(resolve, 2000))
}

export const minimumSplash = showSplash()

export function dismissSplash() {
  document.getElementById('splash')?.remove()
}
