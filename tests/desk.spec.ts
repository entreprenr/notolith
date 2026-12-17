import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => console.error(error))
  await page.addInitScript(() => {
    const info = { size: 25, created: null, modified: 12345 }
    const libraries: Record<string, Record<string, string>> = {
      '/Notes': {
        'A.md':
          '---\ntags: [Strategy]\nAuthor: Maya\n---\n## Decisions\n\nA short paragraph about the library.\n\n- [ ] Review\n\n[[Plan]]',
        'Team Work/Plan.md': '## Agenda\n\nMeeting with [[A]].',
        'Z.md': 'Last page.',
      },
      '/Other': { 'Private.md': 'Personal library.' },
    }
    const folders: Record<string, unknown> = {
      'Team Work': { notes: 1, others: 0, folders: 0, revision: 'a' },
      Empty: { notes: 0, others: 0, folders: 0, revision: 'b' },
    }
    const invoke = async (command: string, { root, path, change, text, action, prompt }: any = {}) => {
      const notes = libraries[root]
      switch (command) {
        case 'libraries':
          return Object.keys(libraries)
        case 'scan':
          return {
            notes: Object.fromEntries(
              Object.entries(notes).map(([path, text]) => [path, { ...info, text }]),
            ),
            folders,
            attachments: { 'Attachments/Example.txt': info },
            errors: [],
          }
        case 'change':
          if (change.kind === 'create' && notes[path] !== undefined) throw Error('Collision')
          if (change.kind === 'save' && change.before !== notes[path])
            throw Error('File changed on disk')
          if (change.kind === 'move') {
            notes[change.destination] = notes[path]
            delete notes[path]
          }
          if (change.kind === 'create' || change.kind === 'save')
            notes[path] = change.after ?? change.text
          if (change.kind === 'delete') delete notes[path]
          return info
        case 'provider':
          if (action === 'login') return 'test@example.org'
          if (action === 'ask') {
            localStorage.setItem('prompt', prompt)
            return 'A test response'
          }
          return ''
        case 'recover':
          localStorage.setItem('recovered', text)
          return 'draft.md'
        case 'attachment':
          return new TextEncoder().encode('<html>literal</html>')
        default:
          throw Error(command)
      }
    }
    Object.assign(window, { __TAURI_INTERNALS__: { invoke }, libraries })
  })
  await page.goto('/')
  await expect(page.locator('.noteTitle')).toHaveText('A')
})
test('landscape, portrait, page turns, earmarks and library isolation', async ({ page }) => {
  await expect(page.locator('article')).toHaveCount(2)
  await page.screenshot({ path: 'test-results/desk.png' })
  await expect(page.locator('.outline button')).toHaveText('Decisions')
  await expect(page.locator('.backlinks button')).toHaveText('Plan')
  await page.locator('.mark').click()
  await page.locator('#next').click()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await page.setViewportSize({ width: 720, height: 840 })
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('.tagChip')).toHaveText('TeamWork')
  await page.keyboard.press('Control+Shift+o')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await page.keyboard.press('Control+Shift+o')
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(page.locator('.mark')).toHaveAttribute('aria-pressed', 'true')
})
test('add empty file, type first character, save and reopen', async ({ page }) => {
  await page.locator('#add').click()
  await page.getByLabel('Title').fill('Fresh')
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Fresh')
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.type('First line')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Fresh.md']))
    .toBe('First line')
  await page.locator('.addTag').click()
  await page.getByRole('textbox', { name: 'Add tag' }).fill('New/Tag')
  await page.keyboard.press('Enter')
  await expect(page.locator('.tagChip')).toHaveText('New/Tag')
})
test('replace review, undo, search and attachments', async ({ page }) => {
  await page.keyboard.press('Control+h')
  await page.locator('#find').fill('short')
  await page.locator('#replacement').fill('long')
  await page.getByRole('button', { name: 'Replace all' }).click()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.locator('.prose')).toContainText('long paragraph')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.prose')).toContainText('short paragraph')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+f')
  await page.getByRole('searchbox').fill('Agenda')
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await page.locator('#attachmentToggle').click()
  await page.locator('[data-file]').click()
  await expect(page.locator('pre')).toHaveText('<html>literal</html>')
  await page.keyboard.press('Escape')
  await page.locator('#backToNotes').click()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
})
test('settings, theme and language', async ({ page }) => {
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'Themes' }).click()
  await page.getByRole('radio', { name: /Medieval/ }).check()
  await page.getByRole('radio', { name: 'Dark' }).check()
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'medieval')
  await page.screenshot({ path: 'test-results/medieval.png' })
  await page.keyboard.press('Control+,')
  await expect(page.getByRole('tab', { name: 'General' })).toBeFocused()
  await page.getByLabel('Language').selectOption('de')
  await expect(page.getByRole('tab', { name: 'Allgemein' })).toBeVisible()
})
test('edit preview and rename with incoming links', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await expect(page.locator('.cm-line').first()).toContainText('## Decisions')
  await page.keyboard.press('End')
  await page.keyboard.type(' here')
  await page.keyboard.press('Tab')
  await expect(page.locator('.rendered h2')).toHaveText('Decisions here')
  await page.locator('.noteTitle').click()
  await page.locator('.titleField').fill('New name')
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('New name')
  await expect(page.locator('.backlinks button')).toHaveText('Plan')
})

