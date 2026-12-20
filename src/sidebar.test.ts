import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('keeps the sidebar choice when a rapid resize reports only the final layout', async () => {
  const viewport = { matches: false, onchange: () => {} }
  vi.stubGlobal('matchMedia', () => viewport)
  vi.stubGlobal('window', new EventTarget())
  const { patch, startup, state } = await import('./store')
  await startup()

  patch({ closed: true })
  viewport.onchange()
  expect(state().closed).toBe(true)

  viewport.matches = true
  viewport.onchange()
  patch({ closed: false })
  viewport.onchange()
  expect(state().closed).toBe(false)

  viewport.matches = false
  viewport.onchange()
  expect(state().closed).toBe(true)
})