test('external change before autosave pauses writes and protects the discarded draft', async ({
  page,
}) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' new edits')
  await page.evaluate(() => {
    ;(window as any).libraries['/Notes']['A.md'] = 'external'
  })
  const warning = page.getByRole('dialog')
  await expect(warning).toContainText('Autosave paused')
  await expect(warning.getByText('Cancel')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.prose')).toContainText('new edits')
  await page.getByText('Resolve').click()
  await page.evaluate(() => {
    ;(window as any).libraries['/Notes']['A.md'] = 'another edit'
  })
  await page.getByText('Keep my version').click()
  await expect(warning.getByRole('alert')).toContainText('File changed on disk')
  await page.getByText('Use version on disk').click()
  await expect(page.locator('.prose')).toHaveText('another edit')
  expect(await page.evaluate(() => localStorage.getItem('recovered'))).toContain('new edits')
})
test('pin, clip and remove history independently', async ({ page }) => {
  await page.locator('[data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Pin as home/ }).click()
  await page.locator('.noteTitle').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clip to the side/ }).click()
  await page.locator('#next').click()
  await expect(page.locator('.clipText h1')).toHaveText('A')
  await page.locator('[data-section="recent"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clear recent notes/ }).click()
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect(page.locator('[data-section="recent"]')).toContainText('0')
})
test('properties and tag edits affect front matter only', async ({ page }) => {
  await page.locator('.addField').click()
  await page.getByRole('button', { name: 'Source' }).click()
  await page.getByLabel('Source').fill('https://example.org and www.example.org.')
  await page.keyboard.press('Tab')
  await expect(page.locator('.fields .link')).toHaveCount(2)
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('Source:')
  await expect(page.locator('.tagChip')).toHaveCount(0)
  await expect(page.locator('.rendered h2')).toHaveText('Decisions')
})
test('checked bulk operations preserve metadata and can be undone', async ({ page }) => {
  await page.keyboard.press('Control+h')
  await page.getByRole('radio', { name: 'All notes' }).check()
  await page.locator('#find').fill('a')
  await page.locator('#replacement').fill('!')
  const rows = page.locator('#rpRows input')
  await expect(rows).toHaveCount(3)
  await rows.nth(0).check()
  await rows.nth(1).check()
  await page.getByRole('button', { name: 'Replace in 2 files' }).click()
  await page.keyboard.press('Escape')
  await expect(rows.nth(0)).toBeChecked()
  await page.getByRole('button', { name: 'Replace in 2 files' }).click()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(rows).toHaveCount(1)
  const library = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(library['A.md']).toContain('Author: Maya')
  expect(library['Team Work/Plan.md']).toContain('!gend!')
  expect(library['Z.md']).toBe('Last page.')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rows).toHaveCount(3)
})
test('folder defaults, task toggles and path-only moves', async ({ page }) => {
  await page.getByRole('button', { name: /Folder TeamWork/ }).click()
  await page.locator('#add').click()
  await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue('Team Work')
  await page.getByLabel('Title').fill('Draft')
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Draft')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['Team Work/Draft.md'])).toBe('')
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: /Move/ }).click()
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(page.locator('.tagChip')).toHaveCount(0)
  await page.locator('[data-section="all"]').click()
  await page.getByRole('checkbox', { name: 'Review' }).check()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('[x] Review')
})
test('assistant requires both a connection and per-library permission', async ({ page }) => {
  const ask = page.getByRole('button', { name: 'Ask your library' })
  await expect(ask).toHaveCount(0)
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('button', { name: 'Connect' }).click()
  await page.getByRole('group', { name: 'Other' }).getByRole('checkbox').check()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await page.keyboard.press('Control+Shift+o')
  await ask.click()
  await page.getByLabel('Message', { exact: true }).fill('Personal')
  await page.keyboard.press('Enter')
  await expect(page.locator('.reply')).toContainText('A test response')
  const prompt = await page.evaluate(() => localStorage.getItem('prompt'))
  expect(prompt).toContain('Private.md')
  expect(prompt).not.toContain('A.md')
  await page.keyboard.press('Control+Shift+o')
  await expect(ask).toHaveCount(0)
  await expect(page.locator('.reply')).toHaveCount(0)
})
