import { test, expect, type Locator, type Page } from '@playwright/test'
import { jsPDF } from 'jspdf'
import type { Inventory } from '../src/model'

function isMac(page: Page) {
  return page.evaluate(() => /Mac/.test(navigator.platform))
}

async function pressShortcut(
  page: Page,
  command: 'add' | 'replace' | 'search' | 'settings' | 'nextLibrary',
) {
  await expect(page.locator('main')).toBeVisible()
  const mac = await isMac(page)
  const modifier = mac ? 'Meta' : 'Control'
  const shortcuts = {
    add: modifier + '+n',
    replace: mac ? 'Meta+Alt+f' : 'Control+h',
    search: modifier + '+f',
    settings: modifier + '+Alt+s',
    nextLibrary: modifier + '+Shift+o',
  }
  await page.keyboard.press(shortcuts[command])
}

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
    const windowsRoot = sessionStorage.getItem('windowsRoot')
    if (windowsRoot) {
      Object.defineProperty(navigator, 'platform', { value: 'Win32' })
      libraries[windowsRoot] = { 'Team Work/Plan.md': 'Agenda' }
    }
    if (sessionStorage.getItem('sharedNoteNames')) {
      libraries['/Other']['A.md'] = 'Another A.'
      libraries['/Other']['Z.md'] = 'Another Z.'
    }
    if (sessionStorage.getItem('attachmentsOnly')) libraries['/Notes'] = {}
    if (sessionStorage.getItem('attachmentLinks')) {
      libraries['/Notes']['A.md'] = '![[Attachments/Maps/Site plan.pdf#page=2]] [[Site plan.pdf|Map]]'
      libraries['/Notes']['Team Work/Plan.md'] = '[Map](../Attachments/Maps/Site%20plan.pdf)'
      libraries['/Notes']['Z.md'] = '`[[Site plan.pdf]]` `[[Attachments/Spare.txt]]`'
    }
    if (sessionStorage.getItem('thirdLibrary')) libraries['/Archive'] = { 'Archived.md': 'Old notes.' }
    const libraryOrder = () =>
      JSON.parse(sessionStorage.getItem('libraryOrder') ?? 'null') ?? Object.keys(libraries)
    if (sessionStorage.getItem('largeLibrary')) {
      for (let index = 0; index < 250; index++)
        libraries['/Notes']['Folder/Item' + index + '.md'] = 'Notes for [[Z]] and [[Plan]]'
      libraries['/Notes']['A.md'] += '\n\n' + 'Here is **more** text.\n\n'.repeat(120)
    }
    const folders: Record<string, Inventory> = {
      'Team Work': { notes: 1, others: 0, folders: 0, revision: 'a' },
      Empty: { notes: 0, others: 0, folders: 0, revision: 'b' },
    }
    if (sessionStorage.getItem('duplicateFolder')) folders.TeamWork = folders.Empty
    if (sessionStorage.getItem('caseVariant')) folders['team work'] = folders.Empty
    if (sessionStorage.getItem('folderRename')) {
      folders['Sales & Marketing'] = { notes: 1, others: 0, folders: 1, revision: 'sales' }
      folders['Sales & Marketing/Knowledge Base'] = { notes: 1, others: 0, folders: 0, revision: 'kb' }
      libraries['/Notes']['Sales & Marketing/Knowledge Base/Guide.md'] =
        '---\ntags: [Sales & Marketing/Knowledge Base/Intro]\n---\n## Help'
      libraries['/Notes']['A.md'] =
        '---\ntags: [Sales & Marketing/Knowledge Base/Test, Keep]\n---\n[Guide](Sales%20%26%20Marketing/Knowledge%20Base/Guide.md#Help)'
    }
    if (sessionStorage.getItem('ancestorRename')) {
      folders['Research & Development'] = { notes: 3, others: 0, folders: 2, revision: 'research' }
      folders['Research & Development/Knowledge Base'] = {
        notes: 1,
        others: 0,
        folders: 0,
        revision: 'kb',
      }
      folders['Research & Development/Lab'] = { notes: 1, others: 0, folders: 0, revision: 'lab' }
      libraries['/Notes']['Research & Development/Overview.md'] =
        '---\ntags: [Research & Development/Planning]\n---\n[Guide](Knowledge%20Base/Guide.md#Help)'
      libraries['/Notes']['Research & Development/Knowledge Base/Guide.md'] =
        '---\ntags: [Research & Development/Knowledge Base/Intro]\n---\n## Help'
      libraries['/Notes']['Research & Development/Lab/Results.md'] = 'Results'
      libraries['/Notes']['A.md'] =
        '---\ntags: [Research & Development, Research & Development/Knowledge Base/Test, Research & Development/Lab/Shared, Keep]\n---\n[Overview](Research%20%26%20Development/Overview.md)'
    }
    if (sessionStorage.getItem('nestedTagRename')) {
      libraries['/Notes']['A.md'] =
        '---\ntags: [Research & Development, Research&Development/Other]\n---\nOverview'
      libraries['/Notes']['Team Work/Plan.md'] = '---\ntags: [Research & Development/Lab]\n---\nPlan'
      libraries['/Notes']['Z.md'] =
        '---\ntags: [Research & Development/Knowledge Base, Research & Development/Knowledge Base/Guide]\n---\nGuide'
    }
    if (sessionStorage.getItem('mergeTags')) {
      libraries['/Notes']['A.md'] =
        '---\ntags: [Research, R&D, Research/Knowledge Base, R&D/Knowledge Base, Keep]\n---\nResearch'
      libraries['/Notes']['Team Work/Plan.md'] = '---\ntags: [Research/Lab]\n---\nPlan'
      libraries['/Notes']['Z.md'] = '---\ntags: [R&D]\n---\nExisting'
    }
    if (sessionStorage.getItem('mergeFolders')) {
      folders['R&D'] = { notes: 1, others: 0, folders: 1, revision: 'destination' }
      folders['R&D/Lab'] = { notes: 1, others: 0, folders: 0, revision: 'existing' }
      libraries['/Notes']['R&D/Lab/Previous.md'] = 'Previous results'
    }
    if (sessionStorage.getItem('nestedBranches')) {
      libraries['/Notes']['Team Work/Alpha/Brief.md'] = '---\ntags: [Strategy/Research]\n---\n'
      libraries['/Notes']['Team Work/Summary.md'] = '---\ntags: [Strategy]\n---\n'
      folders['Team Work'] = { notes: 3, others: 0, folders: 1, revision: 'c' }
      folders['Team Work/Alpha'] = { notes: 1, others: 0, folders: 0, revision: 'd' }
    }
    if (sessionStorage.getItem('emptyParents')) {
      libraries['/Notes']['Projects/Beta/Brief.md'] = '---\ntags: [Topics/Beta]\n---\n'
      libraries['/Notes']['Projects/Alpha/Ideas/Sketch.md'] = '---\ntags: [Topics/Alpha/Ideas]\n---\n'
      folders.Projects = { notes: 2, others: 0, folders: 2, revision: 'c' }
      folders['Projects/Beta'] = { notes: 1, others: 0, folders: 0, revision: 'd' }
      folders['Projects/Alpha'] = { notes: 1, others: 0, folders: 1, revision: 'e' }
      folders['Projects/Alpha/Ideas'] = { notes: 1, others: 0, folders: 0, revision: 'f' }
      folders.Empty = { notes: 0, others: 0, folders: 1, revision: 'g' }
      folders['Empty/Leaf'] = { notes: 0, others: 0, folders: 0, revision: 'h' }
    }
    let permitted = ''
    let permittedProvider: string | null = null
    let permittedServers: string[] = []
    let cancel: (() => void) | undefined
    const locked = new Set<string>()
    const saveAttempts: string[] = []
    const listeners: Record<string, (event: object) => Promise<void>> = {}
    function snapshot(root: string) {
      const notes = libraries[root]
      const attachments =
        root === '/Other'
          ? {}
          : (JSON.parse(sessionStorage.getItem('attachmentFiles') ?? 'null') ?? {
              [sessionStorage.getItem('testFile') ?? 'Attachments/Example.txt']: info,
            })
      return {
        notes: Object.fromEntries(
          Object.entries(notes).map(([path, text]) => [path, { ...info, text }]),
        ),
        folders,
        attachments,
        revision: JSON.stringify([notes, attachments]),
        errors: [],
      }
    }
    const invoke = async (
      command: string,
      parameters: any = {},
      options?: { headers: Record<string, string> },
    ) => {
      const { root, path, change, text, action, document, value, expected } = parameters
      const notes = libraries[root]
      switch (command) {
        case 'plugin:event|listen':
          listeners[parameters.event] = parameters.handler
          return 1
        case 'plugin:app|version':
          return '1.0.0'
        case 'plugin:updater|check':
          sessionStorage.setItem('checked', 'yes')
          if (sessionStorage.getItem('offline')) throw Error('Offline')
          if (!sessionStorage.getItem('available')) return null
          return { rid: 42, currentVersion: '1.0.0', version: '1.0.1' }
        case 'plugin:updater|download':
          if (sessionStorage.getItem('badSignature')) throw Error('Invalid signature')
          sessionStorage.setItem('downloads', String(Number(sessionStorage.getItem('downloads')) + 1))
          return 43
        case 'plugin:resources|close':
          sessionStorage.setItem('closedResource', String(parameters.rid))
          return
        case 'plugin:updater|install':
          if (parameters.updateRid !== 42 || parameters.bytesRid !== 43) throw Error('Wrong update')
          sessionStorage.setItem('installed', 'yes')
          return
        case 'plugin:process|restart':
          sessionStorage.setItem('restarted', sessionStorage.getItem('installed') ?? 'no')
          return
        case 'plugin:window|is_maximized':
        case 'plugin:window|is_fullscreen':
          return false
        case 'plugin:window|show':
          performance.mark('window-shown')
          return
        case 'window_ready':
          performance.mark('window-ready')
          return
        case 'plugin:window|close':
          return listeners['tauri://close-requested']({})
        case 'plugin:window|destroy':
          sessionStorage.setItem('destroyed', 'yes')
          return
        case 'plugin:opener|open_url':
          sessionStorage.setItem('openedUrl', parameters.url)
          return
        case 'export_pdf':
          sessionStorage.setItem('pdfInitialDirectory', parameters.directory)
          sessionStorage.setItem(
            'pdfSaveRequests',
            String(Number(sessionStorage.getItem('pdfSaveRequests')) + 1),
          )
          if (sessionStorage.getItem('failExport')) throw Error('Disk full')
          if (sessionStorage.getItem('cancelPdfSave')) return null
          Object.assign(window, { exportedPdfBytes: parameters.bytes })
          sessionStorage.setItem('exportedPdf', parameters.name)
          return {
            directory: sessionStorage.getItem('pdfDestination') ?? '/Documents',
            opened: !sessionStorage.getItem('failPdfViewer'),
          }
        case 'load_document':
          return JSON.parse(sessionStorage.getItem(document) ?? 'null')
        case 'save_document': {
          if (sessionStorage.getItem('failWrite') === document) throw Error('Disk full')
          const current = JSON.parse(sessionStorage.getItem(document) ?? 'null')
          if (expected !== (current?.revision ?? null)) throw Error('File changed on disk')
          const revision = String(Number(expected) + 1)
          sessionStorage.setItem(document, JSON.stringify({ revision, value }))
          return revision
        }
        case 'interrupted_saves':
          return JSON.parse(sessionStorage.getItem('interrupted') ?? '[]')
        case 'resolve_interrupted_save': {
          if (sessionStorage.getItem('failRecovery')) throw 'File changed on disk'
          const { item, restore } = parameters
          if (restore) libraries[item.target.root][item.target.path] = item.target.preview
          const items = JSON.parse(sessionStorage.getItem('interrupted')!)
          sessionStorage.setItem(
            'interrupted',
            JSON.stringify(items.filter((entry: { name: string }) => entry.name !== item.name)),
          )
          return
        }
        case 'reveal_copy':
          sessionStorage.setItem('revealed', parameters.name)
          return
        case 'libraries':
          return libraryOrder()
        case 'reorder_libraries':
          if (sessionStorage.getItem('failWrite') === 'libraries') throw Error('Disk full')
          if (JSON.stringify(parameters.roots) !== JSON.stringify(libraryOrder()))
            throw Error('Library list changed on disk')
          sessionStorage.setItem('libraryOrder', JSON.stringify(parameters.order))
          return
        case 'deletion_inventory':
          return { notes: 2, folders: 1, others: 3, revision: 'full' }
        case 'scan':
          performance.mark('scan-started')
          if (sessionStorage.getItem('holdScan')) {
            await new Promise((resolve) =>
              window.addEventListener('resume-scan', resolve, { once: true }),
            )
          }
          return snapshot(root)
        case 'rename_attachment':
        case 'trash_attachments': {
          const { attachments, revision } = snapshot(root)
          if (parameters.revision !== revision)
            throw Error('Library changed. Review the attachments again.')
          if (command === 'rename_attachment') {
            const destination = path.slice(0, path.lastIndexOf('/') + 1) + parameters.name
            if (!Object.hasOwn(attachments, path)) throw Error('Missing file')
            if (Object.hasOwn(attachments, destination)) throw Error('Already exists')
            for (const update of parameters.updates) {
              if (notes[update.path] !== update.before) throw Error('File changed on disk')
              notes[update.path] = update.after
            }
            attachments[destination] = attachments[path]
            delete attachments[path]
          } else {
            for (const file of parameters.paths) {
              if (!Object.hasOwn(attachments, file)) throw Error('Missing file')
              if (locked.has(file)) throw Error('Trash unavailable')
              delete attachments[file]
            }
          }
          sessionStorage.setItem('attachmentFiles', JSON.stringify(attachments))
          return
        }
        case 'change':
          if (['delete', 'deleteDirectory'].includes(change.kind) && locked.has(path))
            throw Error('Trash unavailable')
          if (change.kind === 'deleteDirectory') {
            if (change.revision !== 'full') throw Error('Directory changed on disk')
            for (const entries of [folders, notes]) {
              for (const source of Object.keys(entries)) {
                if (source === path || source.startsWith(path + '/')) delete entries[source]
              }
            }
            return null
          }
          if (change.kind === 'removeEmpty') {
            if (folders[path].notes || folders[path].folders || folders[path].others)
              throw Error('Directory not empty')
            delete folders[path]
            return null
          }
          if (change.kind === 'save') {
            saveAttempts.push(path)
            if (locked.has(path)) throw path + ': Access is denied. (os error 5)'
          }
          if (change.kind === 'moveDirectory') {
            const oldParts = path.split('/')
            const newParts = change.destination.split('/')
            const steps = []
            if (oldParts.length !== newParts.length) steps.push([path, change.destination])
            else {
              for (let index = oldParts.length - 1; index >= 0; index--) {
                if (oldParts[index] === newParts[index]) continue
                const parent = oldParts.slice(0, index)
                steps.push([
                  oldParts.slice(0, index + 1).join('/'),
                  [...parent, newParts[index]].join('/'),
                ])
              }
            }
            const ancestor = steps.at(-1)![0]
            if (folders[ancestor]?.revision !== change.revision) throw Error('File changed on disk')
            const target = steps.at(-1)![1]
            if (change.merge) {
              if (folders[target]?.revision !== change.merge.visible) throw Error('File changed on disk')
              for (const source of Object.keys(notes)) {
                if (
                  source.startsWith(ancestor + '/') &&
                  Object.hasOwn(notes, target + source.slice(ancestor.length))
                )
                  throw Error('Already exists: ' + source)
              }
            } else if (steps.some(([, to]) => folders[to])) throw Error('Already exists')
            for (const [from, to] of steps) {
              for (const entries of [folders, notes]) {
                for (const source of Object.keys(entries)) {
                  if (source !== from && !source.startsWith(from + '/')) continue
                  entries[to + source.slice(from.length)] ??= entries[source]
                  delete entries[source]
                }
              }
            }
            return null
          }
          if (change.kind === 'createFolder') {
            const parent = path.split('/').slice(0, -1).join('/')
            if (parent && !Object.hasOwn(folders, parent)) throw Error('Missing parent')
            if (Object.hasOwn(folders, path)) throw Error('Already exists')
            folders[path] = { notes: 0, others: 0, folders: 0, revision: path }
            return null
          }
          if (change.kind === 'create' && notes[path] !== undefined) throw Error('Collision')
          if (['save', 'delete'].includes(change.kind) && change.before !== notes[path])
            throw Error('File changed on disk')
          if (change.kind === 'move') {
            notes[change.destination] = notes[path]
            delete notes[path]
          }
          if (change.kind === 'create' || change.kind === 'save')
            notes[path] = change.after ?? change.text
          if (change.kind === 'delete') delete notes[path]
          return info
        case 'permission':
          permitted = root
          permittedProvider = parameters.chat
          permittedServers = parameters.servers
          cancel?.()
          return
        case 'tool_result':
          sessionStorage.setItem(parameters.callId, JSON.stringify(parameters.result))
          return
        case 'forget_mcp':
          sessionStorage.setItem('forgotten', JSON.stringify(parameters))
          return sessionStorage.getItem('revokeWarning')
        case 'connect_mcp':
        case 'provider':
          if (action === 'login' && sessionStorage.getItem('download')) {
            await parameters.tools.onmessage({ kind: 'clientDownload', megabytes: 42 })
          }
          if (sessionStorage.getItem('pause') === (command === 'connect_mcp' ? 'connect' : action))
            return new Promise((resolve, reject) => {
              cancel = () => {
                const answer = action === 'translate' ? '{"translation":"Late reply"}' : 'Late reply'
                if (sessionStorage.getItem('lateReply')) resolve({ answer, calls: [] })
                else reject(Error('Codex stopped'))
              }
            })
          const account = parameters.provider?.toLowerCase()
          if (account === 'ollama') sessionStorage.setItem('ollamaUrl', parameters.ollamaUrl)
          if (action === 'account') {
            const error = sessionStorage.getItem(account + 'AccountError')
            if (error) throw error
          }
          if (action === 'login' || action === 'account') {
            if (parameters.provider === 'Ollama') return parameters.ollamaUrl
            if (parameters.provider === 'Claude') return 'reader@example.org · Team · Notes'
            return parameters.provider === 'Mistral' ? 'cloud@example.org' : 'test@example.org'
          }
          if (action === 'models') {
            const requested = JSON.parse(sessionStorage.getItem('modelProviders') ?? '[]')
            sessionStorage.setItem('modelProviders', JSON.stringify([...requested, parameters.provider]))
            const error = sessionStorage.getItem(account + 'ModelsError')
            if (error) throw error
            const catalog = sessionStorage.getItem(account + 'Models')
            if (catalog) return JSON.parse(catalog)
            if (parameters.provider === 'Ollama') {
              return [
                { id: 'draft:3b', tools: false, vision: false },
                { id: 'library:7b', tools: true, vision: true },
              ]
            }
            if (parameters.provider === 'Claude') {
              return [
                { id: 'sonnet', name: 'Claude Sonnet', default: false, vision: true },
                { id: 'haiku', name: 'Claude Haiku', default: true, vision: true },
              ]
            }
            if (parameters.provider === 'Mistral') {
              return [
                { id: 'mistral-small-latest', default: true, vision: true },
                { id: 'workspace-model', default: false, vision: false },
              ]
            }
            if (sessionStorage.getItem('modelsFail')) throw Error('Unavailable')
            return [
              { id: 'main', name: 'Main', default: true, efforts: ['low', 'high'], fallback: 'low' },
              {
                id: 'other',
                name: 'Alternative',
                default: false,
                efforts: ['medium', 'high'],
                fallback: 'medium',
              },
            ]
          }
          if (command === 'connect_mcp') {
            if (!root || root !== permitted) throw Error('Invalid scope')
            if (parameters.url === 'stdio:empty') throw 'No tools marked read-only'
            sessionStorage.setItem('connectedMcp', JSON.stringify(parameters))
            return parameters.url === 'https://example.org/mcp'
          }
          if (action === 'ask' || action === 'proofread' || action === 'translate') {
            const { root, prompt, selection } = parameters.question
            const servers: string[] = parameters.question.servers.map(
              (server: { url: string }) => server.url,
            )
            if (!root || root !== permitted || servers.some((url) => !permittedServers.includes(url)))
              throw Error('Invalid scope')
            if (!permittedProvider || parameters.provider !== permittedProvider)
              throw Error('Provider mismatch')
            sessionStorage.setItem('provider', parameters.provider)
            sessionStorage.setItem('selection', JSON.stringify(selection ?? null))
            sessionStorage.setItem('prompt', JSON.stringify(prompt))
            sessionStorage.setItem('selectedServers', JSON.stringify(servers))
            const error = sessionStorage.getItem(account + 'ChatError')
            if (error) throw error
            const calls = JSON.parse(sessionStorage.getItem('toolCalls') ?? '[]')
            for (const call of calls) await parameters.tools.onmessage(call)
            const receipts = JSON.parse(sessionStorage.getItem('mcpResults') ?? '[]')
            return {
              answer: sessionStorage.getItem('testAnswer') ?? 'A test response',
              calls: receipts.filter((call: { url: string }) => servers.includes(call.url)),
            }
          }
          return ''
        case 'recover':
          sessionStorage.setItem('recovered', text)
          return 'draft.md'
        case 'clipboard_files':
          return sessionStorage.getItem('nativePaste') ? 42 : null
        case 'paste_files': {
          if (parameters.selection !== 42 || parameters.note !== 'A.md') throw Error('Invalid paste')
          if (sessionStorage.getItem('holdPaste')) {
            await new Promise((resolve) =>
              window.addEventListener('resume-paste', resolve, { once: true }),
            )
          }
          const pasted = sessionStorage.getItem('nativePaste')
          if (!pasted) return []
          if (pasted === 'error') return [{ Err: 'Disk full' }]
          const attachments = snapshot(root).attachments
          sessionStorage.setItem('attachmentFiles', JSON.stringify({ ...attachments, [pasted]: info }))
          return [{ Ok: { path: pasted, retained: !!sessionStorage.getItem('retainedPaste') } }]
        }
        case 'paste_attachment': {
          const headers = options!.headers
          if (decodeURIComponent(headers.root) !== '/Notes') throw Error('Library changed')
          const path = 'Attachments/' + decodeURIComponent(headers.name)
          const attachments = JSON.parse(sessionStorage.getItem('attachmentFiles') ?? '{}')
          sessionStorage.setItem('attachmentFiles', JSON.stringify({ ...attachments, [path]: info }))
          sessionStorage.setItem('testFile', path)
          sessionStorage.setItem('testData', new TextDecoder().decode(parameters))
          return path
        }
        case 'attachment':
          if (sessionStorage.getItem('holdImage')) {
            await new Promise((resolve) =>
              window.addEventListener('resume-image', resolve, { once: true }),
            )
          }
          if (path === sessionStorage.getItem('testFile'))
            return Uint8Array.from(sessionStorage.getItem('testData')!, (character) =>
              character.charCodeAt(0),
            ).buffer
          return new TextEncoder().encode('<html>literal</html>')
        default:
          throw Error(command)
      }
    }
    Object.assign(window, {
      isTauri: !!sessionStorage.getItem('nativeWindow'),
      __TAURI_INTERNALS__: {
        invoke,
        transformCallback: (callback: unknown) => callback,
        metadata: {
          currentWindow: {
            label: sessionStorage.getItem('nativeWindow') === 'splash' ? 'splash' : 'main',
          },
        },
      },
      locked,
      saveAttempts,
      notifyLibraryChange: () => listeners['library-change']({}),
      notifyFileDrop: (payload: object) => listeners['attachment-drop']({ payload }),
      libraries,
      folders,
    })
  })
  await page.goto('/')
  await expect(page.locator('.noteTitle')).toHaveText('A')
})

test('the fixed splash waits for artwork and signals readiness after two seconds', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('nativeWindow', 'splash'))
  await page.setViewportSize({ width: 1152, height: 648 })
  let releaseImage!: () => void
  const imageReady = new Promise<void>((resolve) => (releaseImage = resolve))
  await page.route('**/*splash.webp', async (route) => {
    await imageReady
    await route.continue()
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('#splash img')).toHaveJSProperty('complete', false)
  expect(await page.evaluate(() => performance.getEntriesByName('window-shown'))).toHaveLength(0)
  releaseImage()
  await page.waitForFunction(() => performance.getEntriesByName('window-shown').length)
  await expect(page.locator('#splash img')).toHaveJSProperty('naturalWidth', 1920)
  await expect(page.locator('#splash img')).toHaveJSProperty('naturalHeight', 1080)
  await expect(page.locator('[data-tauri-drag-region]')).toHaveCount(0)
  await page.waitForFunction(() => performance.getEntriesByName('window-ready').length)
  expect(
    await page.evaluate(() => performance.measure('visible', 'window-shown', 'window-ready').duration),
  ).toBeGreaterThanOrEqual(2000)
  expect(await page.evaluate(() => performance.getEntriesByName('scan-started'))).toHaveLength(0)
  await expect(page.locator('#splash')).toBeVisible()
})

test('the desk waits for the first scan and opens libraries without name notices', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativeWindow', 'yes')
    sessionStorage.setItem('holdScan', 'yes')
  })
  await page.reload()
  await page.waitForFunction(() => performance.getEntriesByName('scan-started').length)
  expect(await page.evaluate(() => performance.getEntriesByName('window-ready'))).toHaveLength(0)
  await expect(page.locator('#splash')).toHaveCount(0)
  await page.evaluate(() => {
    sessionStorage.removeItem('holdScan')
    window.dispatchEvent(new Event('resume-scan'))
  })
  await page.waitForFunction(() => performance.getEntriesByName('window-ready').length)
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(page.locator('#notice')).toBeEmpty()
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await expect(page.locator('#notice')).toBeEmpty()
})

test('the 4K illustration fills the entire 16:9 splash on a large display', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('nativeWindow', 'splash'))
  await page.setViewportSize({ width: 2304, height: 1296 })
  await page.reload()
  await page.waitForFunction(() => performance.getEntriesByName('window-shown').length)
  const splash = page.locator('#splash')
  const artwork = splash.locator('img')
  await expect(artwork).toHaveJSProperty('naturalWidth', 3840)
  await expect(artwork).toHaveJSProperty('naturalHeight', 2160)
  expect(await splash.boundingBox()).toEqual({ x: 0, y: 0, width: 2304, height: 1296 })
  expect(await artwork.boundingBox()).toEqual(await splash.boundingBox())
})

test('missing artwork falls back to the app name and still reveals startup errors', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.clear()
    sessionStorage.setItem('nativeWindow', 'splash')
    sessionStorage.setItem('failWrite', 'settings')
  })
  await page.route('**/*splash.webp', (route) => route.abort())
  await page.reload()
  await page.waitForFunction(() => performance.getEntriesByName('window-shown').length)
  await expect(page.locator('#splash')).toHaveText('Notolith')
  await page.waitForFunction(() => performance.getEntriesByName('window-ready').length)
  await page.evaluate(() => sessionStorage.setItem('nativeWindow', 'yes'))
  await page.reload()
  await page.waitForFunction(() => performance.getEntriesByName('window-ready').length)
  await expect(page.getByRole('alert')).toContainText('Disk full')
  await expect(page.locator('#splash')).toHaveCount(0)
})

test('dialog titles and backdrops are window drag regions while popup menus dismiss outside', async ({
  page,
}) => {
  await pressShortcut(page, 'search')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAttribute('data-tauri-drag-region', 'true')
  await expect(dialog.locator('.line')).toHaveAttribute('data-tauri-drag-region', 'deep')
  expect(await dialog.evaluate((element) => document.elementFromPoint(20, 20) === element)).toBe(true)
  await page.mouse.click(20, 20)
  await dialog.getByRole('searchbox').fill('Agenda')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  await pressShortcut(page, 'settings')
  await expect(page.locator('#prefMenu h2')).toHaveAttribute('data-tauri-drag-region', 'true')
  await expect(page.locator('#prefBar')).toHaveAttribute('data-tauri-drag-region', 'deep')
  await page.keyboard.press('Escape')

  await page.locator('nav [data-tag="Strategy"]').click({ button: 'right' })
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(dialog).not.toHaveAttribute('data-tauri-drag-region')
  await dialog.click({ position: { x: 20, y: 20 } })
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('interrupted saves are reviewed before replaying drafts, including after restart', async ({
  page,
}) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativeWindow', 'yes')
    const target = {
      root: '/Notes',
      path: 'A.md',
      original: 'hash',
      current: 'partial',
      diskPreview: 'Partial text',
      preview: 'Original',
    }
    sessionStorage.setItem('interrupted', JSON.stringify([{ name: 'Notolith-save-abc.md', target }]))
    sessionStorage.setItem(
      'drafts',
      JSON.stringify({
        revision: '2',
        value: { '/Notes': { 'A.md': { base: 'Original', text: 'My draft' } } },
      }),
    )
  })
  await page.reload()
  const review = page.getByRole('dialog', { name: 'Interrupted saves' })
  await page.waitForFunction(() => performance.getEntriesByName('window-ready').length)
  await expect(review).toContainText('A.md')
  await expect(page.locator('#splash')).toHaveCount(0)
  await expect(review).toContainText('Original')
  await expect(review).toContainText('Partial text')
  await expect(review.getByText('Later')).toBeFocused()
  await review.getByText('Reveal recovery copy').click()
  expect(await page.evaluate(() => sessionStorage.getItem('revealed'))).toBe('Notolith-save-abc.md')
  await review.getByText('Restore note').click()
  await expect(page.getByText('Use version on disk')).toBeVisible()
  await expect(page.locator('#splash')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['A.md'])).toBe('Original')
  expect(await page.evaluate(() => (window as any).saveAttempts)).toEqual([])
  await page.getByText('Use version on disk').click()
  await expect(page.locator('.cm-content').first()).toContainText('Original')
  expect(await page.evaluate(() => sessionStorage.getItem('recovered'))).toBe('My draft')
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(review).toHaveCount(0)
})

test('interrupted saves can be deferred, rechecked, restored or archived independently', async ({
  page,
}) => {
  await page.evaluate(() => {
    const target = {
      root: '/Other',
      path: 'Private.md',
      original: 'hash',
      current: null,
      preview: 'Recovered',
    }
    sessionStorage.setItem(
      'interrupted',
      JSON.stringify([
        { name: 'Notolith-save-1.md', target },
        {
          name: 'Notolith-save-2.md',
          target: {
            ...target,
            root: '/Notes',
            path: 'Z.md',
            current: 'saved',
            diskPreview: 'Last page.',
          },
        },
      ]),
    )
  })
  await page.reload()
  const review = page.getByRole('dialog', { name: 'Interrupted saves' })
  await expect(review).toContainText('Private.md')
  await expect(review).toContainText('Missing file')
  await page.keyboard.press('Escape')
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.reload()
  await expect(review.getByText('Restore note')).toHaveCount(2)
  await page.evaluate(() => sessionStorage.setItem('failRecovery', 'yes'))
  await review.getByText('Restore note').first().click()
  await expect(review.getByRole('alert')).toContainText('File changed on disk')
  await page.evaluate(() => sessionStorage.removeItem('failRecovery'))
  await review.getByText('Retry').click()
  await review.getByText('Restore note').first().click()
  await expect(review.getByText('Private.md')).toHaveCount(0)
  await review.getByText('Archive copy').click()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  expect(await page.evaluate(() => (window as any).libraries['/Other']['Private.md'])).toBe('Recovered')
  expect(await page.evaluate(() => sessionStorage.getItem('interrupted'))).toBe('[]')
})

async function createFolder(parent: Locator, name: string) {
  const page = parent.page()
  await parent.click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: /Add tag/ })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Add folder' }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
}

test('folders can be created at the root and inside physical folders only', async ({ page }) => {
  await page.locator('nav [data-tag="Strategy"]').click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: /Add note/ })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /Add folder|Add tag/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await createFolder(page.locator('[data-section="all"]'), 'KB')
  const folder = page.locator('nav [data-tag="KB"]')
  await expect(folder).toHaveAccessibleName('Folder KB')
  await expect(folder).toBeFocused()
  await pressShortcut(page, 'add')
  await expect(page.getByRole('combobox', { name: 'Folder' })).toHaveValue('KB')
  await page.keyboard.press('Escape')
  await createFolder(page.locator('nav [data-tag="Team Work"]'), 'Other')
  await expect(page.locator('nav [data-tag="Team Work/Other"]')).toHaveAccessibleName(
    'Folder Team Work/Other',
  )
})

test('standalone tags in old settings never appear or persist after a save', async ({ page }) => {
  await page.evaluate(() => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.preferences['/Notes'].savedTags = ['Unused']
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.reload()
  await expect(page.locator('nav [data-tag="Strategy"]')).toBeVisible()
  await expect(page.locator('nav [data-tag="Unused"]')).toHaveCount(0)
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  expect(
    await page.evaluate(
      () => JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes'],
    ),
  ).not.toHaveProperty('savedTags')
})

async function expectDialogTitle(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name, exact: true })
  await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible()
}

test('note and manual tag menus and dialogs name the item being renamed', async ({ page }) => {
  const renameNote = page.getByRole('menuitem', { name: /^Rename note…\s+F2$/ })
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await renameNote.click()
  await expectDialogTitle(page, 'Rename note')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Z')
  await page.keyboard.press('Escape')
  await page.locator('.noteTitle').click({ button: 'right' })
  await expect(renameNote).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: /^Rename tag…\s+F2$/ }).click()
  await expectDialogTitle(page, 'Rename tag')
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Strategy')
})

test('context menus keep long titles in a compact centered bar', async ({ page }) => {
  const title = 'A long note title '.repeat(6).trim()
  await page.locator('.noteTitle').click()
  await page.locator('.titleField').fill(title)
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText(title)
  const menu = page.getByRole('menu')
  const bar = menu.locator('> strong')
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.locator('.noteTitle').click({ button: 'right' })
    await expect(bar).toHaveText(title)
    await expect(bar).toHaveCSS('text-align', 'center')
    await expect(bar).toHaveCSS('font-weight', '400')
    await expect(bar).toHaveCSS('text-overflow', 'ellipsis')
    const bounds = (await bar.boundingBox())!
    expect(bounds.height).toBeLessThanOrEqual(22)
    expect(bounds.y - (await menu.boundingBox())!.y).toBeLessThanOrEqual(2)
    await menu.locator('[data-action="copy"]').click()
    await expect(bar).toHaveText(title)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  }
})

test('pointer menus wait for arrow navigation and reopen on the new target', async ({ page }) => {
  const menu = page.getByRole('menu')
  const items = page.getByRole('menuitem')
  const other = (await page.locator('nav [data-path="Z.md"]').boundingBox())!
  const x = Math.floor(other.x + 20)
  const y = Math.floor(other.y + other.height / 2)
  await page.locator('.noteTitle').click({ button: 'right' })
  await expect(menu).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(items.first()).toBeFocused()
  await menu.locator('[data-action="copy"]').click()
  await expect(menu).toBeFocused()
  await page.evaluate(() => {
    document.addEventListener(
      'contextmenu',
      (event) => {
        document.body.toggleAttribute('data-prevented', event.defaultPrevented)
      },
      { once: true },
    )
  })
  await page.mouse.click(x, y, { button: 'right' })
  await expect(page.locator('body')).toHaveAttribute('data-prevented', '')
  await expect(menu.locator('> strong')).toHaveText('Z')
  await expect(menu).toBeFocused()
  expect((await menu.boundingBox())!.x).toBe(x)
  await page.keyboard.press('ArrowUp')
  await expect(items.last()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(page.locator('nav [data-path="Z.md"]')).toBeFocused()
})

test('a note context menu adds a tag to that note until the last use is removed', async ({ page }) => {
  const strategy = page.locator('nav [data-tag="Strategy"]')
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Add tag/ }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await page.getByRole('textbox', { name: 'Add tag' }).fill('Strategy')
  await expect(page.locator('#tagChoices').getByRole('option').first()).toHaveCSS('padding', '8px 10px')
  await page.keyboard.press('Enter')
  await expect(strategy.locator('.count')).toHaveText('2')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Z.md']))
    .toContain('Strategy')
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: 'Remove tag', exact: true }).click()
  await expect(strategy.locator('.count')).toHaveText('1')
  await strategy.click()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: 'Remove tag', exact: true }).click()
  await expect(strategy).toHaveCount(0)
  await page.locator('.addTag').click()
  await expect(page.locator('#tagChoices')).not.toContainText('Strategy')
  await expect
    .poll(() => page.evaluate(() => Object.values((window as any).libraries['/Notes']).join('')))
    .not.toContain('Strategy')
})

test('removing the last nested tag leaves its physical parent folder intact', async ({ page }) => {
  await createFolder(page.locator('[data-section="all"]'), 'KB')
  await expect(page.locator('nav [data-tag="KB"]')).toBeFocused()
  await pressShortcut(page, 'add')
  await expect(page.getByRole('combobox', { name: 'Folder' })).toHaveValue('KB')
  await page.getByLabel('Title').fill('Getting started')
  await page.getByLabel('Tags', { exact: true }).focus()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  await input.fill('KB/Guides')
  await input.press('Enter')
  await expect(page.locator('#noteForm .tagChip')).toHaveText('KB/Guides')
  await page.getByRole('button', { name: 'Create note' }).click()
  const guides = page.locator('nav [data-tag="KB/Guides"]')
  await expect(guides.locator('.count')).toHaveText('1')
  await page.locator('.tagChip[data-tag="KB/Guides"]').click()
  await page.getByRole('menuitem', { name: 'Remove tag', exact: true }).click()
  await expect(guides).toHaveCount(0)
  await expect(page.locator('nav [data-tag="KB"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.tagChip')).toHaveText('KB')
})

test('folder creation uses the selected parent and rejects invalid or duplicate names', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('duplicateFolder', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Team Work"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Add folder' }).click()
  const input = page.getByLabel('Name', { exact: true })
  for (const value of ['../Other', '.hidden', '  ']) {
    await input.fill(value)
    await input.press('Enter')
    await expect(page.locator('#noteForm [role="alert"]')).toContainText('Invalid')
  }
  await input.fill('Library')
  await input.press('Enter')
  await expect(page.locator('nav [data-tag="Team Work/Library"]')).toHaveAccessibleName(
    'Folder Team Work/Library',
  )
  await createFolder(page.locator('[data-section="all"]'), 'teamwork')
  await expect(page.locator('#noteForm [role="alert"]')).toContainText('Already exists')
})

test('the current folder prefills a child path and leaves compact siblings distinct', async ({
  page,
}) => {
  await createFolder(page.locator('[data-section="all"]'), 'TeamWork')
  const spaced = page.locator('nav [data-tag="Team Work"]')
  await spaced.click()
  await expect(page.locator('#heading')).toHaveText('Team Work')
  await page.locator('.addTag').click()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  const choices = page.locator('#tagChoices')
  await expect(choices.getByRole('option', { name: 'TeamWork', exact: true })).toBeVisible()
  await choices.getByRole('option', { name: 'Team Work/', exact: true }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('Team Work/')
  await expect(page.locator('.tagChip')).toHaveText('Team Work')
  await input.pressSequentially('Knowledge Base')
  await expect(choices).toContainText('Team Work/Knowledge Base')
  await input.press('Enter')
  await expect(page.locator('nav [data-tag="Team Work/Knowledge Base"]')).toBeVisible()
  await expect(page.locator('nav [data-tag="TeamWork"] .count')).toHaveText('0')
  await expect(page.locator('.tagChip')).toHaveText(['Team Work', 'Team Work/Knowledge Base'])
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Team Work/Plan.md']))
    .toContain('Team Work/Knowledge Base')
})

test('an assigned tag prefills with the keyboard and can be cancelled or extended', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Add tag' })
  await page.locator('.addTag').click()
  await input.fill('strat')
  await input.press('ArrowDown')
  await expect(page.locator('#tagChoices [aria-selected="true"]')).toHaveText('Strategy/')
  await input.press('Enter')
  await expect(input).toHaveValue('Strategy/')
  await input.press('Escape')
  await expect(page.locator('.tagChip')).toHaveText('Strategy')
  await page.locator('.addTag').click()
  await page.getByRole('option', { name: 'Strategy/', exact: true }).click()
  await input.pressSequentially('Research Notes')
  await input.press('Enter')
  await expect(page.locator('.tagChip')).toHaveText(['Strategy', 'Strategy/Research Notes'])
  await page.locator('.addTag').click()
  await page.getByRole('option', { name: 'Strategy/Research Notes/', exact: true }).click()
  await expect(input).toHaveValue('Strategy/Research Notes/')
  await expect(input).toBeFocused()
})

test('Tab completes a highlighted tag or folder without assigning the parent', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('nestedBranches', 'yes'))
  await page.reload()
  await page.locator('.addTag').click()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  await input.fill('strat')
  await input.press('ArrowDown')
  await input.press('Tab')
  await expect(input).toHaveValue('Strategy/')
  await input.press('ArrowDown')
  await input.press('Tab')
  await expect(input).toHaveValue('Strategy/Research/')
  await expect(input).toBeFocused()
  await expect(page.locator('.tagChip')).toHaveText('Strategy')
  await input.pressSequentially('Notes')
  await input.press('Enter')
  await expect(page.locator('.tagChip')).toHaveText(['Strategy', 'Strategy/Research/Notes'])

  await page.locator('.addTag').click()
  await input.fill('team')
  await input.press('ArrowDown')
  await input.press('ArrowDown')
  await expect(page.locator('#tagChoices [aria-selected="true"]')).toHaveText('Team Work/Alpha')
  await input.press('Tab')
  await expect(input).toHaveValue('Team Work/Alpha/')
  await input.pressSequentially('Meeting Notes')
  await input.press('Enter')
  await expect(page.locator('.tagChip')).toHaveText([
    'Strategy',
    'Strategy/Research/Notes',
    'Team Work/Alpha/Meeting Notes',
  ])
})

test('Add note uses Tab to complete the first match and Enter to assign a suggestion', async ({
  page,
}) => {
  await pressShortcut(page, 'add')
  await page.getByLabel('Title').fill('Report')
  await page.getByLabel('Tags', { exact: true }).focus()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  await input.fill('strat')
  await input.press('ArrowDown')
  await input.press('Enter')
  await expect(page.locator('#noteForm .tagChip')).toHaveText('Strategy')
  await input.fill('team')
  await input.press('Tab')
  await expect(input).toHaveValue('Team Work/')
  await expect(input).toBeFocused()
  await input.press('Tab')
  await expect(input).toHaveCount(0)
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Report')
  await expect(page.locator('.tagChip')).toHaveText('Strategy')
})

test('Add note floats tag choices without moving or resizing the dialog', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('emptyParents', 'yes'))
  await page.reload()
  await pressShortcut(page, 'add')
  const dialog = page.getByRole('dialog')
  const before = await dialog.boundingBox()
  const field = page.getByLabel('Tags', { exact: true })
  const initial = await field.boundingBox()
  await field.focus()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  const choices = dialog.getByRole('listbox')
  await expect(choices).toBeVisible()
  await expect(choices).toHaveCSS('position', 'fixed')
  expect(await dialog.boundingBox()).toEqual(before)
  expect(await input.boundingBox()).toEqual(initial)
  const popup = await choices.boundingBox()
  expect(popup!.x).toBeCloseTo(initial!.x, 0)
  expect(popup!.y).toBeCloseTo(initial!.y + initial!.height + 4, 0)
  expect(popup!.y + popup!.height).toBeGreaterThan(before!.y + before!.height)
  await input.fill('strat')
  expect(await dialog.boundingBox()).toEqual(before)
  await choices.getByRole('option', { name: 'Strategy', exact: true }).click()
  await expect(dialog.locator('.tagChip')).toHaveText('Strategy')
  await expect(choices.getByRole('option', { name: 'Strategy/', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 480, height: 390 })
  const resized = await input.boundingBox()
  await expect
    .poll(() => choices.evaluate((menu) => menu.getBoundingClientRect().bottom))
    .toBeCloseTo(resized!.y - 4, 0)
  expect((await choices.boundingBox())!.y).toBeGreaterThanOrEqual(0)
  await input.press('Escape')
  await expect(choices).toHaveCount(0)
  await expect(dialog).toBeVisible()
})

test('Add note reserves three tag rows before growing', async ({ page }) => {
  await pressShortcut(page, 'add')
  const dialog = page.getByRole('dialog')
  const create = page.getByRole('button', { name: 'Create note' })
  const before = await dialog.boundingBox()
  const button = await create.boundingBox()
  expect(before!.width).toBeGreaterThan(530)
  await page.getByLabel('Tags', { exact: true }).focus()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  const rows = []
  for (let index = 0; index < 3; index++) {
    await input.fill('Project documentation for sales and marketing ' + index)
    await input.press('Enter')
    rows.push((await dialog.locator('.tagChip').nth(index).boundingBox())!.y)
    expect(await dialog.boundingBox()).toEqual(before)
    expect(await create.boundingBox()).toEqual(button)
  }
  expect(new Set(rows).size).toBe(3)
  await input.fill('Project documentation for sales and marketing 3')
  await input.press('Enter')
  expect((await dialog.boundingBox())!.height).toBeGreaterThan(before!.height)
})

test('the new note form offers both its folder and pending tags as prefixes', async ({ page }) => {
  await page.locator('nav [data-tag="Team Work"]').click()
  await pressShortcut(page, 'add')
  await page.getByLabel('Title').fill('Meeting')
  await page.getByLabel('Tags', { exact: true }).focus()
  const input = page.getByRole('textbox', { name: 'Add tag' })
  await page.getByRole('option', { name: 'Team Work/', exact: true }).click()
  await input.pressSequentially('Sales & Marketing')
  await input.press('Enter')
  await page.getByRole('option', { name: 'Team Work/Sales & Marketing/', exact: true }).click()
  await expect(page.locator('#noteForm .tagChip')).toHaveText('Team Work/Sales & Marketing')
  await input.pressSequentially('Next Steps')
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.tagChip')).toHaveText([
    'Team Work',
    'Team Work/Sales & Marketing',
    'Team Work/Sales & Marketing/Next Steps',
  ])
  const saved = await page.evaluate(() => (window as any).libraries['/Notes']['Team Work/Meeting.md'])
  expect(saved).toBe(
    '---\ntags:\n  - Team Work/Sales & Marketing\n  - Team Work/Sales & Marketing/Next Steps\n---\n\n',
  )
})

test('creating a note and renaming its nested tag preserve spaces', async ({ page }) => {
  await pressShortcut(page, 'add')
  await page.getByLabel('Title').fill('Guide')
  await page.getByLabel('Tags', { exact: true }).focus()
  await page.getByRole('textbox', { name: 'Add tag' }).fill('Team Work/Knowledge Base')
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.tagChip')).toHaveText('Team Work/Knowledge Base')
  await page.locator('nav [data-tag="Team Work"]').click()
  const branch = page.locator('nav [data-tag="Team Work/Knowledge Base"]')
  await branch.click()
  await branch.click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Rename tag…\s+F2$/ }).click()
  const input = page.getByLabel('Name', { exact: true })
  await expect(input).toHaveValue('Team Work/Knowledge Base')
  await input.fill('Team Work/KB')
  await input.press('Enter')
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', 'Team Work/KB')
  await expect(page.locator('.tagChip')).toHaveText('Team Work/KB')
  await pressShortcut(page, 'add')
  await expect(page.locator('#noteForm .tagChip')).toHaveText('Team Work/KB')
})

test('folder rename updates inside and outside tags together with links', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('folderRename', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Sales & Marketing"]').click()
  await page.locator('nav [data-tag="Sales & Marketing/Knowledge Base/Test"]').click()
  await page.locator('nav [data-tag="Sales & Marketing/Knowledge Base"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Rename folder…\s+F2$/ }).click()
  const input = page.getByLabel('Name', { exact: true })
  await expect(input).toHaveValue('Sales & Marketing/Knowledge Base')
  await input.fill('Sales & Marketing/KB')
  await expect(page.locator('#noteForm')).toContainText('2 notes')
  await input.press('Enter')
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute(
    'data-tag',
    'Sales & Marketing/KB/Test',
  )
  await expect(page.locator('.noteTitle')).toHaveText('A')
  const library = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(library['A.md']).toContain('Sales & Marketing/KB/Test')
  expect(library['A.md']).toContain('Keep')
  expect(library['A.md']).toContain('[Guide](Sales%20&%20Marketing/KB/Guide.md#Help)')
  expect(library['Sales & Marketing/KB/Guide.md']).toContain('Sales & Marketing/KB/Intro')
  expect(library['Sales & Marketing/Knowledge Base/Guide.md']).toBeUndefined()
})

test('renaming a parent and child together moves every affected note and updates references', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('ancestorRename', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Research & Development"]').click()
  await page.locator('nav [data-tag="Research & Development/Knowledge Base"]').click({ button: 'right' })
  await page.locator('[data-action="rename"]').click()
  const input = page.getByLabel('Name', { exact: true })
  await input.fill('Team Work/KB')
  await input.press('Enter')
  await expect(page.getByRole('heading', { name: 'Merge folders?' })).toBeVisible()
  await expect(page.locator('#noteForm')).toContainText('Research & Development → Team Work')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expectDialogTitle(page, 'Rename folder')
  await expect(input).toHaveValue('Team Work/KB')
  await input.fill('R&D/KB')
  await expect(page.locator('#noteForm')).toContainText('Research & Development → R&D')
  await expect(page.locator('#noteForm')).toContainText('4 notes')
  await input.press('Enter')
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', 'R&D')
  await expect(page.locator('nav [data-tag="Research & Development"]')).toHaveCount(0)
  await expect(page.locator('nav [data-tag="R&D/KB"]')).toBeVisible()
  const library = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(Object.keys(library).some((path) => path.startsWith('Research & Development/'))).toBe(false)
  expect(library['R&D/Overview.md']).toContain('R&D/Planning')
  expect(library['R&D/Overview.md']).toContain('[Guide](KB/Guide.md#Help)')
  expect(library['R&D/Lab/Results.md']).toBe('Results')
  expect(library['R&D/KB/Guide.md']).toContain('R&D/KB/Intro')
  expect(library['A.md']).toContain('tags: [R&D, R&D/KB/Test, R&D/Lab/Shared, Keep]')
  expect(library['A.md']).toContain('[Overview](R&D/Overview.md)')
})

test('renaming a nested tag updates its parent, siblings and children across folders', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('nestedTagRename', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Research & Development"]').click()
  await page.locator('nav [data-tag="Research & Development/Lab"]').click()
  await page.locator('nav [data-tag="Research & Development/Knowledge Base"]').click({ button: 'right' })
  await page.locator('[data-action="rename"]').click()
  const input = page.getByLabel('Name', { exact: true })
  await input.fill('R&D/KB')
  await expect(page.locator('#noteForm')).toContainText('Research & Development → R&D')
  await expect(page.locator('#noteForm')).toContainText('3 notes')
  await input.press('Enter')
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', 'R&D/Lab')
  await expect(page.locator('nav [data-tag="Research & Development"]')).toHaveCount(0)
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual({
    'A.md': '---\ntags: [R&D, Research&Development/Other]\n---\nOverview',
    'Team Work/Plan.md': '---\ntags: [R&D/Lab]\n---\nPlan',
    'Z.md': '---\ntags: [R&D/KB, R&D/KB/Guide]\n---\nGuide',
  })
})

test('a nested tag rename asks before merging a parent even when the child name is new', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('mergeTags', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Research"]').click()
  const child = page.locator('nav [data-tag="Research/Knowledge Base"]')
  await child.click()
  await child.click({ button: 'right' })
  await page.locator('[data-action="rename"]').click()
  const input = page.getByLabel('Name', { exact: true })
  await input.fill('r&d/KB')
  await input.press('Enter')
  await expect(page.getByRole('heading', { name: 'Merge tags?' })).toBeVisible()
  await expect(page.locator('#noteForm')).toContainText('Research → R&D')
  await expect(page.locator('#noteForm')).toContainText('Research/Knowledge Base → R&D/KB · 2 notes')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expectDialogTitle(page, 'Rename tag')
  await expect(input).toHaveValue('r&d/KB')
  await expect(child).toBeVisible()
  await input.press('Enter')
  await page.getByRole('button', { name: 'Merge tags', exact: true }).click()
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', 'R&D/KB')
  const library = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(library['A.md']).toContain('tags: [R&D, R&D/KB, R&D/Knowledge Base, Keep]')
  expect(library['Team Work/Plan.md']).toContain('tags: [R&D/Lab]')
})

async function requestTagMerge(page: Page) {
  await page.evaluate(() => sessionStorage.setItem('mergeTags', 'yes'))
  await page.reload()
  const source = page.locator('nav [data-tag="Research"]')
  await source.click()
  await page.locator('nav [data-tag="Research/Knowledge Base"]').click()
  await source.click({ button: 'right' })
  await page.locator('[data-action="rename"]').click()
  const input = page.getByLabel('Name', { exact: true })
  await input.fill('r&d')
  await input.press('Enter')
  await expect(page.getByRole('heading', { name: 'Merge tags?' })).toBeVisible()
}

test('merging tags asks first and combines matching children without duplicate entries', async ({
  page,
}) => {
  await requestTagMerge(page)
  await expect(page.locator('#noteForm')).toContainText('Research → R&D · 2 notes')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  const before = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(before['A.md']).toContain('Research/Knowledge Base')
  await page.getByRole('button', { name: 'Cancel' }).click()
  const input = page.getByLabel('Name', { exact: true })
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('r&d')
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual(before)
  await input.press('Enter')
  await page.getByRole('button', { name: 'Merge tags', exact: true }).click()
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', 'R&D/Knowledge Base')
  await expect(page.locator('nav [data-tag="Research"]')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual({
    ...before,
    'A.md': '---\ntags: [R&D, R&D/Knowledge Base, Keep]\n---\nResearch',
    'Team Work/Plan.md': '---\ntags: [R&D/Lab]\n---\nPlan',
  })
})

test('a tag merge skips and reports a note edited after the preview', async ({ page }) => {
  await requestTagMerge(page)
  await page.evaluate(() => {
    ;(window as any).libraries['/Notes']['Team Work/Plan.md'] = 'External edit'
  })
  await page.getByRole('button', { name: 'Merge tags', exact: true }).click()
  await expect(page.locator('#noteForm [role="alert"]')).toContainText('Skipped Team Work/Plan.md')
  const library = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(library['Team Work/Plan.md']).toBe('External edit')
})

async function requestFolderMerge(page: Page) {
  await page.evaluate(() => {
    sessionStorage.setItem('ancestorRename', 'yes')
    sessionStorage.setItem('mergeFolders', 'yes')
  })
  await page.reload()
  const source = page.locator('nav [data-tag="Research & Development"]')
  await source.click()
  await source.click({ button: 'right' })
  await page.locator('[data-action="rename"]').click()
  const input = page.getByLabel('Name', { exact: true })
  await input.fill('R&D')
  await input.press('Enter')
  await expect(page.getByRole('heading', { name: 'Merge folders?' })).toBeVisible()
}

test('a folder merge requires confirmation and combines notes, tags and links', async ({ page }) => {
  await requestFolderMerge(page)
  await expect(page.locator('#noteForm')).toContainText('Research & Development → R&D')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  const before = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(before['Research & Development/Overview.md']).toBeDefined()
  expect(before['R&D/Overview.md']).toBeUndefined()
  await page.getByRole('button', { name: 'Cancel' }).click()
  const input = page.getByLabel('Name', { exact: true })
  await expect(input).toBeFocused()
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual(before)
  await input.press('Enter')
  await page.getByRole('button', { name: 'Merge folders', exact: true }).click()
  await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', 'R&D')
  await expect(page.locator('nav [data-tag="Research & Development"]')).toHaveCount(0)
  const after = await page.evaluate(() => (window as any).libraries['/Notes'])
  expect(after['R&D/Overview.md']).toContain('R&D/Planning')
  expect(after['R&D/Lab/Previous.md']).toBe('Previous results')
  expect(after['R&D/Lab/Results.md']).toBe('Results')
  expect(after['R&D/Knowledge Base/Guide.md']).toContain('R&D/Knowledge Base/Intro')
  expect(after['A.md']).toContain('[Overview](R&D/Overview.md)')
  expect(after['A.md']).toContain('R&D/Lab/Shared')
})

test('a destination change after confirmation is requested stops the merge', async ({ page }) => {
  await requestFolderMerge(page)
  const before = await page.evaluate(() => {
    ;(window as any).folders['R&D'].revision = 'changed'
    return (window as any).libraries['/Notes']
  })
  await page.getByRole('button', { name: 'Merge folders', exact: true }).click()
  await expect(page.locator('#noteForm [role="alert"]')).toContainText('File changed on disk')
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('R&D')
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual(before)
})

test('a stale folder rename leaves tags and links untouched', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('folderRename', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Sales & Marketing"]').click({ button: 'right' })
  await page.locator('[data-action="rename"]').click()
  const before = await page.evaluate(() => {
    ;(window as any).folders['Sales & Marketing'] = { revision: 'changed' }
    return (window as any).libraries['/Notes']
  })
  await page.getByLabel('Name', { exact: true }).fill('Marketing')
  await page.keyboard.press('Enter')
  await expect(page.locator('#noteForm [role="alert"]')).toContainText('File changed on disk')
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual(before)
})

test('deleting a linked note lists each referring note once and leaves its links intact', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('nativeWindow', 'yes'))
  await page.reload()
  const note = page.locator('nav [data-path="A.md"]')
  const remove = page.getByRole('menuitem', { name: /^Delete note…/ })
  const warning = page.locator('#noteForm')
  const sources = warning.getByRole('listitem')
  await note.click({ button: 'right' })
  await remove.click()
  await expectDialogTitle(page, 'Delete note')
  await expect(warning).toContainText('Deleting this note will break links in these notes.')
  await expect(sources).toHaveText(['Team Work/Plan.md'])
  await expect(warning.getByRole('button', { name: 'Cancel' })).toBeFocused()

  const before = await page.evaluate(() => {
    const desk = window as any
    const notes = desk.libraries['/Notes']
    notes['A.md'] += '\n\n[[A#Decisions]]'
    notes['Archive/Plan.md'] = '[Read](../A.md)'
    notes['Z.md'] = '![[A#Decisions]] [[A|Notes]]'
    notes['Example.md'] = '`[[A]]`'
    desk.notifyLibraryChange()
    return notes
  })
  await expect(sources).toHaveText(['Archive/Plan.md', 'Team Work/Plan.md', 'Z.md'])
  await page.keyboard.press('Escape')
  await expect(warning).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual(before)

  await note.click({ button: 'right' })
  await remove.click()
  await warning.getByRole('button', { name: 'Move to trash' }).click()
  await expect(note).toHaveCount(0)
  delete before['A.md']
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual(before)
})

test('a failed move to trash preserves the selected note and allows retry', async ({ page }) => {
  const note = page.locator('nav [data-path="Z.md"]')
  await page.evaluate(() => (window as any).locked.add('Z.md'))
  await note.click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Delete note/ }).click()
  await expect(page.locator('#noteForm')).not.toContainText('will break links')
  await expect(page.locator('#noteForm').getByRole('listitem')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  const confirm = page.getByRole('button', { name: 'Move to trash' })
  await confirm.click()
  await expect(page.locator('#noteForm [role="alert"]')).toContainText('Trash unavailable')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['Z.md'])).toBe('Last page.')
  await page.evaluate(() => (window as any).locked.clear())
  await confirm.click()
  await expect(page.locator('#noteForm')).toHaveCount(0)
  await expect(note).toHaveCount(0)
  await expect(page.locator('.noteTitle')).toHaveText('A')
})

test('moving a folder to trash previews hidden contents and requires confirmation', async ({ page }) => {
  const folder = page.locator('nav [data-tag="Team Work"]')
  await folder.click({ button: 'right' })
  await page.locator('[data-action="deleteFolder"]').click()
  await expect(page.locator('#noteForm')).toContainText('2 notes · 1 folder · 3 other files')
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('[data-section="all"] .count')).toHaveText('3')
  await folder.click({ button: 'right' })
  await page.locator('[data-action="deleteFolder"]').click()
  await page.getByRole('button', { name: 'Move to trash' }).click()
  await expect(folder).toHaveCount(0)
  await expect(page.locator('[data-section="all"] .count')).toHaveText('2')
})

test('folder deletion lists only notes outside the folder that link into its tree', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativeWindow', 'yes')
    sessionStorage.setItem('nestedBranches', 'yes')
  })
  await page.reload()
  await page.locator('nav [data-tag="Team Work"]').click({ button: 'right' })
  await page.locator('[data-action="deleteFolder"]').click()
  const warning = page.locator('#noteForm')
  const sources = warning.getByRole('listitem')
  await expect(warning).toContainText('Deleting this folder will break links in these notes.')
  await expect(sources).toHaveText(['A.md'])

  await page.evaluate(() => {
    const desk = window as any
    const notes = desk.libraries['/Notes']
    notes['Team Work/Plan.md'] = '[[Brief]]'
    notes['Team Work/Alpha/Brief.md'] = '[[Plan]]'
    notes['A.md'] += '\n\n![[Brief]] [[Plan|Agenda]]'
    notes['Team Work Archive/Review.md'] = '[Read](../Team%20Work/Alpha/Brief.md)'
    notes['Z.md'] = '[[Team Work Archive/Review]]'
    desk.notifyLibraryChange()
  })
  await expect(sources).toHaveText(['A.md', 'Team Work Archive/Review.md'])
  await page.evaluate(() => {
    const desk = window as any
    const notes = desk.libraries['/Notes']
    notes['A.md'] = 'No links'
    notes['Team Work Archive/Review.md'] = 'No links'
    desk.notifyLibraryChange()
  })
  await expect(sources).toHaveCount(0)
  await expect(warning).not.toContainText('will break links')
})

test('an empty folder can still be removed when trash is unavailable', async ({ page }) => {
  const folder = page.locator('nav [data-tag="Empty"]')
  await page.evaluate(() => (window as any).locked.add('Empty'))
  await folder.click({ button: 'right' })
  await page.locator('[data-action="deleteFolder"]').click()
  await expect(folder).toHaveCount(0)
  await expect(page.locator('#noteForm')).toHaveCount(0)
})

test('sidebar lists direct notes and counts descendants for folders and virtual tags', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('nestedBranches', 'yes'))
  await page.reload()
  const titles = page.locator('nav .inlineNotes .treeLabel')
  const all = page.locator('[data-section="all"]')
  await all.click()
  await expect(all.locator('.count')).toHaveText('5')
  await expect(titles).toHaveText(['A', 'Z'])

  const folder = page.locator('nav [data-tag="Team Work"]')
  await folder.click()
  await expect(folder.locator('.count')).toHaveText('3')
  await expect(titles).toHaveText(['Plan', 'Summary'])
  await page.locator('nav [data-tag="Team Work/Alpha"]').click()
  await expect(titles).toHaveText(['Brief'])

  const tag = page.locator('nav [data-tag="Strategy"]')
  await tag.click()
  await expect(tag.locator('.count')).toHaveText('3')
  await expect(titles).toHaveText(['A', 'Summary'])
  await page.locator('nav [data-tag="Strategy/Research"]').click()
  await expect(titles).toHaveText(['Brief'])
})

test('page turns stay within direct matches except in All notes', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('nestedBranches', 'yes'))
  await page.reload()
  const title = page.locator('.noteTitle')
  for (const [branch, first] of [
    ['Team Work', 'Plan'],
    ['Strategy', 'A'],
  ]) {
    await page.locator(`nav [data-tag="${branch}"]`).click()
    await expect(title).toHaveText(first)
    await expect(page.locator('#position')).toHaveText('1 of 2')
    await expect(page.locator('#prev')).toBeDisabled()
    await page.locator('#next').click()
    await expect(title).toHaveText('Summary')
    await expect(page.locator('#next')).toBeDisabled()
    await page.keyboard.press('Alt+ArrowLeft')
    await expect(title).toHaveText(first)
  }
  await page.locator('[data-section="all"]').click()
  await expect(page.locator('#position')).toHaveText('1 of 5')
  await page.locator('#next').click()
  await expect(title).toHaveText('Brief')
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('Brief')
  await expect(page.locator('#position')).toHaveText('2 of 5')
  await page.locator('#next').click()
  await expect(title).toHaveText('Plan')
  await page.locator('.bookmark').click()
  await page.locator('#prev').click()
  await page.locator('#next').click()
  await expect(page.locator('nav [data-section="bookmarks"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('Plan')
  await expect(page.locator('#position')).toHaveText('3 of 5')
})

test('empty parents open the first child in sidebar order until a note or leaf', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('emptyParents', 'yes'))
  await page.reload()
  for (const branch of ['Projects', 'Topics']) {
    await page.locator(`nav [data-tag="${branch}"]`).click()
    await expect(page.locator('#heading')).toHaveText(branch + '/Alpha/Ideas')
    await expect(page.locator('nav [data-tag].on')).toHaveAttribute('data-tag', branch + '/Alpha/Ideas')
    await expect(page.locator('.noteTitle')).toHaveText('Sketch')
    await expect(page.locator('#next')).toBeDisabled()
    await page.locator(`nav [data-tag="${branch}/Beta"]`).click()
    await expect(page.locator('.noteTitle')).toHaveText('Brief')
  }
  await page.locator('nav [data-tag="Empty"]').click()
  await expect(page.locator('#heading')).toHaveText('Empty/Leaf')
  await expect(page.locator('article.empty h1')).toHaveText('No notes')
})

async function dragAcrossText(locator: Locator) {
  await locator.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await locator.boundingBox())!
  const page = locator.page()
  await page.mouse.move(x + 1, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width - 1, y + height / 2, { steps: 10 })
  await page.mouse.up()
  return page.evaluate(() => window.getSelection()?.toString())
}

test('desk controls ignore selection while property values can be copied', async ({ page }) => {
  for (const selector of [
    '#heading',
    '#prev',
    '#next',
    '.reading + .number',
    '#deskCaption',
    '#position',
    '.outline .detailLabel',
    '.fields .detailLabel',
    '.fields dt',
  ]) {
    await expect(page.locator(selector).first()).toHaveCSS('user-select', 'none')
  }
  await expect(page.locator('.cm-content')).toHaveCSS('user-select', 'text')
  await expect(page.locator('.fields dd').last()).toHaveCSS('user-select', 'text')
  const author = page.getByRole('button', { name: 'Maya' })
  expect(await dragAcrossText(author)).toBe('Maya')
  await author.click()
  await expect(page.getByRole('textbox', { name: 'Author' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Author' })).toHaveCSS('user-select', 'text')
})

async function expectSingleSection(group: Locator) {
  await expect(group).toHaveCSS('border-top-width', '1px')
  for (const row of await group.locator(':scope > *').all()) {
    await expect(row).toHaveCSS('border-top-width', '0px')
    await expect(row).toHaveCSS('border-bottom-width', '0px')
  }
}

test('automatic updates download once and Later keeps installation available in Settings', async ({
  page,
}) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativeWindow', 'yes')
    sessionStorage.setItem('available', 'yes')
  })
  await page.reload()
  await page.getByRole('button', { name: 'Later', exact: true }).click()
  await pressShortcut(page, 'settings')
  const updates = page.getByRole('group', { name: 'App updates' })
  await updates.getByRole('button', { name: 'Check for updates' }).click()
  await expect(updates.getByRole('status')).toHaveText('Update ready')
  expect(await page.evaluate(() => sessionStorage.getItem('downloads'))).toBe('1')
  await updates.getByRole('button', { name: 'Install and restart' }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('restarted'))).toBe('yes')
})

test('manual updates work with automation off and reject failed downloads', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativeWindow', 'yes')
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.general.automatic = false
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await pressShortcut(page, 'settings')
  const updates = page.getByRole('group', { name: 'App updates' })
  await expect(updates.getByRole('checkbox')).not.toBeChecked()
  expect(await page.evaluate(() => sessionStorage.getItem('checked'))).toBeNull()
  const check = updates.getByRole('button', { name: 'Check for updates' })
  await page.evaluate(() => sessionStorage.setItem('offline', 'yes'))
  await check.click()
  await expect(updates.getByRole('status')).toHaveText('Update check failed. Retry.')
  await page.evaluate(() => sessionStorage.removeItem('offline'))
  await check.click()
  await expect(updates.getByRole('status')).toHaveText('Up to date')
  await page.evaluate(() => {
    sessionStorage.setItem('available', 'yes')
    sessionStorage.setItem('badSignature', 'yes')
  })
  await check.click()
  await expect(updates.getByRole('status')).toHaveText('Update check failed. Retry.')
  await expect(updates.getByRole('button', { name: 'Install and restart' })).toHaveCount(0)
  await page.evaluate(() => sessionStorage.removeItem('badSignature'))
  await check.click()
  await updates.getByRole('button', { name: 'Install and restart' }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('restarted'))).toBe('yes')
})

test('Settings lets readers select version numbers', async ({ page }) => {
  await page.evaluate(() => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.release = { version: '1.2.3', tag: 'v1.2.3', time: Date.now() }
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await pressShortcut(page, 'settings')
  const updates = page.getByRole('group', { name: 'App updates' })
  await expectSingleSection(updates)
  await expect(updates.getByRole('checkbox', { name: 'Automatic Updates' })).toBeVisible()
  await expect(updates.getByRole('button', { name: 'Check for updates' })).toBeVisible()
  await expect(updates.locator('.detail').filter({ hasText: 'Current version' }).locator('p')).toHaveCSS(
    'user-select',
    'text',
  )
  const release = page.getByRole('button', { name: 'Release notes on GitHub 1.2.3' })
  expect(await dragAcrossText(release)).toBe('1.2.3')
  expect(await page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBeNull()
  await release.press('Enter')
  expect(await page.evaluate(() => sessionStorage.getItem('openedUrl'))).toContain(
    '/releases/tag/v1.2.3',
  )
})

test('the library selector shows focus on its outer border only', async ({ page }) => {
  const switcher = page.locator('aside .line')
  const select = switcher.locator('select')
  await expect(switcher).toHaveCSS('height', '43px')
  const book = switcher.locator('.lucide-book-open')
  await expect(book).toBeVisible()
  await expect(book).toHaveCSS('height', '17px')
  await expect(select).toHaveCSS('appearance', 'none')
  await expect(select).toHaveCSS('border-width', '0px')
  for (const theme of ['modern', 'medieval']) {
    for (const mode of ['light', 'dark']) {
      await page.evaluate(
        ({ theme, mode }) => {
          Object.assign(document.documentElement.dataset, { theme, mode })
        },
        { theme, mode },
      )
      await page.locator('aside .tools button').last().focus()
      const border = await switcher.evaluate((element) => getComputedStyle(element).borderColor)
      await page.keyboard.press('Tab')
      await expect(select).toBeFocused()
      await expect(select).toHaveCSS('outline-style', 'none')
      await expect(switcher).not.toHaveCSS('border-color', border)
    }
  }
})

async function selectTheme(page: Page, theme: string, mode = 'Light', palette?: string) {
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Themes' }).click()
  await page.getByRole('radio', { name: theme }).check()
  await page.getByRole('radio', { name: mode }).check()
  if (palette) await page.getByRole('combobox', { name: 'Color palette' }).selectOption(palette)
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase())
  await expect(page.locator('html')).toHaveAttribute('data-mode', mode.toLowerCase())
}

test('the title stays visible and single-page tags follow the note body', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('largeLibrary', 'yes'))
  await page.reload()
  const divider = page.locator('.readingTitle > h1')
  const reading = page.locator('.reading')
  const tags = page.locator('.tags')
  for (const width of [1280, 720, 800]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.locator('article')).toHaveCount(width > 800 ? 2 : 1)
    await reading.evaluate((element) => element.scrollTo(0, 0))
    if (width <= 800) {
      await expect(tags).not.toBeInViewport()
      await expect(reading.locator('.prose + .tagGroup + .backlinks + .fields')).toHaveCount(1)
      await expect(reading.locator('.detailLabel')).toHaveText(['Tags', 'Backlinks', 'Properties'])
    }
    await expect(divider).toHaveCSS('border-bottom-width', '1px')
    const initial = await divider.boundingBox()
    await reading.evaluate((element) => element.scrollTo(0, 400))
    await expect(reading).toHaveJSProperty('scrollTop', 400)
    if (width <= 800) await tags.scrollIntoViewIfNeeded()
    await expect(tags).toBeInViewport()
    expect(await divider.boundingBox()).toEqual(initial)
  }
})

test('a long wrapped title leaves the divider and editor visible', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 500 })
  const title = 'A long note title '.repeat(12).trim()
  await page.locator('.noteTitle').click()
  await page.locator('.titleField').fill(title)
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText(title)
  await expect(page.locator('.readingTitle > h1')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.cm-content h2')).toBeInViewport()
})

test('note titles and text stay compact in tall and wide windows in both themes', async ({ page }) => {
  const paragraph = page.locator('.rendered p').first()
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.setViewportSize({ width: 1280, height: 1440 })
    await expect(page.locator('article')).toHaveCount(1)
    await expect(page.locator('.reading > .prose')).toHaveCSS('margin-top', '0px')
    const size = await paragraph.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
    expect(size).toBeGreaterThanOrEqual(14)
    expect(size).toBeLessThan(15)
    for (const width of [1721, 2560]) {
      await page.setViewportSize({ width, height: 1440 })
      await expect(paragraph).toHaveCSS('font-size', '15px')
      await expect(paragraph).toHaveCSS('line-height', '22.5px')
      await expect(page.locator('.cm-content')).toHaveCSS('font-size', '15px')
      await expect(page.locator('.noteTitle')).toHaveCSS('font-size', '28px')
      const divider = page.locator('.readingTitle > h1')
      await expect(divider).toHaveCSS('border-bottom-width', '1px')
      await expect(divider).toHaveCSS('padding-bottom', '20px')
      await expect(page.locator('.reading > .prose')).toHaveCSS('margin-top', '0px')
      const title = (await divider.boundingBox())!
      const heading = (await page.locator('.cm-content h2').boundingBox())!
      expect(heading.y - title.y - title.height).toBe(20)
      await expect(page.locator('.readingTitle')).toHaveCSS(
        'padding-top',
        theme === 'Modern' ? '28px' : '16px',
      )
    }
  }
})

test('zoom scales both pages without resizing the desk or changing the note', async ({ page }) => {
  const level = page.getByRole('button', { name: /Reset zoom/ })
  await expect(level).toHaveText('100%')
  const measure = () =>
    page.evaluate(() => {
      const height = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect().height
      return {
        title: height('.noteTitle'),
        body: height('.rendered p'),
        details: height('.details .detailLabel'),
        sidebar: height('#settings'),
        footer: height('footer'),
        book: height('main > section'),
      }
    })
  const initial = await measure()
  await page.keyboard.press('Control+Shift+Equal')
  await expect(level).toHaveText('110%')
  const larger = await measure()
  expect(larger.title).toBeGreaterThan(initial.title)
  expect(larger.body).toBeGreaterThan(initial.body)
  expect(larger.details).toBeGreaterThan(initial.details)
  expect(larger.sidebar).toBe(initial.sidebar)
  expect(larger.footer).toBe(initial.footer)
  expect(larger.book).toBe(initial.book)
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await expect(level).toHaveText('100%')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(level).toHaveText('110%')
  await level.click()
  expect(await measure()).toEqual(initial)
  await page.locator('.rendered h2').click()
  await page.keyboard.press('Control+-')
  await expect(level).toHaveText('90%')
  await page.keyboard.press('Control+0')
  await expect(level).toHaveText('100%')
  await expect(page.locator('.cm-content')).toBeFocused()
  await expect(page.locator('.cm-line').first()).toHaveText('## Decisions')
})

test('zoom is bounded, shared across libraries and restored on restart', async ({ page }) => {
  const level = page.locator('.pageZoom output')
  for (let index = 0; index < 11; index++) await page.keyboard.press('Control+NumpadAdd')
  await expect(level).toHaveText('200%')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  await page.keyboard.press('Control+0')
  for (let index = 0; index < 5; index++) await page.keyboard.press('Control+-')
  await expect(level).toHaveText('60%')
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
  await page.keyboard.press('Control+0')
  await page.keyboard.press('Control+Equal')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await expect(level).toHaveText('110%')
  await page.reload()
  await expect(level).toHaveText('110%')
  await page.setViewportSize({ width: 360, height: 740 })
  await expect(page.locator('article')).toHaveCount(1)
  await expect(level).toBeVisible()
  await page.keyboard.press('Control+0')
  await expect(level).toHaveText('100%')
})

test.describe('touch zoom', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } })
  test('the footer buttons zoom and reset a single page', async ({ page }) => {
    const reset = page.getByRole('button', { name: /Reset zoom/ })
    await page.getByRole('button', { name: 'Zoom in' }).tap()
    await expect(reset).toHaveText('110%')
    await reset.tap()
    await expect(reset).toHaveText('100%')
    await page.getByRole('button', { name: 'Zoom out' }).tap()
    await expect(reset).toHaveText('90%')
    const controls = await page.locator('.pageZoom').boundingBox()
    const position = await page.locator('#position').boundingBox()
    expect(controls!.x + controls!.width).toBeLessThanOrEqual(position!.x)
  })
})

test('focus outlines follow Tab and Shift+Tab but stay hidden after shortcuts and clicks', async ({
  page,
}) => {
  const sidebar = page.locator('#sidebar')
  const search = page.locator('#search')
  await sidebar.focus()
  await expect(sidebar).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  await expect(search).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Shift+Tab')
  await expect(sidebar).toBeFocused()
  await expect(sidebar).toHaveCSS('outline-style', 'solid')
  await sidebar.click()
  await expect(sidebar).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Tab')
  await expect(search).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Alt+3')
  const all = page.locator('[data-section="all"]')
  await expect(all).toBeFocused()
  await expect(all).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('F1')
  const filter = page.getByRole('searchbox')
  await expect(filter).toBeFocused()
  await expect(filter).toHaveCSS('outline-style', 'none')
})

test('Ctrl+E toggles the displayed note editor and preserves its selection', async ({ page }) => {
  await page.locator('nav [data-path="Z.md"]').focus()
  await page.keyboard.press('ControlOrMeta+e')
  const editor = page.locator('.cm-content')
  await expect(editor).toBeFocused()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('ControlOrMeta+e')
  await expect(editor).not.toBeFocused()
  await expect(page.locator('.rendered h2')).toHaveText('Decisions')
  await page.keyboard.press('ControlOrMeta+e')
  await expect(editor).toBeFocused()
  await page.keyboard.type('Changed heading')
  await expect(editor.locator('.cm-activeLine')).toHaveText('Changed heading')
  await page.keyboard.press('Escape')
  await expect(editor).not.toBeFocused()
  await expect(editor.locator('.rendered').first()).toHaveText('Changed heading')
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 1000)
  await page.keyboard.press('ControlOrMeta+e')
  await page.clock.runFor(16)
  await expect(editor).toBeFocused()
  await page.keyboard.type('!')
  await page.clock.resume()
  await expect(editor.locator('.cm-activeLine')).toHaveText('Changed heading!')
})

test('Ctrl+E leaves dialogs and text inputs alone and closes the narrow sidebar', async ({ page }) => {
  await page.locator('.noteTitle').click()
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.locator('.titleField')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('F1')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 600, height: 800 })
  await expect(page.locator('nav')).toBeHidden()
  await page.keyboard.press('Alt+3')
  await expect(page.locator('[data-section="all"]')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.locator('nav')).toBeHidden()
  await expect(page.locator('.cm-content')).toBeFocused()
})

test('section shortcuts reveal and focus the sidebar in reading order', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await page.locator('.cm-content').dispatchEvent('keydown', { ctrlKey: true, key: '§' })
  await expect(page.locator('nav')).toBeHidden()
  await page.keyboard.press('Alt+1')
  await expect(page.locator('[data-section="bookmarks"]')).toBeFocused()
  await page.keyboard.press('F11')
  await expect(page.locator('#exitFullscreen')).toBeFocused()
  await page.keyboard.press('Alt+2')
  await expect(page.locator('[data-section="recent"]')).toBeFocused()
  await page.keyboard.press('Alt+4')
  await page.keyboard.press('Alt+3')
  await expect(page.locator('[data-section="all"]')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('nav [data-tag]').first()).toBeFocused()
})

test('the note switcher can be rebound and the shortcut recorder reserves plain Tab', async ({
  page,
}) => {
  await page.locator('nav [data-path="A.md"]').click()
  await page.locator('nav [data-path="Z.md"]').click()
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Keyboard shortcuts' }).click()
  const binding = page
    .locator('.keyRow')
    .filter({ hasText: 'Cycle through recent notes' })
    .locator('.binding')
  await expect(binding).toHaveText('Ctrl+Tab')
  await binding.click()
  await page.keyboard.press('Tab')
  await expect(binding).toHaveText('…')
  await page.keyboard.press('Control+Tab')
  await expect(binding).toHaveText('Ctrl+Tab')
  await binding.click()
  await page.keyboard.press('Alt+j')
  await expect(binding).toHaveText((await isMac(page)) ? 'Option+J' : 'Alt+J')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+Tab')
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await page.keyboard.press('Alt+j')
  await expect(page.locator('.noteTitle')).toHaveText('A')
})

test('shortcut help follows sidebar order and omits retired commands', async ({ page }) => {
  await page.keyboard.press('F1')
  const rows = page.locator('.keyRow span')
  await expect(rows.first()).toBeVisible()
  const names = await rows.allTextContents()
  const start = names.indexOf('Bookmarks')
  expect(names.slice(start, start + 3)).toEqual(['Bookmarks', 'Recent notes', 'All notes'])
  for (const name of [
    'Focus folders and tags',
    'Focus notes',
    'Convert to folder',
    'Backlinks',
    'Toggle bookmark',
  ])
    expect(names).not.toContain(name)
})

test('Add property opens below the plus button with matching right edges', async ({ page }) => {
  const add = page.locator('.addField')
  const menu = page.getByRole('menu')
  for (const trigger of ['click', 'shortcut']) {
    if (trigger === 'click') await add.click()
    else await page.keyboard.press('ControlOrMeta+Shift+p')
    await expect(menu).toBeVisible()
    const button = (await add.boundingBox())!
    const popup = (await menu.boundingBox())!
    expect(popup.x + popup.width).toBeCloseTo(button.x + button.width, 0)
    expect(popup.y).toBeCloseTo(button.y + button.height + 4, 0)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }
})

test('Add property reveals the button and fits the menu above it on a long page', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 800 })
  await page.evaluate(() => sessionStorage.setItem('largeLibrary', 'yes'))
  await page.reload()
  const add = page.locator('.addField')
  await expect(add).toBeVisible()
  await expect(add).not.toBeInViewport()
  await page.keyboard.press('ControlOrMeta+Shift+p')
  const menu = page.getByRole('menu')
  await expect(add).toBeInViewport()
  await expect(menu).toBeInViewport({ ratio: 1 })
  const button = (await add.boundingBox())!
  const popup = (await menu.boundingBox())!
  expect(popup.x + popup.width).toBeCloseTo(button.x + button.width, 0)
  expect(popup.y + popup.height).toBeCloseTo(button.y - 4, 0)
})

test('note shortcuts pin, tag, edit properties, move and export the displayed note', async ({
  page,
}) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+Shift+h')
  await expect(page.locator('.bookmark.home')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+t')
  await expect(page.getByRole('textbox', { name: 'Add tag' })).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+Shift+p')
  await expect(page.getByText('Manage properties…')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+Shift+m')
  await expectDialogTitle(page, 'Move note')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+p')
  await expect(page.getByRole('button', { name: 'Export to PDF', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('exportedPdf'))).toBe('A.pdf')
})

test('Escape cancels PDF loading and a new Ctrl+P export restores editor focus', async ({ page }) => {
  let resumeExport!: () => void
  const paused = new Promise<void>((resolve) => {
    resumeExport = resolve
  })
  await page.route('**/src/export.ts*', async (route) => {
    await paused
    await route.continue()
  })
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  const loading = page.waitForRequest('**/src/export.ts*')
  await page.keyboard.press('ControlOrMeta+p')
  const dialog = page.getByRole('dialog', { name: 'Export to PDF' })
  const submit = dialog.getByRole('button', { name: 'Export to PDF' })
  await expect(dialog.getByRole('status')).toHaveCount(0)
  await submit.click()
  await loading
  const status = dialog.getByRole('status')
  await expect(status).toHaveAccessibleName('Exporting PDF…')
  await expect(submit).toBeDisabled()
  await expect(dialog.getByRole('checkbox', { name: 'Show note title' })).toBeDisabled()
  const spinner = status.locator('svg')
  await expect(spinner).toBeVisible()
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  const bounds = (await spinner.boundingBox())!
  expect(bounds.x + bounds.width).toBeLessThan((await cancel.boundingBox())!.x)
  await expect(spinner).toHaveCSS('animation-iteration-count', 'infinite')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(spinner).toHaveCSS('animation-name', 'none')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+p')
  await expect(dialog).toBeVisible()
  await submit.click()
  resumeExport()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('exportedPdf'))).toBe('A.pdf')
  expect(await page.evaluate(() => sessionStorage.getItem('pdfSaveRequests'))).toBe('1')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.type('!')
  await expect(page.locator('.cm-activeLine')).toHaveText('## Decisions!')
})

async function readExportedPdf(page: Page) {
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('exportedPdf'))).toBe('A.pdf')
  const bytes = await page.evaluate(() => (window as any).exportedPdfBytes as number[])
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return getDocument({ data: Uint8Array.from(bytes), useSystemFonts: true }).promise
}

test('PDF export paints inline images at the requested width', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('testFile', 'Attachments/Square.svg')
    sessionStorage.setItem(
      'testData',
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="magenta"/></svg>',
    )
  })
  await page.reload()
  await selectTheme(page, 'Modern', 'Dark', 'gray')
  await replaceNoteBody(page, ['Before ![[Attachments/Square.svg|80]] after'])
  const image = page.locator('.paper img')
  await expect(image).toBeVisible()
  expect(
    await image.evaluate((element) => {
      for (let parent: Element | null = element; parent; parent = parent.parentElement) {
        if (getComputedStyle(parent).filter !== 'none') return false
      }
      return true
    }),
  ).toBe(true)
  await page.keyboard.press('ControlOrMeta+p')
  await page.getByRole('button', { name: 'Export to PDF', exact: true }).click()
  const pdf = await readExportedPdf(page)
  try {
    const first = await pdf.getPage(1)
    const viewport = first.getViewport({ scale: 96 / 72 })
    const factory = pdf.canvasFactory as {
      create(width: number, height: number): { canvas: HTMLCanvasElement }
    }
    const { canvas } = factory.create(viewport.width, viewport.height)
    await first.render({ canvas, viewport }).promise
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let magenta = 0
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] > 240 && pixels[index + 1] < 15 && pixels[index + 2] > 240) magenta++
    }
    expect(magenta).toBeGreaterThan(75 * 75)
    expect(magenta).toBeLessThan(85 * 85)
  } finally {
    await pdf.destroy()
  }
})

test('PDF export remembers the last successful folder across restarts and cancelled saves', async ({
  page,
}) => {
  async function exportNote(count: number, initialDirectory: string) {
    await page.keyboard.press('ControlOrMeta+p')
    await page.getByRole('button', { name: 'Export to PDF', exact: true }).click()
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('pdfSaveRequests')))
      .toBe(String(count))
    expect(await page.evaluate(() => sessionStorage.getItem('pdfInitialDirectory'))).toBe(
      initialDirectory,
    )
  }
  const savedDirectory = () =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.pdfDirectory)
  await page.evaluate(() => sessionStorage.setItem('pdfDestination', '/Saved PDFs'))
  await exportNote(1, '')
  await expect.poll(savedDirectory).toBe('/Saved PDFs')
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.evaluate(() => {
    sessionStorage.setItem('pdfDestination', '/Other')
    sessionStorage.setItem('cancelPdfSave', 'yes')
  })
  await exportNote(2, '/Saved PDFs')
  await page.evaluate(() => {
    sessionStorage.removeItem('cancelPdfSave')
    sessionStorage.setItem('failExport', 'yes')
  })
  await exportNote(3, '/Saved PDFs')
  await expect(page.locator('#notice')).toContainText('Disk full')
  await page.evaluate(() => {
    sessionStorage.removeItem('failExport')
    sessionStorage.setItem('failPdfViewer', 'yes')
  })
  await exportNote(4, '/Saved PDFs')
  await expect(page.locator('#notice')).toContainText('PDF saved, but the viewer')
  await expect.poll(savedDirectory).toBe('/Other')
})

test('PDF settings persist across restarts and headingless notes leave the contents preference intact', async ({
  page,
}) => {
  await page.keyboard.press('ControlOrMeta+p')
  const dialog = page.getByRole('dialog', { name: 'Export to PDF' })
  const contents = dialog.getByLabel('Show table of contents')
  const fields = ['Show note title', 'Show folder and tags', 'Show page numbers']
  const properties = dialog.getByLabel('Show properties')
  await expect(properties).not.toBeChecked()
  await properties.check()
  await expect(contents).not.toBeChecked()
  await contents.check()
  for (const field of fields) await dialog.getByLabel(field).uncheck()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => sessionStorage.getItem('pdfSaveRequests'))).toBeNull()
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.pdf))
    .toEqual({
      title: false,
      folderAndTags: false,
      tableOfContents: true,
      properties: true,
      pageNumbers: false,
    })
  await page.reload()
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Export to PDF/ }).click()
  await expect(contents).toBeDisabled()
  await expect(contents).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.locator('nav [data-path="A.md"]').click()
  await page.keyboard.press('ControlOrMeta+p')
  await expect(contents).toBeChecked()
  await expect(properties).toBeChecked()
  for (const field of fields) await expect(dialog.getByLabel(field)).not.toBeChecked()
})

test('PDF settings fit a narrow German desk and localize the exported contents', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.evaluate(() => {
    const saved = JSON.parse(sessionStorage.getItem('settings')!)
    saved.value.general.language = 'de'
    saved.value.preferences['/Notes'].theme = 'medieval'
    saved.value.preferences['/Notes'].mode = 'dark'
    sessionStorage.setItem('settings', JSON.stringify(saved))
  })
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.keyboard.press('ControlOrMeta+p')
  const dialog = page.getByRole('dialog', { name: 'Als PDF exportieren' })
  await dialog.getByLabel('Inhaltsverzeichnis anzeigen').check()
  await dialog.getByLabel('Eigenschaften anzeigen').check()
  await expect(dialog.getByRole('button', { name: 'Abbrechen' })).toBeInViewport({ ratio: 1 })
  const submit = dialog.getByRole('button', { name: 'Als PDF exportieren' })
  await expect(submit).toBeInViewport({ ratio: 1 })
  await submit.click()
  const pdf = await readExportedPdf(page)
  try {
    const { items } = await (await pdf.getPage(1)).getTextContent()
    expect(items).toContainEqual(expect.objectContaining({ str: 'Inhaltsverzeichnis' }))
    const text = items.flatMap((item) => ('str' in item && item.str.trim() ? [item.str] : []))
    expect(text.join(' ')).toContain('Author Maya Erstellt Nicht verfügbar Geändert')
  } finally {
    await pdf.destroy()
  }
})

test('PDF export places linked contents below the tags and omits the footer on a single page', async ({
  page,
}) => {
  await replaceNoteBody(page, ['## Decisions', 'First paragraph.', '### Details', 'Last paragraph.'])
  await page.keyboard.press('ControlOrMeta+p')
  await page.getByLabel('Show table of contents').check()
  await page.getByRole('button', { name: 'Export to PDF', exact: true }).click()
  const pdf = await readExportedPdf(page)
  try {
    expect(pdf.numPages).toBe(1)
    const first = await pdf.getPage(1)
    const { items } = await first.getTextContent()
    const text = items
      .filter((item) => 'str' in item && item.str.trim())
      .map((item) => ('str' in item ? item.str : ''))
    expect(text.join(' ')).toBe(
      'A Strategy Table of contents Decisions Details Decisions First paragraph. Details Last paragraph.',
    )
    const links = await first.getAnnotations()
    expect(links).toHaveLength(2)
    expect(links[1].rect[0]).toBeGreaterThan(links[0].rect[0])
    for (const [index, heading] of ['Decisions', 'Details'].entries()) {
      const link = links[index]
      expect(link.subtype).toBe('Link')
      expect(await pdf.getPageIndex(link.dest[0])).toBe(0)
      const matches = items.filter((item) => 'str' in item && item.str === heading)
      expect(matches).toHaveLength(2)
      const [entry, target] = matches
      if (!('transform' in entry && 'transform' in target)) throw Error('Missing heading positions')
      expect(entry.transform[5]).toBeGreaterThan(link.rect[1])
      expect(entry.transform[5]).toBeLessThan(link.rect[3])
      expect(link.dest[3]).toBeGreaterThan(target.transform[5])
      expect(link.dest[3] - target.transform[5]).toBeLessThan(24)
    }
  } finally {
    await pdf.destroy()
  }
})

test('PDF export can hide metadata and page numbers and link repeated headings across pages', async ({
  page,
}) => {
  await replaceNoteBody(page, [
    '# Overview',
    ...Array(60).fill('Some body text.'),
    '# Overview',
    'Last paragraph.',
  ])
  await page.keyboard.press('ControlOrMeta+p')
  for (const field of [
    'Show note title',
    'Show folder and tags',
    'Show properties',
    'Show page numbers',
  ]) {
    await page.getByLabel(field).uncheck()
  }
  await page.getByLabel('Show table of contents').check()
  await page.getByRole('button', { name: 'Export to PDF', exact: true }).click()
  const pdf = await readExportedPdf(page)
  try {
    expect(pdf.numPages).toBeGreaterThan(1)
    const first = await pdf.getPage(1)
    const links = await first.getAnnotations()
    expect(links).toHaveLength(2)
    expect(await pdf.getPageIndex(links[0].dest[0])).toBe(0)
    expect(await pdf.getPageIndex(links[1].dest[0])).toBe(pdf.numPages - 1)
    const text: string[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const { items } = await (await pdf.getPage(number)).getTextContent()
      for (const item of items) {
        if (!('str' in item) || !item.str.trim()) continue
        expect(item.transform[5]).toBeGreaterThan(48)
        text.push(item.str)
      }
    }
    expect(text.join(' ')).toBe(
      'Table of contents Overview Overview Overview ' +
        'Some body text. '.repeat(60) +
        'Overview Last paragraph.',
    )
  } finally {
    await pdf.destroy()
  }
})

test('PDF export waits for syntax highlighting and keeps code selectable on a light page', async ({
  page,
}) => {
  await selectTheme(page, 'Medieval', 'Dark')
  let loadLanguage!: () => void
  const paused = new Promise<void>((resolve) => {
    loadLanguage = resolve
  })
  await page.route('**/lua-*.js*', async (route) => {
    await paused
    await route.continue()
  })
  await replaceNoteBody(page, [
    '~~~lua',
    'local count = 42',
    '~~~',
    '',
    '~~~JS',
    'const label = "<img> [[Plan]]"; // literal',
    'console.log(label);',
    '~~~',
    '',
    '~~~unknown-language',
    'const plain = 42;',
    '~~~',
    '',
    '~~~',
    'local plain = 42',
    '~~~',
  ])
  await page.keyboard.press('ControlOrMeta+p')
  await page.keyboard.press('Enter')
  await expect(page.locator('.printNote pre code')).toHaveCount(4)
  loadLanguage()
  const pdf = await readExportedPdf(page)
  try {
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const first = await pdf.getPage(1)
    const { fnArray, argsArray } = await first.getOperatorList()
    const colors = new Map<string, string>()
    let color = ''
    for (const [index, operation] of fnArray.entries()) {
      const [value] = argsArray[index] ?? []
      if (operation === OPS.setFillRGBColor) color = value
      if (operation === OPS.showText) {
        const text = value.map((glyph: { unicode: string }) => glyph.unicode).join('')
        colors.set(text, color)
      }
    }
    expect(colors.get('local')).toBe('#633a9a')
    expect(colors.get('42')).toBe('#97421d')
    expect(colors.get('const')).toBe('#633a9a')
    expect(colors.get('"<img> [[Plan]]"')).toBe('#18633d')
    expect(colors.get('// literal')).toBe('#556357')
    expect(colors.get('log')).toBe('#075485')
    expect(colors.get('const plain = 42;')).toBe('#26342b')
    expect(colors.get('local plain = 42')).toBe('#26342b')
    const { items } = await first.getTextContent()
    const text = items.flatMap((item) => ('str' in item ? [item.str] : [])).join('')
    expect(text).toContain('const label = "<img> [[Plan]]"; // literal')
  } finally {
    await pdf.destroy()
  }
})

test('exported PDFs have selectable text, spaced blocks and complete lines across pages', async ({
  page,
}) => {
  const paragraphs = Array.from(
    { length: 40 },
    (_, index) =>
      'Paragraph ' +
      index +
      ' contains a sentence long enough to wrap onto a second line in the exported document.',
  )
  const code = Array.from({ length: 65 }, (_, index) => 'print("Row ' + index + '")')
  await replaceNoteBody(page, [
    '## Überblick',
    '',
    'Grüße aus Zürich.',
    '',
    '- First list',
    '',
    '- Another list',
    '',
    '~~~',
    'first block',
    '~~~',
    '',
    '~~~',
    'second block',
    '~~~',
    '',
    ...paragraphs,
    '',
    '~~~python',
    ...code,
    '~~~',
    '',
    'That is all.',
  ])
  const properties = await page.locator('.fileDetails > :is(dt,dd)').allTextContents()
  expect(properties.slice(0, 5)).toEqual(['Author', 'Maya', 'Created', 'Unavailable', 'Modified'])
  await page.keyboard.press('ControlOrMeta+p')
  await page.getByLabel('Show properties').check()
  await page.getByRole('button', { name: 'Export to PDF', exact: true }).click()
  const pdf = await readExportedPdf(page)
  try {
    expect(pdf.numPages).toBeGreaterThan(3)
    const action = await pdf.getOpenAction()
    expect(action.dest[1].name).toBe('FitH')
    const fitWidth = await pdf.getDestination('FitWidth')
    expect(fitWidth?.[1].name).toBe('FitH')
    expect(await pdf.getPageIndex(fitWidth![0])).toBe(0)
    expect(fitWidth?.[2]).toBeCloseTo((await pdf.getPage(1)).view[3])
    const pages: string[] = []
    const positions = new Map<string, number>()
    for (let number = 1; number <= pdf.numPages; number++) {
      const pdfPage = await pdf.getPage(number)
      const { items } = await pdfPage.getTextContent()
      const lines: string[] = []
      const footers: string[] = []
      for (const item of items) {
        if (!('str' in item)) continue
        if (item.str.trim() && item.transform[5] < 48) {
          footers.push(item.str)
          expect(item.transform[4] + item.width / 2).toBeCloseTo(pdfPage.view[2] / 2, 0)
          expect(item.transform[5]).toBeGreaterThan(18)
          expect(item.transform[5]).toBeLessThan(30)
          continue
        }
        lines.push(item.str)
        if (item.hasEOL) lines.push(' ')
        if (!item.str.trim()) continue
        const baseline = item.transform[5]
        expect(baseline).toBeGreaterThan(48)
        expect(baseline + item.height).toBeLessThan(pdfPage.view[3] - 45)
        if (number === 1) positions.set(item.str.trim().replace(/^•\s*/, ''), baseline)
      }
      expect(footers).toEqual([String(number)])
      pages.push(lines.join('').replace(/\s+/g, ' '))
    }
    expect(pages[0]).toContain('A Strategy Überblick Grüße aus Zürich.')
    expect(positions.get('Strategy')! - positions.get('Überblick')!).toBeGreaterThan(35)
    expect(positions.get('First list')! - positions.get('Another list')!).toBeGreaterThan(26)
    expect(positions.get('first')! - positions.get('second')!).toBeGreaterThan(36)
    const text = pages.join(' ').replace(/\s+/g, ' ')
    expect(text).toContain(paragraphs.join(' '))
    expect(text).toContain(code.join(' '))
    expect(text).toContain('That is all.')
    expect(text).toContain(properties.join(' ').replace(/\s+/g, ' '))
  } finally {
    await pdf.destroy()
  }
})

test('Cancel stops a multipage PDF export before the Save dialog', async ({ page }) => {
  await replaceNoteBody(
    page,
    Array.from({ length: 400 }, (_, index) => 'Line ' + index),
  )
  const firstPage = page.waitForEvent('frameattached')
  await page.keyboard.press('ControlOrMeta+p')
  await page.keyboard.press('Enter')
  await firstPage
  const sheet = page.locator('.printNote.export')
  const layout = await sheet.evaluate((element) => {
    const divider = element.querySelector('.printTags')!.getBoundingClientRect()
    const firstParagraph = element.querySelector('.rendered > p')!.getBoundingClientRect()
    const style = getComputedStyle(element)
    return {
      height: element.scrollHeight,
      spacing: firstParagraph.top - divider.bottom,
      border: style.borderTopWidth,
      radius: style.borderRadius,
    }
  })
  expect(layout.height).toBeGreaterThan(1080)
  expect(layout.spacing).toBeGreaterThanOrEqual(16)
  expect(layout.border).toBe('0px')
  expect(layout.radius).toBe('0px')
  const dialog = page.getByRole('dialog', { name: 'Export to PDF' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(sheet).toHaveCount(0)
  await expect(page.locator('iframe.html2canvas-container')).toHaveCount(0)
  await expect(page.locator('#notice')).not.toContainText('AbortError')
  expect(await page.evaluate(() => sessionStorage.getItem('pdfSaveRequests'))).toBeNull()
})

test('a failed context menu PDF export dismisses the spinner and reports the error', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('failExport', 'yes'))
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Export to PDF/ }).click()
  await page.getByRole('button', { name: 'Export to PDF', exact: true }).click()
  await expect(page.locator('#notice')).toContainText('Disk full')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.printNote')).toHaveCount(0)
})

test('F1 and shortcut settings group note editing commands together', async ({ page }) => {
  const expected = [
    'Toggle note editing',
    'Bold',
    'Italic',
    'Strikethrough',
    'Insert checkbox list',
    'Insert inline code',
    'Insert code block',
  ]
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Keyboard shortcuts' }).click()
  const settings = page.locator('#preferences')
  const openHelp = settings.getByRole('button', { name: 'Keyboard shortcuts' })
  const help = page.locator('#shortcutHelp')
  async function checkEditorGroup(dialog: Locator) {
    const group = dialog.getByRole('group', { name: 'Note editor' })
    await expect(group.locator('.keyRow span')).toHaveText(expected)
    const allNames = await dialog.locator('.keyRow span').allTextContents()
    for (const name of expected) expect(allNames.filter((label) => label === name)).toHaveLength(1)
  }
  await checkEditorGroup(settings)
  await openHelp.click()
  await checkEditorGroup(help)
  await help.getByRole('searchbox').fill('Bold')
  await expect(help.getByRole('heading', { level: 3 })).toHaveText('Note editor')
  await expect(help.locator('.keyRow span')).toHaveText('Bold')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await expect(openHelp).toBeFocused()
})

test('Escape closes filtered F1 shortcut help and returns focus to the editor', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('F1')
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await help.getByRole('searchbox').fill('checkbox')
  await expect(help.locator('.keyRow span')).toHaveText('Insert checkbox list')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await expect(page.locator('.cm-content')).toBeFocused()
})

test('F1 focuses the filter and lets the shortcut list scroll under the header', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 480 })
  await page.keyboard.press('F1')
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  const filter = dialog.getByRole('searchbox')
  const lastShortcut = dialog.locator('kbd').last()
  await expect(filter).toBeFocused()
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveCSS('outline-style', 'none')
  await expect(lastShortcut).not.toBeInViewport()
  await dialog.hover()
  await page.mouse.wheel(0, 5000)
  await expect(lastShortcut).toBeInViewport()
  await expect(filter).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

test('plain arrows turn notes in the desk and fullscreen alongside the Alt shortcuts', async ({
  page,
}) => {
  const title = page.locator('.noteTitle')
  await page.keyboard.press('ArrowRight')
  await expect(title).toHaveText('Plan')
  await page.keyboard.press('F11')
  await expect(page.locator('#exitFullscreen')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(title).toHaveText('Z')
  await page.keyboard.press('ArrowRight')
  await expect(title).toHaveText('Z')
  await page.keyboard.press('ArrowLeft')
  await expect(title).toHaveText('Plan')
  await page.keyboard.press('Alt+ArrowLeft')
  await expect(title).toHaveText('A')
  await page.keyboard.press('Alt+ArrowRight')
  await expect(title).toHaveText('Plan')
  await page.keyboard.press('Escape')
  await expect(page.locator('#exitFullscreen')).toBeHidden()
  await page.keyboard.press('ArrowLeft')
  await expect(title).toHaveText('A')
})

test('plain arrows keep their editing and attachment navigation behavior', async ({ page }) => {
  const title = page.locator('.noteTitle')
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.cm-content')).toBeFocused()
  await expect(title).toHaveText('A')
  await page.keyboard.press('Escape')
  await title.click()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.titleField')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(title).toHaveText('A')
  await pressShortcut(page, 'search')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(title).toHaveText('A')
  await page.locator('#attachmentToggle').click()
  await page.locator('[data-file]').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-refs]')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-file]')).toBeFocused()
  await page.locator('#backToNotes').click()
  await expect(title).toHaveText('A')
})

test('dragging either side of the divider resizes the book and saves the width across libraries', async ({
  page,
}) => {
  const sidebar = page.locator('aside')
  const divider = page.getByRole('separator', { name: 'Resize sidebar' })
  await expect(sidebar).toHaveCSS('width', '260px')
  await expect(divider).toHaveCSS('cursor', 'col-resize')
  await page.setViewportSize({ width: 1100, height: 800 })
  await expect(sidebar).toHaveCSS('width', '260px')
  await expect(page.locator('article')).toHaveCount(2)
  await page.locator('.rendered h2').click()
  await page.mouse.move(255, 400)
  await page.mouse.down()
  await page.mouse.move(365, 400)
  await expect(sidebar).toHaveCSS('width', '370px')
  await expect(page.locator('article')).toHaveCount(1)
  await page.mouse.up()
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.mouse.move(375, 400)
  await page.mouse.down()
  await page.mouse.move(345, 400)
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', '340px')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await expect(sidebar).toHaveCSS('width', '340px')
  await page.reload()
  await expect(sidebar).toHaveCSS('width', '340px')
})

test('the first divider drag works when WebKit reports a press as pointermove after a window drag', async ({
  page,
}) => {
  await page.locator('.rendered h2').click()
  const divider = page.getByRole('separator', { name: 'Resize sidebar' })
  await divider.hover()
  await page.evaluate(() => {
    window.addEventListener(
      'pointerdown',
      (event) => {
        event.stopPropagation()
        event.target!.dispatchEvent(new PointerEvent('pointermove', event))
      },
      { capture: true, once: true },
    )
  })
  await page.mouse.down()
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.mouse.move(330, 400)
  await page.mouse.up()
  await expect(page.locator('aside')).toHaveCSS('width', '330px')
  await expect(page.locator('.cm-content')).toBeFocused()
})

test('crossing the divider with the mouse button held leaves the sidebar alone', async ({ page }) => {
  await page.mouse.move(280, 400)
  await page.mouse.down()
  await page.mouse.move(260, 400)
  await page.mouse.move(190, 400)
  await page.mouse.up()
  await expect(page.locator('aside')).toHaveCSS('width', '260px')
})

test('sidebar limits and temporary collapse preserve the chosen width', async ({ page }) => {
  const sidebar = page.locator('aside')
  const divider = page.getByRole('separator', { name: 'Resize sidebar' })
  await divider.press('ArrowRight')
  await expect(sidebar).toHaveCSS('width', '270px')
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await divider.press('ArrowLeft')
  await expect(sidebar).toHaveCSS('width', '260px')
  await page.mouse.move(260, 100)
  await page.mouse.down()
  await page.mouse.move(10, 100)
  await page.mouse.up()
  await divider.press('ArrowLeft')
  await expect(sidebar).toHaveCSS('width', '202px')
  const tools = sidebar.locator('.tools button')
  await expect(tools).toHaveCount(4)
  for (const button of await tools.all()) await button.click({ trial: true })
  await divider.hover()
  await page.mouse.down()
  await page.mouse.move(1100, 100)
  await page.mouse.up()
  await divider.press('ArrowRight')
  await expect(sidebar).toHaveCSS('width', '600px')
  await page.locator('#sidebar').click()
  await expect(divider).toBeHidden()
  await page.locator('#sidebar').click()
  await expect(sidebar).toHaveCSS('width', '600px')
  await page.setViewportSize({ width: 800, height: 800 })
  await expect(page.locator('main')).toHaveCSS('width', '420px')
  await divider.click()
  await page.setViewportSize({ width: 680, height: 800 })
  await expect(sidebar).toHaveClass('closed')
  await page.locator('#sidebar').click()
  await expect(page.locator('#shade')).toBeVisible()
  await expect(divider).toBeHidden()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(sidebar).toHaveCSS('width', '600px')
})

test('a wide sidebar leaves room for the page counter and attachment filter', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('nativeWindow', 'yes'))
  await page.setViewportSize({ width: 1020, height: 800 })
  await page.reload()
  const divider = page.getByRole('separator', { name: 'Resize sidebar' })
  await divider.hover()
  await page.mouse.down()
  await page.mouse.move(600, 400)
  await page.mouse.up()
  await expect(page.locator('aside')).toHaveCSS('width', '600px')
  const zoom = (await page.locator('.pageZoom').boundingBox())!
  const position = (await page.locator('#position').boundingBox())!
  expect(zoom.x + zoom.width).toBeLessThan(position.x)
  await page.locator('#attachmentToggle').click()
  const filter = (await page.locator('#fileFilter').boundingBox())!
  expect(filter.width).toBeGreaterThan(100)
})

test('the book uses the viewer beside the sidebar and keeps the active note and clip', async ({
  page,
}) => {
  await page.locator('.noteTitle').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clip to the side/ }).click()
  await page.locator('#next').click()
  await page.locator('#next').click()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect(page.locator('.clipText > h1')).toHaveText('A')
  await page.setViewportSize({ width: 1050, height: 790 })
  const viewer = (await page.locator('main').boundingBox())!
  expect(viewer.width).toBe(viewer.height)
  await expect(page.locator('article')).toHaveCount(1)
  await page.setViewportSize({ width: 1050, height: 800 })
  await expect(page.locator('article')).toHaveCount(1)
  await page.locator('#sidebar').click()
  await expect(page.locator('.clipText > h1')).toHaveText('A')
  await page.locator('#sidebar').click()
  await expect(page.locator('article')).toHaveCount(1)
  await page.keyboard.press('F11')
  await expect(page.locator('.clipText > h1')).toHaveText('A')
  await page.keyboard.press('F11')
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('.noteTitle')).toHaveText('Z')
})

test('the sidebar collapses only after the book has switched to one page', async ({ page }) => {
  const sidebar = page.locator('aside')
  const pages = page.locator('article')
  for (const height of [800, 420]) {
    await page.setViewportSize({ width: 1280, height })
    await expect(pages).toHaveCount(2)
    for (const width of [920, 820, 780, 700, 681]) {
      await page.setViewportSize({ width, height })
      await expect(sidebar).not.toHaveClass('closed')
      await expect(pages).toHaveCount(height === 420 && width >= 780 ? 2 : 1)
    }
    await page.setViewportSize({ width: 680, height })
    await expect(sidebar).toHaveClass('closed')
    await expect(pages).toHaveCount(1)
    await page.locator('#sidebar').click()
    await expect(page.locator('#shade')).toBeVisible()
    await page.locator('nav [data-path="Z.md"]').click()
    await expect(sidebar).toHaveClass('closed')
    await page.setViewportSize({ width: 700, height })
    await expect(sidebar).not.toHaveClass('closed')
    await expect(pages).toHaveCount(1)
  }
  await page.locator('#sidebar').click()
  await expect(sidebar).toHaveClass('closed')
  await page.setViewportSize({ width: 400, height: 800 })
  await expect(sidebar).toHaveCSS('position', 'fixed')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(pages).toHaveCount(2)
  await expect(sidebar).toHaveClass('closed')
})

test('landscape, portrait, page turns, bookmarks and library isolation', async ({ page }) => {
  await expect(page.locator('article')).toHaveCount(2)
  await page.screenshot({ path: 'test-results/desk.png' })
  await expect(page.locator('.outline button')).toHaveText('Decisions')
  await expect(page.locator('.backlinks button')).toHaveText('Plan')
  await page.locator('.bookmark').click()
  await page.locator('#next').click()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await page.setViewportSize({ width: 720, height: 840 })
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('.tagChip')).toHaveText('Team Work')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(page.locator('.bookmark')).toHaveAttribute('aria-pressed', 'true')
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
test('Enter opens only the selected search result after Settings and repeated searches', async ({
  page,
}) => {
  await page.locator('#settings').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings')).toBeFocused()
  const search = page.getByRole('searchbox')
  await pressShortcut(page, 'search')
  await search.fill('plan')
  await expect(page.locator('#results .on')).toContainText('Team Work/Plan')
  await expect(page.locator('#results')).not.toContainText('.md')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#results .on')).toHaveText(/^A/)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.noteTitle')).toHaveText('Plan')

  await page.locator('#search').click()
  await search.fill('Decisions')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.noteTitle')).toHaveText('A')

  await pressShortcut(page, 'search')
  await search.fill('.md')
  await page.locator('#results button').first().focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#results .on')).toHaveText(/^Z/)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.noteTitle')).toHaveText('Z')

  await pressShortcut(page, 'search')
  await search.fill('Decisions')
  await page.locator('#results button').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.noteTitle')).toHaveText('A')
})

test('search grows downward from the centered full list position', async ({ page }) => {
  await page.evaluate(() => {
    const notes = (window as any).libraries['/Notes']
    for (let index = 0; index < 40; index++) notes['Recipe ' + index + '.md'] = 'Ingredients'
  })
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.setViewportSize({ width: 1440, height: 1040 })
  await pressShortcut(page, 'search')
  const search = page.getByRole('searchbox')
  const dialog = page.getByRole('dialog')
  const bounds = () =>
    dialog.evaluate((element) => {
      const { top, bottom } = element.getBoundingClientRect()
      const input = element.querySelector('input')!.getBoundingClientRect()
      const results = element.querySelector('#results')!.getBoundingClientRect()
      const padding = parseFloat(getComputedStyle(element).paddingBottom)
      const gap = bottom - results.bottom - padding
      return { top, bottom, fieldTop: input.top, resultsTop: results.top, gap }
    })

  const initial = await bounds()
  expect(Math.abs(initial.gap)).toBeLessThan(1)
  expect(Math.abs(initial.top + initial.bottom - 1040)).toBeLessThan(1)
  await search.fill('Agenda')
  const single = await bounds()
  expect(single.top).toBe(initial.top)
  expect(single.bottom).toBeLessThan(initial.bottom)
  expect(Math.abs(single.gap)).toBeLessThan(1)

  for (const height of [480, 360]) {
    await page.setViewportSize({ width: 860, height })
    await search.fill('')
    await expect
      .poll(async () => {
        const { top, bottom } = await bounds()
        return Math.abs(top + bottom - height)
      })
      .toBeLessThan(1)
    const full = await bounds()
    for (const query of ['Agenda', 'no matches here']) {
      await search.fill(query)
      const reduced = await bounds()
      expect(reduced.top).toBe(full.top)
      expect(reduced.fieldTop).toBe(full.fieldTop)
      expect(reduced.resultsTop).toBe(full.resultsTop)
      expect(reduced.bottom).toBeLessThan(full.bottom)
    }
    await search.fill('')
    expect(await bounds()).toEqual(full)
  }
})

test('search opens notes by folder path, folder tag or manual tag', async ({ page }) => {
  await pressShortcut(page, 'search')
  const search = page.getByRole('searchbox')
  const results = page.locator('#results button')
  await search.fill('TeamWork/')
  await expect(results).toHaveCount(0)
  for (const query of ['Team W', 'Team Work/']) {
    await search.fill(query)
    await expect(results).toHaveText([/^Team Work\/Plan/])
  }
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await pressShortcut(page, 'search')
  await search.fill('Strategy/')
  await results.click()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(page.locator('nav [data-section="all"]')).toHaveClass(/\bon\b/)
  await expect(page.locator('nav [aria-current="page"]')).toHaveAttribute('data-path', 'A.md')
})

test('search reveals the physical folder or bookmark even for a note already open under a tag', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('nestedBranches', 'yes'))
  await page.reload()
  const current = page.locator('nav [aria-current="page"]')
  const bookmarks = page.locator('nav [data-section="bookmarks"]')
  const all = page.locator('nav [data-section="all"]')
  const research = page.locator('nav [data-tag="Strategy/Research"]')
  async function openBrief() {
    await pressShortcut(page, 'search')
    await page.getByRole('searchbox').fill('Brief')
    await page.keyboard.press('Enter')
    await expect(page.locator('.noteTitle')).toHaveText('Brief')
  }

  await page.locator('nav [data-tag="Strategy"]').click()
  await research.click()
  await openBrief()
  await expect(all).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('nav [data-tag="Team Work"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('nav [data-tag="Team Work/Alpha"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(current).toHaveAttribute('data-path', 'Team Work/Alpha/Brief.md')

  await page.locator('.bookmark').click()
  await page.locator('nav [data-tag="Strategy"]').click()
  await research.click()
  await current.click()
  await expect(research).toHaveAttribute('aria-expanded', 'true')
  await expect(bookmarks).toHaveAttribute('aria-expanded', 'false')
  await openBrief()
  await expect(bookmarks).toHaveAttribute('aria-expanded', 'true')
  await expect(all).toHaveAttribute('aria-expanded', 'false')
  await expect(current).toHaveAttribute('data-path', 'Team Work/Alpha/Brief.md')
})

test('opening a search result scrolls its sidebar row into view without moving focus there', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('largeLibrary', 'yes'))
  await page.reload()
  await pressShortcut(page, 'search')
  await page.getByRole('searchbox').fill('Item99')
  await page.keyboard.press('Enter')
  const row = page.locator('nav [aria-current="page"]')
  await expect(row).toHaveAttribute('data-path', 'Folder/Item99.md')
  await expect(row).toBeInViewport({ ratio: 1 })
  await expect(row).not.toBeFocused()
})

test('search lists attachment filenames after notes and opens the selected file', async ({ page }) => {
  await pressShortcut(page, 'search')
  const search = page.getByRole('searchbox')
  const results = page.locator('#results button')
  await search.fill('PL')
  await expect(results).toHaveText([/^Team Work\/Plan/, /^A/, 'Attachments/Example.txt'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(search).toHaveCount(0)
  await expect(page.locator('#fileHead h2')).toHaveText('Example.txt')
  await expect(page.locator('pre')).toHaveText('<html>literal</html>')
  await page.keyboard.press('F11')
  await expect(page.locator('#fileViewer')).toHaveCSS('width', '1280px')
  await page.keyboard.press('Escape')
  await expect(page.locator('#fileViewer')).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-fullscreen')
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).not.toHaveAttribute('data-fullscreen')
  await expect(page.locator('.noteTitle')).toHaveText('A')

  await pressShortcut(page, 'search')
  await search.fill('literal')
  await expect(results).toHaveCount(0)
  await search.fill('Attachments')
  await expect(results).toHaveCount(0)
  await search.fill('example')
  await page.getByRole('button', { name: 'Contents', exact: true }).click()
  await expect(results).toHaveCount(0)
  await page.getByRole('button', { name: 'Filenames' }).click()
  await results.click()
  await expect(page.locator('#fileHead h2')).toHaveText('Example.txt')
})

test('Enter in Search does not reactivate the previously focused sidebar note', async ({ page }) => {
  await page.locator('nav [data-path="A.md"]').click()
  await pressShortcut(page, 'search')
  await page.getByRole('searchbox').fill('Agenda')
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('one Escape dismisses a populated search and restores focus without opening a result', async ({
  page,
}) => {
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Agenda')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('#search')).toBeFocused()
  await expect(page.locator('.noteTitle')).toHaveText('A')
})

async function browseDatedAttachments(page: Page) {
  await page.evaluate(() => {
    const files = Object.fromEntries(
      Array.from({ length: 25 }, (_, index) => [
        'Attachments/Map ' + String(index + 1).padStart(2, '0') + '.png',
        {
          created: index === 0 ? null : Date.UTC(2024, 0, 26 - index),
          modified: index === 1 ? null : Date.UTC(2025, 0, index + 2),
          size: 1024 * (index + 1),
        },
      ]),
    )
    sessionStorage.setItem('attachmentFiles', JSON.stringify(files))
  })
  await page.reload()
  await page.locator('#attachmentToggle').click()
}

test('attachment header hover underlines the label and preserves the header background', async ({
  page,
}) => {
  await browseDatedAttachments(page)
  const created = page.locator('#fileTable').getByRole('button', { name: 'Created' })
  for (const theme of ['Modern', 'Medieval']) {
    for (const mode of ['Light', 'Dark']) {
      await selectTheme(page, theme, mode)
      await created.hover()
      await expect(created).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(created).toHaveCSS('text-decoration-line', 'underline')
      await page.mouse.move(0, 0)
      await expect(created).toHaveCSS('text-decoration-line', 'none')
    }
  }
})

test('attachments show creation dates before modified dates and sort each independently', async ({
  page,
}) => {
  await browseDatedAttachments(page)
  const headers = page.locator('#fileTable th')
  await expect(headers).toHaveText(['25', 'Name', 'Created', 'Modified', 'Size', 'Links'])
  const first = page.locator('#fileTable tbody tr').first()
  await expect(first.locator('td').nth(2)).toHaveText('—')
  await expect(first.locator('td').nth(3)).toContainText('2025')
  await headers.nth(2).click()
  await expect(headers.nth(2)).toHaveAttribute('aria-sort', 'ascending')
  await expect(page.locator('[data-file]').nth(1)).toHaveText('Map 25.png')
  await headers.nth(2).click()
  await expect(headers.nth(2)).toHaveAttribute('aria-sort', 'descending')
  await expect(first.locator('[data-file]')).toHaveText('Map 02.png')
  await expect(first.locator('td').nth(2)).toContainText('2024')
  await expect(first.locator('td').nth(3)).toHaveText('—')
  await headers.nth(3).click()
  await headers.nth(3).click()
  await expect(first.locator('[data-file]')).toHaveText('Map 25.png')
})

test.describe('4K display at 200% scaling', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })

  test('Medieval tiles the desk at native resolution on wide displays', async ({ page }) => {
    await selectTheme(page, 'Medieval')
    await page.setViewportSize({ width: 2560, height: 720 })
    const desk = await page.evaluate(async () => {
      const style = getComputedStyle(document.body)
      const oak = new Image()
      oak.src = style.backgroundImage.match(/url\("([^"]+oak\.webp)"\)/)![1]
      await oak.decode()
      const tile = document.createElement('div')
      tile.style.cssText = 'position: fixed; content: var(--deskGrain)'
      document.body.append(tile)
      const physicalWidth = tile.offsetWidth * devicePixelRatio
      tile.remove()
      return {
        physicalWidth,
        sourceWidth: oak.naturalWidth,
        size: style.backgroundSize.split(', ').at(-1),
        repeat: style.backgroundRepeat.split(', ').at(-1),
      }
    })
    expect(desk.physicalWidth).toBe(desk.sourceWidth)
    expect(desk.size).toBe('auto')
    expect(desk.repeat).toBe('repeat')
  })

  test('Medieval textures cover the book and attachment header at physical resolution', async ({
    page,
  }) => {
    await selectTheme(page, 'Medieval')
    await page.locator('#sidebar').click()
    const book = page.locator('main > section')
    await expect(book.locator('article')).toHaveCount(2)
    await page.mouse.move(0, 0)
    const expectTexture = async (element: Locator, file: string, pseudo?: string) => {
      const texture = await element.evaluate(
        async (target, { file, pseudo }) => {
          const image = new Image()
          const background = getComputedStyle(target, pseudo).backgroundImage
          image.src = Array.from(background.matchAll(/url\("([^"]+)"\)/g), (match) => match[1]).find(
            (url) => url.endsWith('/' + file),
          )!
          await image.decode()
          const bounds = target.getBoundingClientRect()
          return {
            background,
            width: image.naturalWidth,
            height: image.naturalHeight,
            physicalWidth: Math.ceil(bounds.width * devicePixelRatio),
            physicalHeight: Math.ceil(bounds.height * devicePixelRatio),
          }
        },
        { file, pseudo },
      )
      expect(texture.background).toContain('/' + file)
      expect(texture.width).toBeGreaterThanOrEqual(texture.physicalWidth)
      expect(texture.height).toBeGreaterThanOrEqual(texture.physicalHeight)
    }
    await expectTexture(book, 'binding.webp', '::before')
    await book.screenshot({ path: 'test-results/book-4k.png' })
    await page.setViewportSize({ width: 1280, height: 800 })
    await expectTexture(book, 'binding.webp', '::before')
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.locator('#sidebar').click()
    await browseDatedAttachments(page)
    await expectTexture(page.locator('#fileTable thead'), 'parchment.webp')
    await book.screenshot({ path: 'test-results/files-4k.png' })
  })
})

test('Medieval attachments keep square binding corners and an opaque parchment header', async ({
  page,
}) => {
  await browseDatedAttachments(page)
  const browser = page.locator('#fileBrowser')
  const header = page.locator('#fileTable thead')
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    await page.mouse.move(0, 0)
    await expect(header).toHaveCSS('background-image', /parchment\.webp/)
    for (const [width, height] of [
      [1280, 800],
      [1440, 520],
      [600, 860],
    ]) {
      await page.setViewportSize({ width, height })
      await browser.evaluate((element) => element.scrollTo(0, 0))
      const corners = await page
        .locator('main > section')
        .evaluate((section) =>
          ['::before', '::after'].map((side) =>
            getComputedStyle(section, side).borderImageWidth.split(' '),
          ),
        )
      expect(corners[0][0]).toBe(corners[0][3])
      expect(corners[1][0]).toBe(corners[1][1])
      expect(await browser.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      const bounds = (await header.boundingBox())!
      const clip = {
        x: Math.ceil(bounds.x) + 1,
        y: Math.ceil(bounds.y) + 1,
        width: Math.floor(bounds.width) - 4,
        height: Math.floor(bounds.height) - 4,
      }
      const before = await page.screenshot({ clip })
      await page
        .locator('main > section')
        .screenshot({ path: 'test-results/files-' + mode + width + '.png' })
      await browser.evaluate((element) => element.scrollTo(0, 125))
      await expect(browser).toHaveJSProperty('scrollTop', 125)
      expect((await page.screenshot({ clip })).equals(before)).toBe(true)
    }
  }
})

test('all attachment columns remain reachable on a phone-sized screen', async ({ page }) => {
  await browseDatedAttachments(page)
  await page.setViewportSize({ width: 360, height: 740 })
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    const file = page.locator('[data-file]').first()
    const references = page.locator('[data-refs]').first()
    await file.focus()
    await page.keyboard.press('ArrowRight')
    await expect(references).toBeFocused()
    await expect(references).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('ArrowLeft')
    await expect(file).toBeFocused()
    await expect(file).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    await expect(file).toBeFocused()
    await expect(file).toBeInViewport({ ratio: 1 })
  }
})

test('the sidebar counts all attachments in the active library regardless of the filter', async ({
  page,
}) => {
  const count = page.locator('#attachmentToggle .count')
  await expect(count).toHaveText('1')
  await page.locator('#attachmentToggle').click()
  await page.locator('#fileFilter').fill('no matches')
  await expect(page.locator('#fileTable th').first()).toHaveText('0')
  await expect(count).toHaveText('1')
  await page.locator('#backToNotes').click()
  await pressShortcut(page, 'nextLibrary')
  await expect(count).toHaveText('0')
})

async function browseLinkedAttachments(page: Page) {
  await page.evaluate(() => {
    const info = { size: 25, created: null, modified: 12345 }
    sessionStorage.setItem('attachmentLinks', 'yes')
    sessionStorage.setItem(
      'attachmentFiles',
      JSON.stringify({
        'Attachments/Maps/Site plan.pdf': info,
        'Attachments/Maps/Spare.txt': info,
        'Attachments/Spare.txt': info,
      }),
    )
  })
  await page.reload()
  await page.locator('#attachmentToggle').click()
}

test('attachment references reveal the note in its folder or in Bookmarks', async ({ page }) => {
  await browseLinkedAttachments(page)
  const references = page.locator('[data-refs][aria-label="2 notes"]')
  const plan = page.locator('#actions').getByRole('button', { name: 'Plan' })
  await references.click()
  await plan.click()
  await expect(page.locator('nav [data-tag="Team Work"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('Plan')
  await page.locator('.bookmark').click()
  await page.locator('#attachmentToggle').click()
  await references.click()
  await plan.click()
  await expect(page.locator('nav [data-section="bookmarks"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('Plan')
})

test('renaming a nested attachment updates Wikilinks and Markdown links while preserving code', async ({
  page,
}) => {
  await browseLinkedAttachments(page)
  const file = page.locator('[data-file][title="Attachments/Maps/Site plan.pdf"]')
  await file.press('Shift+F10')
  await expect(page.getByRole('menuitem', { name: 'Rename attachment' })).toBeFocused()
  await page.keyboard.press('Enter')
  const rename = page.getByRole('dialog', { name: 'Rename attachment' })
  const name = rename.getByRole('textbox', { name: 'Name' })
  await expect(name).toHaveValue('Site plan.pdf')
  await name.fill('New plan.pdf')
  await rename.getByRole('button', { name: 'Rename' }).click()
  await expect(rename).toHaveCount(0)
  await expect(file).toHaveCount(0)
  const renamed = page.locator('#fileTable tbody tr').filter({ hasText: 'New plan.pdf' })
  await expect(renamed.locator('[data-file]')).toHaveAttribute('title', 'Attachments/Maps/New plan.pdf')
  await expect(renamed.locator('[data-refs]')).toHaveAccessibleName('2 notes')
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toEqual({
    'A.md': '![[Attachments/Maps/New plan.pdf#page=2]] [[New plan.pdf|Map]]',
    'Team Work/Plan.md': '[Map](../Attachments/Maps/New%20plan.pdf)',
    'Z.md': '`[[Site plan.pdf]]` `[[Attachments/Spare.txt]]`',
  })
})

test('attachment renames reject collisions and stale references without changing either file', async ({
  page,
}) => {
  await browseLinkedAttachments(page)
  const file = page.locator('[data-file][title="Attachments/Maps/Site plan.pdf"]')
  await file.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Rename attachment' }).click()
  const rename = page.getByRole('dialog', { name: 'Rename attachment' })
  const name = rename.getByRole('textbox', { name: 'Name' })
  const apply = rename.getByRole('button', { name: 'Rename' })
  await name.fill('Spare.txt')
  await apply.click()
  await expect(rename.getByRole('alert')).toContainText('Already exists')
  await name.fill('New plan.pdf')
  await page.evaluate(() => {
    ;(window as any).libraries['/Notes']['Team Work/Plan.md'] = 'External edit'
  })
  await apply.click()
  await expect(page.getByText('Library changed. Review the attachments again.')).toBeVisible()
  await expect(file).toBeVisible()
  await expect(page.locator('[data-file]')).toHaveCount(3)
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toMatchObject({
    'A.md': '![[Attachments/Maps/Site plan.pdf#page=2]] [[Site plan.pdf|Map]]',
    'Team Work/Plan.md': 'External edit',
  })
})

test('deleting a linked attachment warns once per referring note and leaves the notes intact', async ({
  page,
}) => {
  await browseLinkedAttachments(page)
  const notes = () => page.evaluate(() => (window as any).libraries['/Notes'])
  const before = await notes()
  const file = page.locator('[data-file][title="Attachments/Maps/Site plan.pdf"]')
  const remove = page.getByRole('menuitem', { name: 'Delete attachment' })
  await file.press('Shift+F10')
  await expect(remove).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(remove).toBeFocused()
  await page.keyboard.press('Enter')
  const warning = page.locator('dialog')
  await expect(warning).toContainText('Attachments/Maps/Site plan.pdf')
  await expect(warning.getByRole('listitem')).toHaveText(['A.md', 'Team Work/Plan.md'])
  await expect(warning.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(file).toBeFocused()
  await expect(page.locator('[data-file]')).toHaveCount(3)

  await file.click({ button: 'right' })
  await remove.click()
  await warning.getByRole('button', { name: 'Move to trash' }).click()
  await expect(warning).toHaveCount(0)
  await expect(file).toHaveCount(0)
  await expect(page.locator('[data-file]')).toHaveCount(2)
  await expect(page.locator('#attachmentToggle .count')).toHaveText('2')
  expect(await notes()).toEqual(before)
})

test('clearing unreferenced attachments reviews all unused paths across filters', async ({ page }) => {
  await browseLinkedAttachments(page)
  await page.locator('#fileFilter').fill('Site plan')
  const file = page.locator('[data-file]')
  const clear = page.getByRole('menuitem', { name: 'Clear unreferenced attachments' })
  await file.click({ button: 'right' })
  await clear.click()
  const review = page.locator('dialog')
  await expect(review.getByRole('listitem')).toHaveText([
    'Attachments/Maps/Spare.txt',
    'Attachments/Spare.txt',
  ])
  const cancel = review.getByRole('button', { name: 'Cancel' })
  await expect(cancel).toBeFocused()
  await cancel.click()
  await expect(page.locator('#attachmentToggle .count')).toHaveText('3')

  await file.click({ button: 'right' })
  await clear.click()
  await review.getByRole('button', { name: 'Move to trash' }).click()
  await expect(review).toHaveCount(0)
  await expect(page.locator('#attachmentToggle .count')).toHaveText('1')
  await page.locator('#fileFilter').clear()
  await expect(file).toHaveAttribute('title', 'Attachments/Maps/Site plan.pdf')
  await file.click({ button: 'right' })
  await expect(clear).toBeDisabled()
})

test('cleanup stops if another note links an attachment after review', async ({ page }) => {
  await browseLinkedAttachments(page)
  await page.locator('[data-file]').first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Clear unreferenced attachments' }).click()
  await expect(page.locator('dialog')).toContainText('Attachments/Spare.txt')
  await page.evaluate(() => {
    ;(window as any).libraries['/Notes']['Z.md'] = '[[Attachments/Spare.txt]]'
  })
  await page.getByRole('button', { name: 'Move to trash' }).click()
  await expect(page.getByText('Library changed. Review the attachments again.')).toBeVisible()
  await expect(page.locator('[data-file]')).toHaveCount(3)
  await expect(page.locator('[data-refs].unused')).toHaveCount(1)
})

test('attachment actions wait for pending edits before checking references', async ({ page }) => {
  await page.evaluate(() => (window as any).locked.add('A.md'))
  await replaceNoteBody(page, ['See [[Example.txt]].'])
  await page.locator('#attachmentToggle').click()
  const file = page.locator('[data-file]')
  const remove = page.getByRole('menuitem', { name: 'Delete attachment' })
  await file.click({ button: 'right' })
  await remove.click()
  await expect(page.locator('#notice')).toContainText('A.md: Autosave paused')
  await expect(file).toBeVisible()
  await page.evaluate(() => (window as any).locked.clear())
  await file.click({ button: 'right' })
  await remove.click()
  await expect(page.getByRole('listitem')).toHaveText(['A.md'])
  await page.keyboard.press('Escape')
  await file.press('F2')
  const heading = page.getByRole('dialog', { name: 'Rename attachment' })
  await heading.getByRole('textbox').fill('Sample.txt')
  await heading.getByRole('button', { name: 'Rename' }).click()
  await expect(file).toHaveAttribute('title', 'Attachments/Sample.txt')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['A.md'])).toContain(
    'See [[Sample.txt]].',
  )
})

test('deleting one unused attachment respects a trash failure and works on retry', async ({ page }) => {
  await browseLinkedAttachments(page)
  const spare = page.locator('#fileTable tbody tr').filter({
    has: page.locator('[data-file][title="Attachments/Spare.txt"]'),
  })
  const remove = page.getByRole('menuitem', { name: 'Delete attachment' })
  await page.evaluate(() => (window as any).locked.add('Attachments/Spare.txt'))
  await spare.locator('td').first().click({ button: 'right' })
  await remove.click()
  await expect(page.locator('#notice')).toContainText('Trash unavailable')
  await expect(page.locator('[data-file]')).toHaveCount(3)
  await page.evaluate(() => (window as any).locked.clear())
  await spare.locator('td').first().click({ button: 'right' })
  await remove.click()
  await expect(spare).toHaveCount(0)
  await expect(page.locator('[data-file]')).toHaveCount(2)
})

async function prepareAttachment(page: Page, filename: string, data: string) {
  await page.evaluate(
    ({ filename, data }) => {
      sessionStorage.setItem('testFile', 'Attachments/' + filename)
      sessionStorage.setItem('testData', data)
    },
    { filename, data },
  )
  await page.reload()
}

async function openAttachment(page: Page, filename: string, data: string) {
  await prepareAttachment(page, filename, data)
  await page.locator('#attachmentToggle').click()
  const file = page.locator('[data-file]')
  await file.click()
  return file
}

test('images fit the viewer with only the three zoom controls centered', async ({ page }) => {
  await openAttachment(
    page,
    'Portrait.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200"/>',
  )
  const tools = page.locator('#fileTools')
  const image = page.locator('#fileCanvas img')
  const reset = tools.getByRole('button', { name: /Reset zoom/ })
  await expect(tools.getByRole('button')).toHaveCount(3)
  await expect(reset).toHaveText('100%')

  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(async () => {
      const viewer = (await page.locator('#fileCanvas').boundingBox())!
      const picture = (await image.boundingBox())!
      const controls = (await tools.locator('div').boundingBox())!
      expect(controls.x + controls.width / 2).toBeCloseTo(width / 2, 0)
      expect(picture.width).toBeCloseTo(Math.min(viewer.width, (viewer.height * 2) / 3), 0)
      expect(picture.height).toBeCloseTo(picture.width * 1.5, 0)
    }).toPass({ timeout: 3000 })
  }

  const fittedWidth = (await image.boundingBox())!.width
  await tools.getByRole('button', { name: 'Zoom in' }).click()
  await expect(reset).toHaveText('125%')
  await page.keyboard.press('F11')
  const viewer = page.locator('#fileViewer')
  await expect(viewer).toHaveCSS('width', '360px')
  await expect(viewer).toHaveCSS('height', '800px')
  await expect(reset).toHaveText('125%')
  await viewer.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-fullscreen')
  await expect(reset).toHaveText('125%')
  expect((await image.boundingBox())!.width).toBeGreaterThan(fittedWidth)
  await reset.click()
  await expect(reset).toHaveText('100%')
  await expect.poll(async () => (await image.boundingBox())!.width).toBeCloseTo(fittedWidth, 0)
})

test('PDF fit modes track page and viewer dimensions until zoom is adjusted or reset', async ({
  page,
}) => {
  const pdf = new jsPDF({ unit: 'pt', format: [450, 675] })
  pdf.addPage([900, 450], 'landscape')
  const file = await openAttachment(page, 'Guide.pdf', pdf.output())
  const viewer = page.locator('#fileViewer')
  const reset = viewer.getByRole('button', { name: /Reset zoom/ })
  const fitPage = viewer.getByRole('button', { name: 'Fit page' })
  const fitWidth = viewer.getByRole('button', { name: 'Fit width' })
  const canvas = viewer.locator('canvas')

  async function expectFit(width: number, height: number, mode: 'width' | 'page') {
    await expect(mode === 'width' ? fitWidth : fitPage).toHaveAttribute('aria-pressed', 'true')
    await expect(async () => {
      const area = await viewer.locator('#fileCanvas').evaluate((element) => ({
        width: element.clientWidth,
        height: element.clientHeight,
      }))
      const dimensions = await canvas.boundingBox()
      const scale =
        mode === 'width' ? area.width / width : Math.min(area.width / width, area.height / height)
      expect(dimensions!.width).toBeCloseTo(width * scale, 0)
      expect(dimensions!.height).toBeCloseTo(height * scale, 0)
      expect(parseFloat(await reset.innerText())).toBeCloseTo(scale * 100, 2)
    }).toPass({ timeout: 3000 })
  }

  await expectFit(600, 900, 'width')
  const counter = viewer.getByText('1 / 2', { exact: true })
  await expect(counter).toHaveCSS('user-select', 'none')
  await counter.dblclick()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('')
  await fitPage.click()
  await expectFit(600, 900, 'page')
  await page.keyboard.press('ArrowRight')
  await expectFit(1200, 600, 'page')
  await expect(viewer.getByText('2 / 2', { exact: true })).toBeVisible()
  await page.keyboard.press('F11')
  await expect(viewer).toHaveCSS('width', '1280px')
  await expect(viewer).toHaveCSS('height', '800px')
  await expectFit(1200, 600, 'page')
  await page.keyboard.press('F11')
  await expect(viewer).toHaveCSS('width', '890px')
  await expectFit(1200, 600, 'page')
  await page.keyboard.press('ArrowLeft')
  await page.setViewportSize({ width: 400, height: 800 })
  await expectFit(600, 900, 'page')
  await fitWidth.click()
  await expectFit(600, 900, 'width')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expectFit(600, 900, 'width')
  const fittedWidth = (await canvas.boundingBox())!.width
  await viewer.getByRole('button', { name: 'Zoom in' }).click()
  await expect(fitWidth).toHaveAttribute('aria-pressed', 'false')
  await expect(canvas).toHaveCSS('width', fittedWidth + 150 + 'px')
  await fitPage.click()
  await expectFit(600, 900, 'page')
  await reset.click()
  await expect(fitPage).toHaveAttribute('aria-pressed', 'false')
  await expect(reset).toHaveText('100%')
  await expect(canvas).toHaveCSS('width', '600px')
  await viewer.getByRole('button', { name: 'Zoom out' }).click()
  await expect(reset).toHaveText('75%')
  await page.keyboard.press('Escape')
  await expect(file).toBeFocused()
})

test('replace review, undo, search and attachments', async ({ page }) => {
  await pressShortcut(page, 'replace')
  await page.locator('#find').fill('short')
  await page.locator('#replacement').fill('long')
  await page.getByRole('button', { name: 'Replace all' }).click()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.locator('.prose')).toContainText('long paragraph')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.prose')).toContainText('short paragraph')
  await page.keyboard.press('Escape')
  await pressShortcut(page, 'search')
  await page.getByRole('searchbox').fill('Agenda')
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await page.locator('#attachmentToggle').click()
  await page.locator('[data-file]').click()
  await expect(page.locator('pre')).toHaveText('<html>literal</html>')
  await page.keyboard.press('F11')
  await expect(page.locator('#fileViewer')).toHaveCSS('width', '1280px')
  await page.keyboard.press('Escape')
  await expect(page.locator('#fileViewer')).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-fullscreen')
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).not.toHaveAttribute('data-fullscreen')
  await page.locator('#backToNotes').click()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
})

test('Medieval handwriting covers the switcher, top-level sidebar items and all sidebar counts', async ({
  page,
}) => {
  await selectTheme(page, 'Medieval')
  const switcher = page.getByRole('combobox', { name: 'Switch library' })
  const section = page.locator('nav [data-section="all"]')
  for (const label of [switcher, section, page.locator('#attachmentToggle')]) {
    await expect(label).toHaveCSS('font-family', /Caveat/)
  }
  for (const count of await page.locator('nav .count').all()) {
    await expect(count).toHaveCSS('font-family', /Caveat/)
  }
  for (const row of [
    '[data-path="A.md"]',
    '[data-path="Z.md"]',
    '[data-tag="Team Work"]',
    '[data-tag="Strategy"]',
  ]) {
    await expect(page.locator(`nav ${row} .treeLabel`)).toHaveCSS('font-family', 'system-ui')
  }
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready
      return Array.from(document.fonts).some(
        (font) => font.family === 'Caveat' && font.status === 'loaded',
      )
    }),
  ).toBe(true)
  await expect(page.locator('.noteTitle')).not.toHaveCSS('font-family', /Caveat/)

  await switcher.click()
  const picker = page.getByRole('listbox', { name: 'Switch library' })
  await expect(picker.getByRole('option').first()).toHaveCSS('font-family', 'system-ui')
  await page.keyboard.press('Escape')
  await pressShortcut(page, 'settings')
  await expect(page.getByRole('tab', { name: 'Themes' })).not.toHaveCSS('font-family', /Caveat/)
  await page.keyboard.press('Escape')

  await selectTheme(page, 'Modern')
  await expect(switcher).not.toHaveCSS('font-family', /Caveat/)
  await expect(section).not.toHaveCSS('font-family', /Caveat/)
  await expect(section.locator('.count')).toHaveCSS('font-family', 'system-ui')
})

test('Medieval keeps the paper edges visible on resized and collapsed sidebars', async ({ page }) => {
  const sidebar = page.locator('aside')
  const divider = page.getByRole('separator', { name: 'Resize sidebar' })
  async function expectPaperOnWood() {
    await expect(sidebar).toHaveCSS('background-image', /oak\.webp/)
    const paper = await sidebar.evaluate((panel) => {
      const style = getComputedStyle(panel, '::after')
      const shadow = getComputedStyle(panel, '::before')
      return {
        image: style.borderImageSource,
        shadowImage: shadow.borderImageSource,
        shadowFilter: shadow.filter,
        right: parseFloat(style.right),
        bottom: parseFloat(style.bottom),
      }
    })
    expect(paper.image).toContain('sidebar-paper.webp')
    expect(paper.shadowImage).toBe(paper.image)
    expect(paper.shadowFilter).toContain('blur(')
    expect(paper.right).toBeGreaterThan(0)
    expect(paper.bottom).toBeGreaterThan(0)
  }
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    await expect(page.locator('body')).toHaveCSS('background-image', /oak\.webp/)
    await divider.hover()
    await page.mouse.down()
    const width = mode === 'Light' ? 600 : 202
    await page.mouse.move(width, 400)
    await page.mouse.up()
    await expect(sidebar).toHaveCSS('width', width + 'px')
    await expectPaperOnWood()
    const attachments = sidebar.locator('#attachmentToggle')
    expect(await attachments.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true)
    const margins = await sidebar.evaluate((panel) => {
      const sheet = getComputedStyle(panel, '::after')
      const trim = parseFloat(sheet.getPropertyValue('--paperTrim'))
      const paperRight = panel.clientWidth - parseFloat(sheet.right) - trim
      return ['.tools', '.line', 'nav .treeTop'].map((selector) => {
        const bounds = panel.querySelector(selector)!.getBoundingClientRect()
        return { left: bounds.left, right: paperRight - bounds.right }
      })
    })
    for (const { left, right } of margins) {
      expect(left).toBeGreaterThanOrEqual(12)
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1)
    }
    await page.locator('#sidebar').click()
    await expect(sidebar).toHaveCSS('width', '62px')
    await expectPaperOnWood()
    await page.locator('#sidebar').click()
    await expect(sidebar).toHaveCSS('width', width + 'px')
  }
})

test('the wood grain continues into the notch above the Medieval spine', async ({ page }) => {
  const book = page.locator('main > section')
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    await expect(book.locator('article')).toHaveCount(2)
    const background = await book.evaluate(
      (section) => getComputedStyle(section, '::before').backgroundImage,
    )
    expect(background).toContain('/compact-binding.webp')
    const bounds = (await book.boundingBox())!
    const clip = {
      x: Math.round(bounds.x + bounds.width / 2) - 3,
      y: Math.ceil(bounds.y) - 16,
      width: 6,
      height: 22,
    }
    const notch = await page.screenshot({ clip })
    const desk = await page.screenshot({ clip, style: 'main > section { visibility: hidden }' })
    expect(notch.equals(desk)).toBe(true)
  }
})

test('Medieval light mode brightens only the parchment between the leather edges', async ({ page }) => {
  await selectTheme(page, 'Medieval')
  for (const width of [1280, 600]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.locator('article')).toHaveCount(width > 800 ? 2 : 1)
    const book = (await page.locator('main > section').boundingBox())!
    const strip = (fraction: number) =>
      page.screenshot({
        clip: {
          x: Math.round(book.x + book.width * 0.15),
          y: Math.round(book.y + book.height * fraction),
          width: Math.floor(book.width * 0.7),
          height: 4,
        },
      })
    const top = await strip(0.02)
    const bottom = await strip(0.98)
    const parchment = await strip(0.5)
    await page.evaluate(() => document.documentElement.style.setProperty('--pageShade', 'none'))
    expect(top.equals(await strip(0.02))).toBe(true)
    expect(bottom.equals(await strip(0.98))).toBe(true)
    expect(parchment.equals(await strip(0.5))).toBe(false)
    await page.evaluate(() => document.documentElement.style.removeProperty('--pageShade'))
  }
})

test('the selected sidebar note stands out more than its folder in both themes', async ({ page }) => {
  await page.locator('nav [data-tag="Team Work"]').click()
  for (const theme of ['Modern', 'Medieval']) {
    for (const mode of ['Light', 'Dark']) {
      await selectTheme(page, theme, mode)
      const [rail, folder, note] = await page.evaluate(() => {
        const context = document.createElement('canvas').getContext('2d')!
        return ['aside', 'nav [data-tag="Team Work"]', 'nav [aria-current="page"]'].map((selector) => {
          context.fillStyle = getComputedStyle(document.querySelector(selector)!).backgroundColor
          context.fillRect(0, 0, 1, 1)
          const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
          return red + green + blue
        })
      })
      expect(folder).not.toBe(rail)
      expect(Math.abs(note - rail)).toBeGreaterThan(Math.abs(folder - rail))
    }
  }
})

test('Modern palettes recolor the desk and preview without changing layout or syntax', async ({
  page,
}) => {
  await replaceNoteBody(page, ['~~~js', 'const total = 42', '~~~'])
  await expect(page.locator('.paper .codeKeyword')).toHaveText('const')
  await page.locator('.bookmark').click()
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Themes' }).click()
  const picker = page.getByRole('combobox', { name: 'Color palette' })
  await expect(picker).toHaveValue('green')
  const names = ['Green', 'Red', 'Blue', 'Yellow', 'Purple', 'Brown', 'Gray']
  await expect(picker.locator('option')).toHaveText(names)
  const appearance = await page.locator('.modePair').boundingBox()
  expect((await picker.boundingBox())!.x).toBeGreaterThan(appearance!.x + appearance!.width)
  for (const mode of ['Light', 'Dark']) {
    await page.getByRole('radio', { name: mode }).check()
    const samples = []
    for (const name of names) {
      await picker.selectOption(name.toLowerCase())
      const sample = await page.evaluate(() => {
        const style = (selector: string) => getComputedStyle(document.querySelector(selector)!)
        const note = style('.paper')
        const colors: Record<string, string> = {
          desk: style('body').backgroundColor,
          paper: style('main > section').backgroundColor,
          text: note.color,
          border: style('aside').borderRightColor,
          selection: style('nav [aria-current="page"]').backgroundColor,
          button: style('.modePair input:checked + span').backgroundColor,
          bookmark: style('.bookmark.yes').backgroundColor,
          preview: style('.swatch.modern').backgroundColor,
          error: style('body').getPropertyValue('--danger'),
          warning: style('body').getPropertyValue('--warnBg'),
        }
        const context = document.createElement('canvas').getContext('2d')!
        const grayscale = Object.values(colors).every((color) => {
          context.fillStyle = color
          context.fillRect(0, 0, 1, 1)
          const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
          return red === green && green === blue
        })
        return {
          colors,
          grayscale,
          layout: [note.font, note.margin, note.padding, note.width, note.height],
          keyword: style('.paper .codeKeyword').color,
          medieval: style('.swatch.medieval').backgroundImage,
        }
      })
      expect(sample.grayscale).toBe(name === 'Gray')
      expect(sample.keyword).toBe(mode === 'Light' ? 'rgb(99, 58, 154)' : 'rgb(222, 185, 255)')
      if (name === 'Green')
        await expect(page.locator('.bookmark.yes')).toHaveCSS(
          'background-color',
          mode === 'Light' ? 'rgb(172, 119, 72)' : 'rgb(183, 121, 65)',
        )
      samples.push(sample)
      if (name === 'Blue') await page.screenshot({ path: 'test-results/palette-' + mode + '.png' })
    }
    expect(samples[0].colors.desk).toBe(mode === 'Light' ? 'rgb(238, 237, 230)' : 'rgb(21, 29, 27)')
    for (const sample of samples) {
      expect(sample.layout).toEqual(samples[0].layout)
      expect(sample.medieval).toEqual(samples[0].medieval)
    }
    for (const key of Object.keys(samples[0].colors)) {
      expect(new Set(samples.map((sample) => sample.colors[key])).size, key).toBe(names.length)
    }
  }
})

test('Modern remembers each library’s palette through Medieval and restart', async ({ page }) => {
  const html = page.locator('html')
  const picker = page.getByRole('combobox', { name: 'Color palette' })
  const preview = page.locator('.swatch.modern')
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Themes' }).click()
  await picker.selectOption('gray')
  await expect(html).toHaveAttribute('data-palette', 'gray')
  const library = page.getByRole('dialog').getByRole('combobox', { name: 'Library' })
  await library.selectOption('/Other')
  await expect(picker).toHaveValue('green')
  await picker.selectOption('blue')
  await page.getByRole('radio', { name: 'Dark' }).check()
  const blue = await preview.evaluate((element) => getComputedStyle(element).backgroundColor)
  await expect(html).toHaveAttribute('data-palette', 'gray')
  await expect(html).toHaveAttribute('data-mode', 'light')
  await library.selectOption('/Notes')
  await expect(picker).toHaveValue('gray')
  await page.getByRole('radio', { name: 'Medieval' }).check()
  await expect(picker).toHaveCount(0)
  await expect(html).not.toHaveAttribute('data-palette')
  await page.keyboard.press('Escape')
  await pressShortcut(page, 'nextLibrary')
  await expect(html).toHaveAttribute('data-palette', 'blue')
  await expect(page.locator('body')).toHaveCSS('background-color', blue)
  await pressShortcut(page, 'nextLibrary')
  await expect(html).toHaveAttribute('data-theme', 'medieval')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'medieval')
  await selectTheme(page, 'Modern')
  await expect(html).toHaveAttribute('data-palette', 'gray')
  await pressShortcut(page, 'nextLibrary')
  await expect(html).toHaveAttribute('data-palette', 'blue')
  await expect(html).toHaveAttribute('data-mode', 'dark')
})

test('the German palette dropdown fits a narrow window and supports keyboard selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await pressShortcut(page, 'settings')
  await page.getByLabel('Language').selectOption('de')
  await page.getByRole('tab', { name: 'Designs' }).click()
  const picker = page.getByRole('combobox', { name: 'Farbpalette' })
  await expect(picker.locator('option')).toHaveText([
    'Grün',
    'Rot',
    'Blau',
    'Gelb',
    'Violett',
    'Braun',
    'Grau',
  ])
  await picker.click()
  await expect(page.getByRole('listbox', { name: 'Farbpalette' })).toBeInViewport({ ratio: 1 })
  await picker.press('End')
  await picker.press('Enter')
  await expect(picker).toHaveValue('gray')
  await expect(picker).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: 'test-results/palette-narrow.png' })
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
  await pressShortcut(page, 'settings')
  await expect(page.getByRole('tab', { name: 'General' })).toBeFocused()
  await page.getByLabel('Language').selectOption('de')
  await expect(page.getByRole('tab', { name: 'Allgemein' })).toBeVisible()
})

for (const [code, option, language, settings, general, notes, system] of [
  ['fr', 'Français', 'Langue', 'Paramètres', 'Général', 'Toutes les notes', 'Système · English'],
  ['it', 'Italiano', 'Lingua', 'Impostazioni', 'Generali', 'Tutte le note', 'Sistema · English'],
]) {
  test(`${option} applies immediately and survives a restart`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await pressShortcut(page, 'settings')
    await page.getByRole('combobox', { name: 'Language' }).click()
    const menu = page.getByRole('listbox', { name: 'Language' })
    await expect(menu).toBeInViewport({ ratio: 1 })
    const choice = menu.getByRole('option', { name: option })
    await expect(choice).toHaveAttribute('lang', code)
    await choice.click()
    const dialog = page.getByRole('dialog', { name: settings })
    await expect(dialog.getByRole('tab', { name: general })).toBeVisible()
    await expect(dialog.getByText(system)).toBeVisible()
    await expect(dialog.getByRole('combobox', { name: language })).toHaveValue(code)
    for (const panel of ['#prefMenu', '#prefContent']) {
      expect(await page.locator(panel).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(
        true,
      )
    }
    await page.keyboard.press('Escape')
    await expect(page.locator('#heading')).toHaveText(notes)
    await expect(page.locator('.rendered h2')).toHaveText('Decisions')
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.language),
      )
      .toBe(code)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', code)
    await expect(page.locator('#heading')).toHaveText(notes)
  })
}

test('French replacement counts and actions fit a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await pressShortcut(page, 'settings')
  await page.getByLabel('Language').selectOption('fr')
  await page.keyboard.press('Escape')
  await pressShortcut(page, 'replace')
  const dialog = page.getByRole('dialog', { name: 'Remplacer' })
  await dialog.getByLabel('Rechercher').fill('Review')
  await expect(dialog.getByText('1 occurrence · 1 fichier')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Tout remplacer' })).toBeInViewport({ ratio: 1 })
})

test('changing language refreshes editor controls without losing task edits or undo history', async ({
  page,
}) => {
  await page.getByRole('checkbox', { name: 'Review' }).check()
  await expect(page.getByRole('button', { name: 'Remove task' })).toBeVisible()
  await pressShortcut(page, 'settings')
  await page.getByLabel('Language').selectOption('it')
  await page.keyboard.press('Escape')
  const editor = page.getByRole('textbox', { name: 'Nota', exact: true })
  await expect(editor.getByRole('button', { name: 'Elimina attività' })).toBeVisible()
  await editor.focus()
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('checkbox', { name: 'Review' })).not.toBeChecked()
})

test('system language follows regional changes unless a language is selected', async ({ page }) => {
  async function changeLocale(locale: string) {
    await page.evaluate((language) => {
      Object.defineProperty(navigator, 'language', { value: language, configurable: true })
      window.dispatchEvent(new Event('languagechange'))
    }, locale)
  }
  await pressShortcut(page, 'settings')
  await changeLocale('fr-CH')
  await expect(page.getByText('Système · Français')).toBeVisible()
  await expect(page.getByLabel('Langue').locator('option')).toHaveText([
    'Système',
    'English',
    'Deutsch',
    'Français',
    'Italiano',
  ])
  await changeLocale('it-CH')
  await expect(page.getByText('Sistema · Italiano')).toBeVisible()
  await page.getByLabel('Lingua').selectOption('fr')
  await changeLocale('es-ES')
  await expect(page.getByText('Système · English')).toBeVisible()
  await page.getByLabel('Langue').selectOption('system')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})

test('edit preview and rename with incoming links', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await expect(page.locator('.cm-line').first()).toContainText('## Decisions')
  await page.keyboard.press('End')
  await page.keyboard.type(' here')
  await page.keyboard.press('Escape')
  await expect(page.locator('.rendered h2')).toHaveText('Decisions here')
  await page.locator('.noteTitle').click()
  await page.locator('.titleField').fill('New name')
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('New name')
  await expect(page.locator('.backlinks button')).toHaveText('Plan')
})

test('autosave lists locked notes together after ten retries and retries each file separately', async ({
  page,
}) => {
  await page.clock.install()
  await page.evaluate(() => {
    const { locked } = window as any
    locked.add('A.md')
    locked.add('Team Work/Plan.md')
  })
  await replaceNoteBody(page, ['## First draft'])
  await page.locator('#next').click()
  await replaceNoteBody(page, ['## Second draft'])
  await page.locator('#next').click()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await page.clock.fastForward(500)
  const warning = page.getByRole('alertdialog', { name: 'Unsaved notes' })
  const attempts = () => page.evaluate(() => (window as any).saveAttempts)
  for (let retry = 1; retry <= 10; retry++) {
    expect(await attempts()).toHaveLength(retry * 2)
    await expect(warning).toHaveCount(0)
    await page.clock.fastForward(5000)
  }
  await expect(warning.getByRole('listitem')).toHaveCount(2)
  await expect(warning.getByRole('button', { name: 'Keep editing' })).toBeFocused()
  await page.clock.fastForward(15000)
  expect(await attempts()).toHaveLength(22)
  await page.keyboard.press('Escape')
  await expect(warning).toHaveCount(0)
  await page.locator('#prev').click()
  await expect(page.locator('.reading [role="alert"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Unsaved notes (2)' }).click()
  const first = warning.getByRole('listitem').filter({ hasText: 'A.md' })
  await first.getByRole('button', { name: 'Retry' }).click()
  await expect(first).toContainText('Access is denied')
  await page.evaluate(() => (window as any).locked.delete('A.md'))
  await first.getByRole('button', { name: 'Retry' }).click()
  await expect(first).toHaveCount(0)
  await expect(warning).toContainText('Team Work/Plan.md')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['A.md'])).toContain('First draft')
  await page.evaluate(() => (window as any).locked.clear())
  await warning.getByRole('button', { name: 'Retry' }).click()
  await expect(warning).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Unsaved notes/ })).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['Team Work/Plan.md'])).toContain(
    'Second draft',
  )
})

async function openLockedNote(page: Page) {
  await page.evaluate(() => sessionStorage.setItem('nativeWindow', 'yes'))
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.evaluate(() => (window as any).locked.add('A.md'))
  await replaceNoteBody(page, ['## Important changes'])
}

async function requestWindowClose(page: Page) {
  if (await page.locator('#winClose').isVisible()) await page.locator('#winClose').click()
  else await page.evaluate(() => (window as any).__TAURI_INTERNALS__.invoke('plugin:window|close'))
}

test('closing during retries shows unsaved notes and waits for a successful save', async ({ page }) => {
  await openLockedNote(page)
  await expect.poll(() => page.evaluate(() => (window as any).saveAttempts)).toEqual(['A.md'])
  await page.locator('#next').click()
  await requestWindowClose(page)
  const warning = page.getByRole('alertdialog', { name: 'Unsaved notes' })
  await expect(warning).toContainText('A.md')
  await expect(warning.getByRole('button', { name: 'Keep editing' })).toBeFocused()
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => sessionStorage.getItem('destroyed'))).toBeNull()
  await requestWindowClose(page)
  await page.evaluate(() => (window as any).locked.clear())
  await warning.getByRole('button', { name: 'Retry' }).click()
  await expect(warning).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['A.md'])).toContain(
    'Important changes',
  )
  await requestWindowClose(page)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('destroyed'))).toBe('yes')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('drafts')!).value)).toEqual({})
})

test('exit can keep local drafts only after writing them and restores them on restart', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('failWrite', 'drafts'))
  await openLockedNote(page)
  await requestWindowClose(page)
  const warning = page.getByRole('alertdialog')
  const keep = warning.getByRole('button', { name: 'Close and keep drafts' })
  await keep.click()
  await expect(warning.getByRole('alert')).toContainText('Disk full')
  expect(await page.evaluate(() => sessionStorage.getItem('destroyed'))).toBeNull()
  await page.evaluate(() => sessionStorage.removeItem('failWrite'))
  await keep.click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('destroyed'))).toBe('yes')
  await page.reload()
  await expect(page.locator('.rendered h2')).toHaveText('Important changes')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['A.md'])).toContain(
    'Important changes',
  )
})

test('autosave retry on exit protects missing and externally changed files', async ({ page }) => {
  await openLockedNote(page)
  await pressShortcut(page, 'settings')
  await page.getByLabel('Language').selectOption('de')
  await page.keyboard.press('Escape')
  await requestWindowClose(page)
  const warning = page.getByRole('alertdialog', { name: 'Ungespeicherte Notizen' })
  await expect(warning.getByRole('button', { name: 'Weiter bearbeiten' })).toBeFocused()
  await page.evaluate(() => {
    const { libraries, locked } = window as any
    locked.clear()
    delete libraries['/Notes']['A.md']
  })
  const retry = warning.getByRole('button', { name: 'Erneut versuchen' })
  await retry.click()
  await expect(warning).toContainText('Datei fehlt')
  await page.evaluate(() => {
    ;(window as any).libraries['/Notes']['A.md'] = 'Changed elsewhere'
  })
  await retry.click()
  await warning.getByRole('button', { name: 'Konflikt lösen' }).click()
  await page.getByRole('button', { name: 'Dateiversion übernehmen' }).click()
  await expect(warning).toHaveCount(0)
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.locator('.prose')).toHaveText('Changed elsewhere')
  expect(await page.evaluate(() => sessionStorage.getItem('recovered'))).toContain('Important changes')
  expect(await page.evaluate(() => sessionStorage.getItem('destroyed'))).toBeNull()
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
  expect(await page.evaluate(() => sessionStorage.getItem('recovered'))).toContain('new edits')
})
test('Medieval pinning adds a brass pin to the satin ribbon and keeps the sidebar icon', async ({
  page,
}) => {
  const ribbon = page.locator('.bookmark')
  const ribbonStyle = () =>
    ribbon.evaluate((element) => {
      const fabric = getComputedStyle(element, '::before')
      const ribbon = getComputedStyle(element)
      return {
        background: fabric.background,
        top: fabric.top,
        shadow: ribbon.filter,
        rotate: ribbon.rotate,
        origin: ribbon.transformOrigin,
      }
    })
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    const placeholder = await ribbonStyle()
    expect(placeholder.background).not.toContain('ribbon-weave.svg')
    expect(placeholder.rotate).toBe('2deg')
    await page.keyboard.press('ControlOrMeta+Shift+b')
    await expect(ribbon).toHaveAttribute('aria-pressed', 'true')
    const unpinned = await ribbonStyle()
    expect(unpinned.background).toContain('ribbon-weave.svg')
    expect(parseFloat(unpinned.top)).toBeLessThan(0)
    expect(unpinned.shadow).toContain('drop-shadow')
    expect(unpinned.rotate).toBe(placeholder.rotate)
    expect(unpinned.origin).toBe(placeholder.origin)
    await page.keyboard.press('ControlOrMeta+Shift+h')
    await expect(ribbon).toHaveAccessibleName('Remove bookmark and unpin')
    expect(await ribbonStyle()).toEqual(unpinned)
    await expect(ribbon.locator('img')).toBeVisible()
    await ribbon.locator('img').evaluate((pin: HTMLImageElement) => pin.decode())
    await expect(page.locator('nav [data-path="A.md"] .lucide-pin')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Shift+h')
    await expect(ribbon).toHaveAccessibleName('Remove bookmark')
    await expect(ribbon.locator('img')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Shift+b')
  }
})

test('bookmark shortcuts and labels in English and German', async ({ page }) => {
  const section = page.locator('[data-section="bookmarks"]')
  const ribbon = page.locator('.bookmark')
  await expect(section).toContainText('Bookmarks')
  await expect(ribbon).toHaveAccessibleName('Add bookmark')
  await page.keyboard.press('ControlOrMeta+Shift+b')
  await expect(ribbon).toHaveAccessibleName('Remove bookmark')
  await pressShortcut(page, 'settings')
  await page.getByLabel('Language').selectOption('de')
  await page.keyboard.press('Escape')
  await expect(section).toContainText('Lesezeichen')
  await expect(ribbon).toHaveAccessibleName('Lesezeichen entfernen')
  await ribbon.click()
  await expect(ribbon).toHaveAccessibleName('Lesezeichen setzen')
  await page.keyboard.press('Alt+1')
  await expect(section).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('Keine Lesezeichen').first()).toBeVisible()
})

test('dragging bookmarks changes reading order per library and preserves the home pin', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('sharedNoteNames', 'yes'))
  await page.reload()
  const row = (path: string) => page.locator('nav [data-path="' + path + '"]')
  const titles = page.locator('nav .inlineNotes .treeLabel')
  const bookmarks = page.locator('[data-section="bookmarks"]')
  await row('A.md').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Pin as home/ }).click()
  await page.locator('#next').click()
  await page.locator('.bookmark').click()
  await page.locator('#next').click()
  await page.locator('.bookmark').click()
  await bookmarks.click()
  await expect(titles).toHaveText(['A', 'Plan', 'Z'])

  await row('A.md').locator('.bookmarkHandle').dragTo(row('Z.md'))
  await expect(titles).toHaveText(['Plan', 'Z', 'A'])
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(page.locator('.bookmark.home')).toBeVisible()
  await row('Z.md').dragTo(row('Team Work/Plan.md'))
  await expect(titles).toHaveText(['Z', 'Plan', 'A'])
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.locator('#prev').click()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await page.locator('#next').click()
  await expect(page.locator('.noteTitle')).toHaveText('A')

  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.rendered')).toContainText('Another A.')
  await page.locator('.bookmark').click()
  await row('Z.md').click()
  await page.locator('.bookmark').click()
  await bookmarks.click()
  await expect(titles).toHaveText(['A', 'Z'])
  await pressShortcut(page, 'nextLibrary')
  await expect(titles).toHaveText(['Z', 'Plan', 'A'])
  await page.reload()
  await expect(titles).toHaveText(['Z', 'Plan', 'A'])
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect(page.locator('.bookmark.home')).toBeVisible()
  await pressShortcut(page, 'nextLibrary')
  await expect(titles).toHaveText(['A', 'Z'])
})

test('bookmark drag feedback clears when a drag is cancelled or dropped outside the list', async ({
  page,
}) => {
  await page.locator('.bookmark').click()
  const last = page.locator('nav [data-path="Z.md"]')
  await last.click()
  await page.locator('.bookmark').click()
  await page.locator('[data-section="bookmarks"]').click()
  const first = page.locator('nav [data-path="A.md"]')
  await previewReorder(first, last, 'A')
  await expect(last).toHaveAttribute('data-drop', 'after')
  const preview = page.locator('.orderPreview')
  await page.mouse.move(160, 270)
  await expect(preview).toHaveCSS('left', '172px')
  await expect(preview).toHaveCSS('top', '280px')
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
  await page.mouse.up()
  await expect(page.locator('nav [data-drop]')).toHaveCount(0)
  await first.dragTo(page.locator('[data-section="recent"]'))
  await expect(page.locator('nav .inlineNotes .treeLabel')).toHaveText(['A', 'Z'])
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await last.click()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect(preview).toHaveCount(0)
  await page.locator('[data-section="all"]').click()
  await expect(page.locator('nav .bookmarkHandle')).toHaveCount(0)
})

test('sidebar notes keep the title preview when moving to a folder and applying a tag', async ({
  page,
}) => {
  const preview = page.locator('.orderPreview')
  const folder = page.locator('nav [data-tag="Empty"]')
  const tag = page.locator('nav [data-tag="Strategy"]')
  async function dragNote(path: string, destination: Locator) {
    await page.locator('nav [data-path="' + path + '"]').hover()
    await page.mouse.down()
    await destination.hover({ force: true })
    await expect(preview).toBeVisible()
    await expect(preview).toHaveText('Z')
    await expect(preview.locator('svg')).toHaveCount(0)
    await expect(destination).toHaveClass(/dropTarget/)
    await expect(destination).toHaveAttribute('aria-expanded', 'true')
    await page.mouse.up()
    await expect(preview).toHaveCount(0)
  }
  await dragNote('Z.md', folder)
  const savedNote = () => page.evaluate(() => (window as any).libraries['/Notes']['Empty/Z.md'])
  await expect.poll(savedNote).toBe('Last page.')
  await folder.click()
  await dragNote('Empty/Z.md', tag)
  await expect.poll(savedNote).toContain('Strategy')
  await tag.click()
  await dragNote('Empty/Z.md', page.locator('nav [data-tag="Team Work"]'))
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Team Work/Z.md']))
    .toContain('Strategy')
})

for (const section of ['bookmarks', 'recent']) {
  test(
    'dragging from ' + section + ' over All notes reveals tag targets and keeps the preview',
    async ({ page }) => {
      if (section === 'bookmarks') await page.locator('.bookmark').click()
      const last = page.locator('nav [data-path="Z.md"]')
      await last.click()
      if (section === 'bookmarks') await page.locator('.bookmark').click()
      await page.locator('[data-section="' + section + '"]').click()
      await last.hover()
      await page.mouse.down()
      const all = page.locator('[data-section="all"]')
      await all.hover({ force: true })
      const tag = page.locator('nav [data-tag="Strategy"]')
      await expect(tag).toBeVisible()
      await expect(page.locator('.orderPreview')).toHaveText('Z')
      await tag.hover({ force: true })
      await page.mouse.up()
      await expect(page.locator('.orderPreview')).toHaveCount(0)
      await expect(page.locator('nav .inlineNotes .treeLabel')).toHaveText(
        section === 'bookmarks' ? ['A', 'Z'] : ['Z'],
      )
      await expect
        .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Z.md']))
        .toContain('Strategy')
    },
  )
}

test('Ctrl+Tab cycles through recent notes and switches only on Control release', async ({ page }) => {
  await page.locator('nav [data-path="A.md"]').click()
  await page.locator('#next').click()
  await page.locator('#next').click()
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.locator('.cm-content')).toBeFocused()
  const dialog = page.getByRole('dialog', { name: 'Cycle through recent notes' })
  const selected = dialog.getByRole('option', { selected: true })
  await page.keyboard.down('Control')
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('option').locator('span:first-of-type')).toHaveText(['Z', 'Plan', 'A'])
  await expect(selected).toContainText('Team Work')
  await expect(selected).toHaveAttribute('title', 'Team Work/Plan.md')
  const bounds = (await dialog.boundingBox())!
  expect(bounds.x + bounds.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0)
  expect(bounds.y + bounds.height / 2).toBeCloseTo(page.viewportSize()!.height / 2, 0)
  await page.keyboard.press('Tab')
  await expect(selected).toHaveText('A')
  await page.keyboard.press('Tab')
  await expect(selected).toHaveText('Z')
  await page.keyboard.press('Shift+Tab')
  await expect(selected).toHaveText('A')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(selected).toHaveAttribute('title', 'Team Work/Plan.md')
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect(page.locator('nav')).toBeVisible()
  await page.keyboard.up('Control')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await expect(page.locator('nav [data-tag="Team Work"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.noteTitle')).toBeFocused()
  await page.keyboard.press('Control+Tab')
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await page.keyboard.press('Alt+2')
  await expect(page.locator('nav .inlineNotes .treeLabel')).toHaveText(['Z', 'Plan', 'A'])
})

test('Ctrl+Tab handles empty history, cancellation and switching from attachments', async ({ page }) => {
  const switcher = page.getByRole('listbox', { name: 'Recent notes' })
  await page.keyboard.down('Control')
  await page.keyboard.press('Tab')
  await expect(switcher).toHaveText('No recent notes')
  await page.keyboard.up('Control')
  await expect(switcher).toBeHidden()
  await page.locator('nav [data-path="Z.md"]').click()
  await page.keyboard.press('Alt+3')
  const all = page.locator('[data-section="all"]')
  await expect(all).toBeFocused()
  for (const cancel of ['Escape', 'blur']) {
    await page.keyboard.down('Control')
    await page.keyboard.press('Tab')
    await expect(switcher.getByRole('option', { selected: true })).toHaveText('Z')
    if (cancel === 'Escape') await page.keyboard.press('Escape')
    else await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(switcher).toBeHidden()
    await page.keyboard.up('Control')
    await expect(page.locator('.noteTitle')).toHaveText('A')
    await expect(all).toBeFocused()
  }
  await page.keyboard.press('Alt+4')
  await expect(page.locator('#fileTable')).toBeVisible()
  await page.keyboard.press('Control+Tab')
  await expect(page.locator('.noteTitle')).toHaveText('Z')
})

test('Ctrl+Tab keeps all ten recent notes reachable on a small desk', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('largeLibrary', 'yes')
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.preferences['/Notes'].recent = Array.from(
      { length: 12 },
      (_, index) => 'Folder/Item' + index + '.md',
    )
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.setViewportSize({ width: 360, height: 340 })
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('Item0')
  await page.keyboard.down('Control')
  await page.keyboard.press('Tab')
  const options = page.getByRole('listbox', { name: 'Recent notes' }).getByRole('option')
  await expect(options).toHaveCount(10)
  for (let step = 1; step < 9; step++) await page.keyboard.press('Tab')
  await expect(options.last()).toHaveAttribute('aria-selected', 'true')
  await expect(options.last()).toBeInViewport({ ratio: 1 })
  await page.keyboard.up('Control')
  await expect(page.locator('.noteTitle')).toHaveText('Item9')
  await expect(page.locator('nav')).toBeHidden()
})

test('browsing Recent notes keeps the order until a note opens elsewhere', async ({ page }) => {
  const first = page.locator('nav [data-path="A.md"]')
  const last = page.locator('nav [data-path="Z.md"]')
  const recent = page.locator('[data-section="recent"]')
  const titles = page.locator('nav .inlineNotes .treeLabel')
  await first.click()
  await last.click()
  await recent.click()
  await expect(titles).toHaveText(['Z', 'A'])

  await first.click()
  await expect(first).toHaveAttribute('aria-current', 'page')
  await expect(titles).toHaveText(['Z', 'A'])
  await page.locator('#prev').click()
  await page.locator('#next').click()
  await expect(first).toHaveAttribute('aria-current', 'page')
  await expect(titles).toHaveText(['Z', 'A'])

  await last.click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(first).toHaveAttribute('aria-current', 'page')
  await expect(titles).toHaveText(['Z', 'A'])

  await page.locator('[data-section="all"]').click()
  await first.click()
  await recent.click()
  await expect(titles).toHaveText(['A', 'Z'])
})

test('following a backlink updates history even with Recent notes open', async ({ page }) => {
  await page.locator('#next').click()
  await page.locator('#prev').click()
  await page.locator('[data-section="recent"]').click()
  const titles = page.locator('nav .inlineNotes .treeLabel')
  await expect(titles).toHaveText(['A', 'Plan'])
  await page.locator('.backlinks button').click()
  await expect(page.locator('nav [data-tag="Team Work"]')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('nav [aria-current="page"]')).toHaveText('Plan')
  await page.locator('[data-section="recent"]').click()
  await expect(titles).toHaveText(['Plan', 'A'])
})

for (const theme of ['Modern', 'Medieval']) {
  test(`${theme} uses the same paper for clipped notes and chat`, async ({ page }) => {
    await enableAiActions(page, 'Ready')
    const sheet = page.locator('.sideSheet')
    async function expectPaper() {
      await expect(sheet).toHaveCSS('border-radius', '0px')
      const fold = await sheet.evaluate(
        (element) => getComputedStyle(element, '::after').backgroundImage,
      )
      if (theme === 'Modern') {
        expect(fold).toBe('none')
        await expect(sheet).not.toHaveCSS('box-shadow', 'none')
        return
      }
      const paper = await sheet.evaluate((element) => {
        const style = getComputedStyle(element, '::before')
        return { texture: style.backgroundImage, cut: style.clipPath }
      })
      expect(fold).toContain('linear-gradient')
      expect(paper.texture).toContain('sidebar-paper.webp')
      expect(paper.cut).toMatch(/^polygon\(/)
      await expect(sheet.locator('.wireClip')).toBeVisible()
    }
    for (const mode of ['Light', 'Dark']) {
      await selectTheme(page, theme, mode)
      await page.locator('.noteTitle').click({ button: 'right' })
      await page.getByRole('menuitem', { name: /Clip to the side/ }).click()
      await expectPaper()
      await page.getByRole('button', { name: 'Unclip note' }).click()
      await page.getByRole('button', { name: 'Ask your library' }).click()
      await expectPaper()
      await page.getByRole('button', { name: 'Close chat' }).click()
    }
  })
}

test('pin, clip and remove history independently', async ({ page }) => {
  await page.locator('[data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Pin as home/ }).click()
  await page.locator('.noteTitle').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clip to the side/ }).click()
  await page.locator('#next').click()
  await expect(page.locator('.clipText h1')).toHaveText('A')
  await expect(page.locator('.clipText > h1')).toHaveCSS('margin-bottom', '20px')
  await page.locator('[data-section="recent"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clear recent notes/ }).click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const preferences = JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes']
        return [preferences.home, preferences.recent]
      }),
    )
    .toEqual(['Z.md', []])
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect(page.locator('[data-section="recent"]')).toContainText('0')
})
async function previewReorder(source: Locator, destination: Locator, name: string) {
  const page = source.page()
  const handle = source.getByTitle('Drag to reorder')
  await handle.hover()
  await page.mouse.down()
  await destination.hover({ force: true })
  const preview = page.locator('.orderPreview')
  await expect(preview).toBeVisible()
  await expect(preview).toHaveText(name)
  await expect(preview).toHaveCSS('font-size', '14px')
  await expect(preview).toHaveCSS('padding', '5px 10px')
  await expect(preview).toHaveCSS('pointer-events', 'none')
  await expect(preview.locator('svg')).toHaveCount(0)
  await expect(destination).toHaveAttribute('data-drop', /before|after/)
}

test('Windows library settings and copy previews show the paths copied to the clipboard', async ({
  page,
}) => {
  const folder = String.raw`C:\Users\shoog\Dropbox\Documents\Notizen`
  await page.evaluate((root) => {
    sessionStorage.setItem('windowsRoot', root)
    sessionStorage.setItem('libraryOrder', JSON.stringify([root]))
  }, '\\\\?\\' + folder)
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Libraries' }).click()
  await expect(page.locator('.orderedSetting .copyable')).toHaveText(folder)
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (value) => sessionStorage.setItem('copied', value)
  })
  const relative = 'Team Work\\Plan.md'
  const absolute = folder + '\\' + relative
  await page.locator('.noteTitle').click({ button: 'right' })
  await page.locator('[data-action="copy"]').click()
  const menu = page.locator('#actions')
  await expect(menu.locator('small')).toHaveText([relative, absolute])
  await menu.getByText('From library folder').click()
  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(relative)
  await page.keyboard.press('Alt+Shift+c')
  await menu.getByText('From system root').click()
  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(absolute)
})

test('library order persists across all pickers and shortcuts without changing the open note', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('thirdLibrary', 'yes'))
  await page.reload()
  await page.locator('nav [data-path="Z.md"]').click()
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Libraries' }).click()
  const rows = page.locator('.orderedSetting b')
  const notes = page.getByRole('group', { name: 'Notes' })
  const archive = page.getByRole('group', { name: 'Archive' })
  await expect(notes.getByTitle('Move up')).toBeDisabled()
  await expect(archive.getByTitle('Move down')).toBeDisabled()
  await notes.getByTitle('Move down').click()
  await expect(rows).toHaveText(['Other', 'Notes', 'Archive'])
  await notes.getByTitle('Move up').click()
  await expect(rows).toHaveText(['Notes', 'Other', 'Archive'])
  await previewReorder(notes, archive, 'Notes')
  await page.mouse.up()
  await expect(rows).toHaveText(['Other', 'Archive', 'Notes'])
  await archive.getByTitle('Move up').click()
  const order = ['Archive', 'Other', 'Notes']
  await expect(rows).toHaveText(order)
  await expect(notes.locator('.badge')).toHaveText('Active')
  await expect(notes.locator('.copyable')).toHaveText('/Notes')
  await archive.getByRole('button', { name: 'Remove' }).click()
  await archive.getByRole('button', { name: 'Cancel' }).click()
  await expect(archive.getByRole('button', { name: 'Open' })).toBeVisible()

  for (const tab of ['Links', 'Properties', 'Themes', 'MCP servers']) {
    await page.getByRole('tab', { name: tab }).click()
    const library = page.getByRole('combobox', { name: 'Library', exact: true })
    await expect(library).toHaveValue('/Notes')
    await library.click()
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText(order)
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  const switcher = page.getByRole('combobox', { name: 'Switch library' })
  await expect(switcher).toHaveValue('/Notes')
  await switcher.click()
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText(order)
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(switcher).toHaveValue('/Notes')
  await page.keyboard.press('ControlOrMeta+o')
  await expect(page.getByRole('dialog').getByRole('button')).toHaveText(order)
  await page.keyboard.press('Escape')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Archived')
})

test('a failed library reorder leaves the saved order intact and can be retried', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('failWrite', 'libraries'))
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Libraries' }).click()
  const rows = page.locator('.orderedSetting b')
  const move = page.getByRole('group', { name: 'Other' }).getByTitle('Move up')
  await move.click()
  await expect(page.getByRole('alert')).toContainText('Disk full')
  await expect(rows).toHaveText(['Notes', 'Other'])
  await page.evaluate(() => sessionStorage.removeItem('failWrite'))
  await move.click()
  await expect(rows).toHaveText(['Other', 'Notes'])
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Switch library' }).locator('option')).toHaveText([
    'Other',
    'Notes',
  ])
})

test('link buttons and drag handles reorder sidebar destinations and persist across reloads', async ({
  page,
}) => {
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Links' }).click()
  for (const name of ['Docs', 'News', 'Forum']) {
    await page.getByLabel('Name', { exact: true }).fill(name)
    await page.getByLabel('URL', { exact: true }).fill('https://example.org/' + name)
    await page.getByRole('button', { name: 'Add link' }).click()
  }
  const rows = page.locator('.orderedSetting b')
  await expect(page.locator('.orderedSetting').first()).toHaveCSS('margin-top', '16px')
  await expect(page.locator('.orderedSetting').last()).toHaveCSS('border-bottom-width', '1px')
  const docs = page.getByRole('group', { name: 'Docs' })
  const news = page.getByRole('group', { name: 'News' })
  const forum = page.getByRole('group', { name: 'Forum' })
  await docs.getByTitle('Move down').click()
  await expect(rows).toHaveText(['News', 'Docs', 'Forum'])
  await forum.getByTitle('Move up').click()
  await expect(rows).toHaveText(['News', 'Forum', 'Docs'])
  await previewReorder(news, docs, 'News')
  await page.mouse.up()
  await expect(page.locator('.orderPreview')).toHaveCount(0)
  await expect(rows).toHaveText(['Forum', 'Docs', 'News'])
  await page.keyboard.press('Escape')
  const sidebar = page.locator('nav .sidebarLink')
  await expect(sidebar).toHaveText(['Forum', 'Docs', 'News'])
  await sidebar.first().click()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('openedUrl')))
    .toBe('https://example.org/Forum')
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes'].links[0]?.name,
      ),
    )
    .toBe('Forum')
  await page.reload()
  await expect(sidebar).toHaveText(['Forum', 'Docs', 'News'])
})

test('saving metadata adds a hidden separator before the first editable line', async ({ page }) => {
  async function checkFirstLine() {
    await page.locator('.rendered h2').click()
    await page.keyboard.press('ControlOrMeta+Home')
    await expect(page.locator('.cm-line').first()).toHaveText('## Decisions')
    await page.keyboard.press('Escape')
  }
  await checkFirstLine()
  await page.locator('.fields .value').first().click()
  await page.getByLabel('Author').fill('Lee')
  await page.keyboard.press('Tab')
  const markdown = () => page.evaluate(() => (window as any).libraries['/Notes']['A.md'])
  await expect.poll(markdown).toContain('---\n\n## Decisions')
  await checkFirstLine()
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('New ')
  await page.keyboard.press('Escape')
  await expect.poll(markdown).toContain('---\n\nNew ## Decisions')
})

test('properties follow library order while editing, after moves and on restart', async ({ page }) => {
  await page.locator('nav [data-path="Z.md"]').click()
  const fields = page.locator('.fields dt').filter({ hasText: /^(Author|Source)$/ })
  await page.locator('.addField').click()
  await page.getByRole('button', { name: 'Source' }).click()
  await page.getByLabel('Source').fill('Book')
  await page.keyboard.press('Tab')
  await page.locator('.addField').click()
  await page.getByRole('button', { name: 'Author' }).click()
  await expect(fields).toHaveText(['Author', 'Source'])
  await page.getByLabel('Author').fill('Maya')
  await page.keyboard.press('Tab')
  await expect(fields).toHaveText(['Author', 'Source'])
  const markdown = () => page.evaluate(() => (window as any).libraries['/Notes']['Z.md'])
  await expect.poll(markdown).toContain('Source: "Book"\nAuthor: "Maya"')
  const original = await markdown()

  async function openProperties() {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'Properties' }).click()
  }
  await openProperties()
  const rows = page.locator('.orderedSetting b')
  const author = page.getByRole('group', { name: 'Author' })
  const source = page.getByRole('group', { name: 'Source' })
  await expect(author.getByTitle('Move up')).toBeDisabled()
  await expect(source.getByTitle('Move down')).toBeDisabled()
  await author.getByTitle('Move down').click()
  await expect(rows).toHaveText(['Source', 'Author'])
  await author.getByTitle('Move up').click()
  await expect(rows).toHaveText(['Author', 'Source'])
  await previewReorder(source, author, 'Source')
  await page.keyboard.press('Escape')
  await expect(page.locator('.orderPreview')).toHaveCount(0)
  await page.mouse.up()
  await expect(rows).toHaveText(['Author', 'Source'])
  await source.getByTitle('Drag to reorder').dragTo(author)
  await expect(rows).toHaveText(['Source', 'Author'])
  await page.getByRole('combobox', { name: 'Library', exact: true }).selectOption('/Other')
  await expect(rows).toHaveText(['Author', 'Source'])
  await page.keyboard.press('Escape')
  await expect(fields).toHaveText(['Source', 'Author'])
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes'].properties,
      ),
    )
    .toEqual(['Source', 'Author'])
  expect(await markdown()).toBe(original)
  await page.reload()
  await expect(page.locator('.noteTitle')).toBeVisible()
  await openProperties()
  await expect(rows).toHaveText(['Source', 'Author'])
})

test('properties and tag edits affect front matter only', async ({ page }) => {
  await page.locator('.addField').click()
  await page.getByRole('button', { name: 'Source' }).click()
  await page.getByLabel('Source').fill('https://example.org and www.example.org.')
  await page.keyboard.press('Tab')
  await expect(page.locator('.fields .link')).toHaveCount(2)
  expect(await dragAcrossText(page.locator('.fields .link').first())).toBe('https://example.org')
  expect(await page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBeNull()
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: 'Remove tag', exact: true }).click()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('Source:')
  await expect(page.locator('.tagChip')).toHaveCount(0)
  await expect(page.locator('.rendered h2')).toHaveText('Decisions')
})
test('checked bulk operations preserve metadata and can be undone', async ({ page }) => {
  await pressShortcut(page, 'replace')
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
test('Add note shortcut focuses the title and Down opens Folder without changing it', async ({
  page,
}) => {
  await pressShortcut(page, 'add')
  await expect(page.getByLabel('Title')).toBeFocused()
  await page.keyboard.press('Tab')
  const folder = page.getByRole('combobox', { name: 'Folder' })
  await expect(folder).toBeFocused()
  await expect(page.locator('#noteForm label:has(select)')).toHaveCSS('text-decoration-line', 'none')
  await expect(folder).toHaveCSS('text-decoration-line', 'none')
  await page.keyboard.press('ArrowDown')
  const options = page.getByRole('listbox', { name: 'Folder' })
  await expect(options).toBeVisible()
  await expect(options.getByRole('option').first()).toHaveCSS('padding', '8px 10px')
  await expect(folder).toHaveCSS('height', '32px')
  await expect(folder).toHaveValue('')
})

test('macOS keeps Control for the switcher and sidebar and recognizes Option with a digit', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }))
  await page.reload()
  await expect(page.locator('#sidebar')).toHaveAttribute('title', 'Collapse sidebar (Ctrl+§)')
  await page.keyboard.press('F1')
  await expect(page.locator('.keyRow').filter({ hasText: 'Cycle through recent notes' })).toContainText(
    'Ctrl+Tab',
  )
  await page.keyboard.press('Escape')
  await page.locator('body').dispatchEvent('keydown', { ctrlKey: true, shiftKey: true, key: '§' })
  await expect(page.locator('nav')).toBeHidden()
  await page.locator('body').dispatchEvent('keydown', { altKey: true, code: 'Digit1', key: '¡' })
  await expect(page.locator('[data-section="bookmarks"]')).toBeFocused()
})

test('macOS shows and accepts Cmd+N for Add note', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }))
  await page.reload()
  await expect(page.locator('#add')).toHaveAttribute('title', 'Add note (Cmd+N)')
  await expect(page.locator('#add')).toBeEnabled()
  await page.keyboard.press('Meta+n')
  await expect(page.getByRole('dialog', { name: 'Add note' })).toBeVisible()
})

test('Ctrl+O highlights the library under keyboard focus until Enter or Escape', async ({ page }) => {
  const dialog = page.getByRole('dialog', { name: 'Switch library' })
  const notes = dialog.getByRole('button', { name: 'Notes' })
  const other = dialog.getByRole('button', { name: 'Other' })
  await page.keyboard.press('ControlOrMeta+o')
  await expect(notes).toBeFocused()
  const highlight = await notes.evaluate((button) => getComputedStyle(button).backgroundColor)
  await page.keyboard.press('ArrowDown')
  await expect(other).toBeFocused()
  await expect(other).toHaveCSS('background-color', highlight)
  await expect(notes).not.toHaveCSS('background-color', highlight)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await page.keyboard.press('ControlOrMeta+o')
  await page.keyboard.press('ArrowUp')
  await expect(other).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
})

test('Down opens the sidebar library picker without switching libraries', async ({ page }) => {
  const library = page.getByRole('combobox', { name: 'Switch library' })
  await library.press('ArrowDown')
  const options = page.getByRole('listbox', { name: 'Switch library' })
  await expect(options).toBeVisible()
  await expect(options.getByRole('option', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true')
  await expect(options.getByRole('option').first()).toHaveCSS('padding', '8px 10px')
  await expect(library).toHaveValue('/Notes')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(library).toBeFocused()
  await expect(library).toHaveValue('/Notes')
  await library.click()
  await options.getByRole('option', { name: 'Other' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Private')
})

test('folder choices preview and cancel without changing the note form', async ({ page }) => {
  await pressShortcut(page, 'add')
  const folder = page.getByRole('combobox', { name: 'Folder' })
  await folder.press('ArrowDown')
  const options = page.getByRole('listbox', { name: 'Folder' })
  await expect(folder).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(options.getByRole('option', { name: 'Team Work' })).toHaveAttribute('data-active', 'true')
  await expect(folder).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(folder).toBeFocused()
  await expect(folder).toHaveValue('')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(folder).toHaveValue('Team Work')
  await expect(folder).toBeFocused()
})

test('folder picker skips the disabled placeholder for ambiguous folders', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('caseVariant', 'yes'))
  await page.reload()
  await page.locator('nav [data-tag="Team Work"]').click()
  await page.locator('#add').click()
  const folder = page.getByRole('combobox', { name: 'Folder' })
  await expect(folder).toHaveValue('?')
  await folder.click()
  const options = page.getByRole('listbox', { name: 'Folder' })
  const placeholder = options.getByRole('option').first()
  await expect(placeholder).toHaveAttribute('aria-disabled', 'true')
  await placeholder.dispatchEvent('click')
  await expect(options).toBeVisible()
  await expect(folder).toHaveValue('?')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(folder).toHaveValue('')
})

test('Settings dropdowns preview, cancel and confirm choices with keyboard and mouse', async ({
  page,
}) => {
  await pressShortcut(page, 'settings')
  const language = page.getByRole('combobox', { name: 'Language' })
  await expect(language).toHaveCSS('appearance', 'none')
  await expect(language).toHaveCSS('height', '32px')
  await expect(language).toHaveCSS('border-width', '1px')
  await language.press('ArrowDown')
  const options = page.getByRole('listbox', { name: 'Language' })
  await expect(options).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(options.getByRole('option', { name: 'English' })).toHaveAttribute('data-active', 'true')
  await expect(language).toHaveValue('system')
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  await expect(language).toBeFocused()
  await expect(language).toHaveValue('system')
  await language.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(language).toHaveValue('en')
  await expect(language).toBeFocused()
  await language.click()
  await options.getByRole('option', { name: 'System' }).click()
  await expect(language).toHaveValue('system')
  await expect(options).toHaveCount(0)
})

test('AI settings offer account models, filter effort and persist choices across restarts', async ({
  page,
}) => {
  await pressShortcut(page, 'settings')
  const tab = page.getByRole('tab', { name: 'AI integration' })
  await expect(page.getByRole('tab')).toHaveText([
    'General',
    'Libraries',
    'Links',
    'Keyboard shortcuts',
    'AI integration',
    'MCP servers',
    'Properties',
    'Themes',
  ])
  await tab.click()
  const model = page.getByRole('combobox', { name: 'Model', exact: true })
  const effort = page.getByRole('combobox', { name: 'Reasoning effort' })
  await expect(model).toHaveCount(0)
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await expect(model.locator('option')).toHaveText(['Default · Main', 'Main', 'Alternative'])
  await expect(effort.locator('option')).toHaveText(['Default · Low', 'Low', 'High'])
  for (const provider of ['Codex', 'Mistral', 'Claude', 'Ollama']) {
    await expectSingleSection(page.getByRole('group', { name: provider, exact: true }))
  }
  const edges = await page
    .locator('.aiChoice select')
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right))
  expect(edges).toHaveLength(3)
  expect(edges[0]).toBeCloseTo(edges[1])
  expect(edges[0]).toBeCloseTo(edges[2])
  await expect(page.locator('.aiSettings select')).toHaveCount(5)
  const toggles = await page
    .locator('.aiLibrary select')
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right))
  expect(toggles[0]).toBeCloseTo(edges[0])
  expect(toggles[1]).toBeCloseTo(edges[0])
  await effort.selectOption('low')
  await model.click()
  await page.getByRole('listbox').getByRole('option', { name: 'Alternative' }).click()
  await expect(effort).toHaveValue('')
  await expect(effort.locator('option')).toHaveText(['Default · Medium', 'Medium', 'High'])
  await effort.selectOption('high')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Hello')
  await message.press('Enter')
  await expect(page.locator('.reply')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('selection')!))).toEqual({
    model: 'other',
    effort: 'high',
  })
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.effort),
    )
    .toBe('high')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Ask your library' })).toBeVisible()
  await pressShortcut(page, 'settings')
  await tab.click()
  await expect(model).toHaveValue('other')
  await expect(effort).toHaveValue('high')
  await model.selectOption('')
  await effort.selectOption('')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(model).toHaveCount(0)
})

test('Mistral and Codex restore independent accounts, default and library routing', async ({ page }) => {
  const settings = async () => {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'AI integration' }).click()
  }
  const ask = page.getByRole('button', { name: 'Ask your library' })
  const defaultProvider = page.getByRole('combobox', { name: 'Default provider' })
  const notes = page.getByRole('group', { name: 'Notes', exact: true })
  const other = page.getByRole('group', { name: 'Other', exact: true })
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  const message = page.getByLabel('Message', { exact: true })
  const send = async (question: string, provider: string) => {
    await message.fill(question)
    await message.press('Enter')
    await expect(page.getByRole('log')).toContainText(question)
    expect(await page.evaluate(() => sessionStorage.getItem('provider'))).toBe(provider)
    return page.evaluate(() => JSON.parse(sessionStorage.getItem('prompt')!))
  }
  await settings()
  await expect(defaultProvider).toHaveValue('Codex')
  await expect(notes.getByRole('combobox')).toHaveValue('')
  await notes.getByRole('checkbox').check()
  await other.getByRole('checkbox').check()
  await other.getByRole('combobox').selectOption('Codex')
  await defaultProvider.selectOption('Mistral')
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await expect(page.getByRole('combobox', { name: 'Model', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await settings()
  const login = mistral.getByRole('button', { name: 'Sign in to Mistral' })
  await page.evaluate(() => sessionStorage.setItem('pause', 'login'))
  await login.click()
  await expect(mistral.getByRole('status')).toBeVisible()
  await mistral.getByRole('button', { name: 'Cancel' }).click()
  await expect(login).toBeEnabled()
  await page.evaluate(() => sessionStorage.removeItem('pause'))
  await login.click()
  await expect(mistral).toContainText('cloud@example.org')
  await page.keyboard.press('Escape')
  await ask.click()
  await expect(page.locator('.sheetBar')).toContainText('Mistral')
  await send('Private Mistral context', 'Mistral')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('selection')!))).toEqual({
    model: '',
  })
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value))
    .toMatchObject({
      mistral: true,
      preferences: {
        '/Notes': { history: [{ provider: 'Mistral', question: 'Private Mistral context' }] },
      },
    })
  await page.reload()
  await ask.click()
  expect((await send('Mistral follow-up', 'Mistral')).history[0].question).toBe(
    'Private Mistral context',
  )
  await settings()
  await expect(defaultProvider).toHaveValue('Mistral')
  await expect(other.getByRole('combobox')).toHaveValue('Codex')
  await notes.getByRole('combobox').selectOption('Codex')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('log')).toBeEmpty()
  await expect(page.getByRole('button', { name: 'Clear chat' })).toBeDisabled()
  expect((await send('Independent context', 'Codex')).history).toEqual([])
  await settings()
  await notes.getByRole('combobox').selectOption('')
  await mistral.getByRole('button', { name: 'Sign out' }).click()
  await expect(login).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await pressShortcut(page, 'nextLibrary')
  await ask.click()
  expect((await send('Other library', 'Codex')).history).toEqual([])
})

test('Mistral uses its workspace models and keeps the Codex choice separate after restart', async ({
  page,
}) => {
  const openIntegration = async () => {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'AI integration' }).click()
  }
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  const codex = page.getByRole('group', { name: 'Codex', exact: true })
  const model = mistral.getByRole('combobox', { name: 'Model' })
  const codexModel = codex.getByRole('combobox', { name: 'Model' })
  const effort = codex.getByRole('combobox', { name: 'Reasoning effort' })
  await openIntegration()
  await expect(model).toHaveCount(0)
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.getByRole('combobox', { name: 'Default provider' }).selectOption('Mistral')
  await codex.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await codexModel.selectOption('other')
  await effort.selectOption('high')
  await mistral.getByRole('button', { name: 'Sign in to Mistral' }).click()
  await expect(model.locator('option')).toHaveText([
    'Default · mistral-small-latest',
    'mistral-small-latest',
    'workspace-model',
  ])
  await expect(mistral.getByRole('combobox')).toHaveCount(1)
  await model.click()
  await page.locator('#prefContent').dispatchEvent('scroll')
  await page.getByRole('listbox').getByRole('option', { name: 'workspace-model' }).click()
  await expect(mistral).toContainText('cannot read images')
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.mistralModel),
    )
    .toBe('workspace-model')
  await page.reload()
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Check this note')
  await message.press('Enter')
  await expect(page.locator('.reply')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('selection')!))).toEqual({
    model: 'workspace-model',
  })
  expect(await page.evaluate(() => sessionStorage.getItem('prompt'))).not.toContain('workspace-model')
  await openIntegration()
  await expect(codexModel).toHaveValue('other')
  await expect(effort).toHaveValue('high')
  await expect(model).toHaveValue('workspace-model')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('modelProviders')!))).toEqual([
    'Codex',
    'Mistral',
    'Codex',
    'Mistral',
  ])
  await model.click()
  await page.locator('#prefContent').evaluate((panel) => panel.scrollTo(0, panel.scrollHeight))
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await model.selectOption('')
  await expect(mistral).not.toContainText('cannot read images')
  await mistral.getByRole('button', { name: 'Sign out' }).click()
  await expect(model).toHaveCount(0)
  await expect(codexModel).toHaveValue('other')
  await expect(effort).toHaveValue('high')
})

test('Mistral retries discovery and prompts for a replacement when the workspace catalog changes', async ({
  page,
}) => {
  const error = 'Mistral denied access. Check your workspace and model permissions.'
  await page.evaluate((error) => sessionStorage.setItem('mistralModelsError', error), error)
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  const model = mistral.getByRole('combobox', { name: 'Model' })
  await mistral.getByRole('button', { name: 'Sign in to Mistral' }).click()
  await expect(mistral.getByRole('alert')).toContainText(error)
  await expect(model).toHaveCount(0)
  await page.evaluate(() => sessionStorage.removeItem('mistralModelsError'))
  await mistral.getByRole('button', { name: 'Retry' }).click()
  await model.selectOption('workspace-model')
  await page.keyboard.press('Escape')
  await page.evaluate(() =>
    sessionStorage.setItem(
      'mistralModels',
      JSON.stringify([{ id: 'another-workspace-model', default: false, vision: true }]),
    ),
  )
  await page.setViewportSize({ width: 390, height: 760 })
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await expect(model.locator('option')).toHaveText([
    'Choose a model',
    'Unavailable · workspace-model',
    'another-workspace-model',
  ])
  await expect(model.locator('option:checked')).toBeDisabled()
  await model.press('Space')
  await model.press('Enter')
  await expect(model).toHaveValue('another-workspace-model')
  await expect
    .poll(() =>
      page.locator('#prefContent').evaluate((element) => element.scrollWidth <= element.clientWidth),
    )
    .toBe(true)
})

test('Claude signs in, restores its model and respects the library provider and logo', async ({
  page,
}) => {
  const settings = async () => {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'AI integration' }).click()
  }
  const claude = page.getByRole('group', { name: 'Claude', exact: true })
  const model = claude.getByRole('combobox', { name: 'Model' })
  const login = claude.getByRole('button', { name: 'Sign in to Claude' })
  const library = page.getByRole('group', { name: 'Notes', exact: true })
  const provider = page.getByRole('combobox', { name: 'Default provider' })
  const ask = page.getByRole('button', { name: 'Ask your library' })
  await settings()
  for (const name of ['Codex', 'Mistral', 'Claude', 'Ollama']) {
    const logo = page.getByRole('group', { name, exact: true }).locator('.aiAccount .providerLogo')
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute('data-provider', name)
    await expect(logo).toHaveCSS(
      name === 'Codex' || name === 'Ollama' ? 'mask-image' : 'background-image',
      /providers\/.*svg/,
    )
  }
  await provider.click()
  await expect(page.locator('.dropdownOptions .providerLogo')).toHaveCount(4)
  await page.getByRole('listbox').getByRole('option', { name: 'Claude' }).click()
  await expect(library.locator('.providerLogo')).toHaveAttribute('data-provider', 'Claude')
  await library.getByRole('checkbox').check()
  await library.getByRole('combobox').selectOption('Mistral')
  await expect(library.locator('.providerLogo')).toHaveAttribute('data-provider', 'Mistral')
  await page.evaluate(() => sessionStorage.setItem('pause', 'login'))
  await login.click()
  await expect(claude.getByRole('status')).toBeVisible()
  await claude.getByRole('button', { name: 'Cancel' }).click()
  await page.evaluate(() => sessionStorage.removeItem('pause'))
  await login.click()
  await expect(claude).toContainText('reader@example.org · Team · Notes')
  await expect(model.locator('option')).toHaveText([
    'Default · Claude Haiku',
    'Claude Sonnet',
    'Claude Haiku',
  ])
  await model.selectOption('sonnet')
  await expect(claude.getByRole('combobox')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value))
    .toMatchObject({
      claude: true,
      general: { provider: 'Claude', claudeModel: 'sonnet', mistralModel: '', model: '' },
    })
  await page.reload()
  await settings()
  await expect(provider).toHaveValue('Claude')
  await expect(model).toHaveValue('sonnet')
  await expect(library.getByRole('combobox')).toHaveValue('Mistral')
  await library.getByRole('combobox').selectOption('')
  await page.keyboard.press('Escape')
  await ask.click()
  const message = page.getByLabel('Message', { exact: true })
  await page.evaluate(() => sessionStorage.setItem('pause', 'ask'))
  await message.fill('Claude question')
  await message.press('Enter')
  await expect(page.locator('.chat').getByRole('status')).toHaveText('Asking Claude…')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(message).toHaveValue('Claude question')
  await page.evaluate(() => sessionStorage.removeItem('pause'))
  await message.press('Enter')
  await expect(page.locator('.reply')).toHaveCount(1)
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('selection')!))).toEqual({
    model: 'sonnet',
  })
  expect(await page.evaluate(() => sessionStorage.getItem('provider'))).toBe('Claude')
})

test('Claude distinguishes API billing errors from a rejected session and preserves the draft', async ({
  page,
}) => {
  const billing = 'Check your Claude API credits and spending limits in Claude Console.'
  const expired = 'Your Claude session is no longer valid. Sign in again in AI integration.'
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.getByRole('combobox', { name: 'Default provider' }).selectOption('Claude')
  const login = page.getByRole('button', { name: 'Sign in to Claude' })
  await login.click()
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Keep my draft')
  for (const error of [billing, expired]) {
    await page.evaluate((error) => sessionStorage.setItem('claudeChatError', error), error)
    await message.press('Enter')
    await expect(page.getByText(error)).toBeVisible()
  }
  await expect(page.getByRole('button', { name: 'Ask your library' })).toHaveCount(0)
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await expect(login).toBeEnabled()
  await login.click()
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  await expect(message).toHaveValue('Keep my draft')
  await expect(page.getByRole('log')).toBeEmpty()
})

test('Ollama discovers models after downloads and keeps local chat on the chosen server and library', async ({
  page,
}) => {
  const settings = async () => {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'AI integration' }).click()
  }
  const ollama = page.getByRole('group', { name: 'Ollama', exact: true })
  const localAddress = ollama.getByRole('textbox', { name: 'Local server' })
  const model = ollama.getByRole('combobox', { name: 'Model' })
  const refresh = ollama.getByRole('button', { name: 'Refresh models' })
  const connect = ollama.getByRole('button', { name: 'Connect to Ollama' })
  const library = page.getByRole('group', { name: 'Notes', exact: true })
  const saved = (key: string) => page.evaluate((key) => sessionStorage.getItem(key), key)
  await settings()
  await expect(localAddress).toHaveValue('http://127.0.0.1:11434')
  expect(await saved('ollamaUrl')).toBeNull()
  await page.evaluate(() => sessionStorage.setItem('ollamaModels', '[]'))
  await connect.click()
  await expect(ollama.getByRole('status')).toContainText('No local chat models yet')
  expect(await saved('ollamaUrl')).toBe('http://127.0.0.1:11434')
  await page.evaluate(() => sessionStorage.removeItem('ollamaModels'))
  await refresh.click()
  await expect(model.locator('option')).toHaveText(['Choose a model', 'draft:3b', 'library:7b'])
  await model.selectOption('draft:3b')
  await expect(ollama).toContainText('uses note excerpts')
  await model.selectOption('library:7b')
  await expect(ollama).not.toContainText('uses note excerpts')
  await ollama.getByRole('button', { name: 'Disconnect' }).click()
  const address = 'http://127.0.0.1:12345'
  await localAddress.fill(address)
  await connect.click()
  await expect(model).toHaveValue('library:7b')
  await library.getByRole('checkbox').check()
  await library.getByRole('combobox').selectOption('Ollama')
  await expect
    .poll(async () => JSON.parse((await saved('settings'))!).value)
    .toMatchObject({
      ollama: true,
      general: { provider: 'Codex', ollamaModel: 'library:7b', ollamaUrl: address },
      preferences: { '/Notes': { ai: true, provider: 'Ollama' } },
    })
  await page.reload()
  await settings()
  await expect(model).toHaveValue('library:7b')
  await expect(ollama).toContainText(address)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await page.evaluate(() => sessionStorage.setItem('pause', 'ask'))
  await message.fill('Which note contains the plan?')
  await message.press('Enter')
  await expect(page.locator('.chat').getByRole('status')).toHaveText('Asking Ollama…')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(message).toHaveValue('Which note contains the plan?')
  await page.evaluate(() => sessionStorage.removeItem('pause'))
  await message.press('Enter')
  await expect(page.locator('.reply')).toHaveCount(1)
  expect(await saved('provider')).toBe('Ollama')
  expect(await saved('ollamaUrl')).toBe(address)
  expect(JSON.parse((await saved('selection'))!)).toEqual({ model: 'library:7b' })
})

test('Ollama retries a stopped server and preserves unavailable model choices without falling back', async ({
  page,
}) => {
  const offline = 'Could not reach Ollama. Start Ollama and check the local server address.'
  const ollama = page.getByRole('group', { name: 'Ollama', exact: true })
  const open = async () => {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'AI integration' }).click()
  }
  await open()
  await page.getByRole('group', { name: 'Notes', exact: true }).getByRole('checkbox').check()
  await page.getByRole('combobox', { name: 'Default provider' }).selectOption('Ollama')
  await ollama.getByRole('button', { name: 'Connect to Ollama' }).click()
  await ollama.getByRole('combobox').selectOption('library:7b')
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.ollamaModel),
    )
    .toBe('library:7b')
  await page.evaluate((error) => {
    sessionStorage.setItem('ollamaAccountError', error)
    sessionStorage.setItem(
      'ollamaModels',
      JSON.stringify([{ id: 'replacement:4b', tools: true, vision: true }]),
    )
  }, offline)
  await page.reload()
  await open()
  await expect(ollama.getByRole('alert')).toHaveText(offline)
  await expect(page.getByRole('button', { name: 'Ask your library' })).toHaveCount(0)
  await page.evaluate(() => sessionStorage.removeItem('ollamaAccountError'))
  await ollama.getByRole('button', { name: 'Retry' }).click()
  await expect(ollama.getByRole('combobox')).toHaveValue('library:7b')
  await expect(ollama.locator('option:checked')).toHaveText('Unavailable · library:7b')
  await ollama.getByRole('combobox').selectOption('replacement:4b')
  await ollama.getByRole('button', { name: 'Disconnect' }).click()
  await expect(ollama.getByRole('button', { name: 'Connect to Ollama' })).toBeEnabled()
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.ollama))
    .toBe(false)
  await page.reload()
  await open()
  await expect(ollama.getByRole('button', { name: 'Connect to Ollama' })).toBeEnabled()
})

const expiredMistral = 'Your Mistral session is no longer valid. Sign in again in AI integration.'

test('Mistral retries a temporary startup failure with the saved session', async ({ page }) => {
  const error = 'Could not access Mistral. Check your connection and try again.'
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await mistral.getByRole('button', { name: 'Sign in to Mistral' }).click()
  await mistral.getByRole('combobox').selectOption('workspace-model')
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.general.mistralModel),
    )
    .toBe('workspace-model')
  await page.evaluate((error) => sessionStorage.setItem('mistralAccountError', error), error)
  await page.reload()
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await expect(mistral.getByRole('alert')).toContainText(error)
  await page.evaluate(() => {
    sessionStorage.removeItem('mistralAccountError')
    sessionStorage.setItem('pause', 'login')
  })
  await mistral.getByRole('button', { name: 'Retry' }).click()
  await expect(mistral.getByRole('combobox')).toHaveValue('workspace-model')
  await expect(mistral.getByRole('alert')).toHaveCount(0)
})

test('rejected Mistral renewal during discovery offers sign-in and leaves Codex connected', async ({
  page,
}) => {
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  const login = mistral.getByRole('button', { name: 'Sign in to Mistral' })
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await page.evaluate((error) => sessionStorage.setItem('mistralModelsError', error), expiredMistral)
  await login.click()
  await expect(mistral.getByRole('alert')).toContainText(expiredMistral)
  await expect(mistral).not.toContainText('cloud@example.org')
  await expect(page.getByText('test@example.org')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value))
    .toMatchObject({ codex: true, mistral: false })
  await page.evaluate(() => sessionStorage.removeItem('mistralModelsError'))
  await login.click()
  await expect(mistral.getByRole('combobox')).toBeVisible()
  await expect(mistral.getByRole('alert')).toHaveCount(0)
})

test('reconnecting Mistral after a chat rejection preserves the unsent question and history', async ({
  page,
}) => {
  const ask = page.getByRole('button', { name: 'Ask your library' })
  const login = page.getByRole('button', { name: 'Sign in to Mistral' })
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.getByRole('combobox', { name: 'Default provider' }).selectOption('Mistral')
  await login.click()
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeVisible()
  await page.keyboard.press('Escape')
  await ask.click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('First question')
  await message.press('Enter')
  await expect(page.locator('.reply')).toHaveCount(1)
  await page.evaluate((error) => sessionStorage.setItem('mistralChatError', error), expiredMistral)
  await message.fill('Unsent question')
  await message.press('Enter')
  await expect(page.getByText(expiredMistral)).toBeVisible()
  await expect(ask).toHaveCount(0)
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.evaluate(() => sessionStorage.removeItem('mistralChatError'))
  await login.click()
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeVisible()
  await page.keyboard.press('Escape')
  await ask.click()
  await expect(message).toHaveValue('Unsent question')
  await expect(page.locator('.question')).toHaveText(['First question'])
})

test('Mistral API budget errors leave the draft available without saving a reply', async ({ page }) => {
  const error =
    'Your Mistral plan has no API usage. Enable pay-as-you-go with credits or choose a plan with API access.'
  await page.evaluate((error) => sessionStorage.setItem('mistralChatError', error), error)
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.getByRole('combobox', { name: 'Default provider' }).selectOption('Mistral')
  await page.getByRole('button', { name: 'Sign in to Mistral' }).click()
  await expect(page.getByRole('combobox', { name: 'Model' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('My question')
  await message.press('Enter')
  await expect(page.getByText(error)).toBeVisible()
  await expect(message).toHaveValue('My question')
  await expect(page.locator('.reply')).toHaveCount(0)
})

test('leaving AI settings stops pending model discovery so chat is available', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('pause', 'models'))
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.getByRole('combobox', { name: 'Default provider' }).selectOption('Mistral')
  await page.getByRole('button', { name: 'Sign in to Mistral' }).click()
  await expect(page.getByText('Loading models…')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Send now')
  await message.press('Enter')
  await expect(page.locator('.reply')).toBeVisible()
})

test('changing providers stops pending Mistral requests and ignores late answers', async ({ page }) => {
  await openSavedChat(page)
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('button', { name: 'Sign in to Mistral' }).click()
  const provider = page.getByRole('combobox', { name: 'Default provider' })
  await provider.selectOption('Mistral')
  await page.keyboard.press('Escape')
  const message = page.getByLabel('Message', { exact: true })
  await page.evaluate(() => {
    sessionStorage.setItem('pause', 'ask')
    sessionStorage.setItem('lateReply', 'yes')
  })
  await message.fill('Preserve my draft')
  await message.press('Enter')
  await expect(message).toBeDisabled()
  await expect(page.getByRole('log')).toBeEmpty()
  await expect(page.getByText('Asking Mistral…')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Clear chat' })).toBeEnabled()
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await provider.selectOption('Codex')
  await page.keyboard.press('Escape')
  await expect(message).toBeEnabled()
  await expect(message).toHaveValue('Preserve my draft')
  await expect(page.getByText('Asking Mistral…')).toHaveCount(0)
  await expect(page.getByRole('log')).toContainText('Answer for /Notes')
  await expect(page.getByRole('log')).not.toContainText('Late reply')
})

test('AI settings retry model discovery and fit narrow windows', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('modelsFail', 'yes'))
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await expect(page.getByRole('alert')).toContainText('Could not load models')
  await page.evaluate(() => sessionStorage.removeItem('modelsFail'))
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('combobox', { name: 'Reasoning effort' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 760 })
  await expect
    .poll(() =>
      page.locator('#prefContent').evaluate((element) => element.scrollWidth <= element.clientWidth),
    )
    .toBe(true)
  await page.keyboard.press('Escape')
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.codex))
    .toBe(true)
  await page.evaluate(() => {
    const saved = JSON.parse(sessionStorage.getItem('settings')!)
    saved.value.general.language = 'de'
    saved.value.general.model = 'removed'
    saved.value.general.effort = 'removed'
    saved.value.preferences['/Notes'].theme = 'medieval'
    saved.value.preferences['/Notes'].mode = 'dark'
    sessionStorage.setItem('settings', JSON.stringify(saved))
  })
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'KI-Integration' }).click()
  await expect(page.getByRole('combobox', { name: 'Standardanbieter' })).toHaveValue('Codex')
  await expect(page.getByRole('button', { name: 'Bei Mistral anmelden' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Modell' })).toHaveValue('')
  await expect(page.getByRole('combobox', { name: 'Denkaufwand' })).toHaveValue('')
  await page.getByRole('button', { name: 'Bei Mistral anmelden' }).click()
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  await mistral.getByRole('combobox', { name: 'Modell' }).selectOption('workspace-model')
  await expect(mistral).toContainText('keine Bilder')
  await page.getByRole('button', { name: 'Bei Claude anmelden' }).click()
  const claude = page.getByRole('group', { name: 'Claude', exact: true })
  await expect(claude).toContainText('kein API-Guthaben')
  await expect(claude.getByRole('combobox', { name: 'Modell' })).toHaveValue('')
  await expect(claude.locator('.providerLogo')).toBeVisible()
  expect(
    await page.locator('#prefContent').evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true)
})

test('model dropdowns support type-ahead, Tab and outside clicks', async ({ page }) => {
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await expect(page.locator('.aiSettings select')).toHaveCount(3)
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  const model = page.getByRole('combobox', { name: 'Model', exact: true })
  await model.click()
  await page.keyboard.press('a')
  await page.keyboard.press('Enter')
  await expect(model).toHaveValue('other')
  await model.press('Space')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(model).not.toBeFocused()
  await model.click()
  await page.locator('#prefBar h2').click()
  await expect(page.getByRole('listbox')).toHaveCount(0)
})

test('Settings lists have matching rules and padded library choices across themes', async ({ page }) => {
  for (const [theme, mode] of [
    ['Modern', 'Light'],
    ['Modern', 'Dark'],
    ['Medieval', 'Light'],
    ['Medieval', 'Dark'],
  ]) {
    await selectTheme(page, theme, mode)
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'Properties' }).click()
    const library = page.getByRole('combobox', { name: 'Library', exact: true })
    const rows = page.locator('.orderedSetting')
    await expect(rows.first()).toHaveCSS('margin-top', '16px')
    await expect(rows.last()).toHaveCSS(
      'border-bottom',
      await rows.first().evaluate((row) => getComputedStyle(row).borderTop),
    )
    await library.click()
    const list = page.getByRole('listbox', { name: 'Library' })
    await expect(list).toBeVisible()
    await expect(list.getByRole('option').first()).toHaveCSS('padding', '8px 10px')
    await expect(library).toHaveCSS('outline-style', 'none')
    await page
      .locator('#preferences')
      .screenshot({ path: 'test-results/settings-' + theme + mode + '.png' })
    await list.getByRole('option', { name: 'Other' }).click()
    await expect(library).toHaveValue('/Other')
    await page.keyboard.press('Escape')
  }
})

test('checked folder conversion options remain readable', async ({ page }) => {
  await page.locator('nav [data-tag="Strategy"]').click({ button: 'right' })
  await page.locator('[data-action="convert"]').click()
  await page.getByRole('checkbox', { name: /Move matching notes/ }).check()
  await expect(page.locator('#noteForm label:has(input:checked)')).toHaveCSS(
    'text-decoration-line',
    'none',
  )
})

test('folder defaults, task toggles and path-only moves', async ({ page }) => {
  await page.getByRole('button', { name: /Folder Team Work/ }).click()
  await page.locator('#add').click()
  await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue('Team Work')
  await page.getByLabel('Title').fill('Draft')
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Draft')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['Team Work/Draft.md'])).toBe('')
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: /^Rename folder…\s+F2$/ }).click()
  await expectDialogTitle(page, 'Rename folder')
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Team Work')
  await page.keyboard.press('Escape')
  await page.locator('.tagChip').click()
  await page.getByRole('menuitem', { name: /^Move note…/ }).click()
  await expectDialogTitle(page, 'Move note')
  await expect(page.locator('#noteForm label:has(select)')).toHaveCSS('text-decoration-line', 'none')
  const folder = page.getByRole('combobox', { name: 'Folder' })
  await expect(folder).toBeFocused()
  await folder.click()
  const choices = page.getByRole('listbox', { name: 'Folder' })
  await choices.getByRole('option', { name: 'Empty' }).click()
  await expect(folder).toHaveValue('Empty')
  await folder.click()
  await choices.getByRole('option', { name: 'Library root' }).click()
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  await expect(page.locator('.tagChip')).toHaveCount(0)
  await page.locator('[data-section="all"]').click()
  await page.getByRole('checkbox', { name: 'Review' }).check()
  await expect(page.locator('.rendered li:has(input:checked)')).toHaveCSS(
    'text-decoration-line',
    'line-through',
  )
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('[x] Review')
})
test('assistant requires both a connection and per-library permission', async ({ page }) => {
  const ask = page.getByRole('button', { name: 'Ask your library' })
  await expect(ask).toHaveCount(0)
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'AI integration' }).click()
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await page.getByRole('group', { name: 'Other' }).getByRole('checkbox').check()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await pressShortcut(page, 'nextLibrary')
  await ask.click()
  await page.getByLabel('Message', { exact: true }).fill('Personal')
  await page.keyboard.press('Enter')
  await expect(page.locator('.reply')).toContainText('A test response')
  const prompt = await page.evaluate(() => sessionStorage.getItem('prompt'))
  expect(prompt).toContain('Private.md')
  expect(prompt).not.toContain('A.md')
  await pressShortcut(page, 'nextLibrary')
  await expect(ask).toHaveCount(0)
  await expect(page.locator('.reply')).toHaveCount(0)
})

for (const provider of ['Codex', 'Mistral', 'Claude', 'Ollama']) {
  test(`${provider} reads nested notes and PDF pages on demand and respects current-note scope`, async ({
    page,
  }) => {
    const pdf = new jsPDF()
    pdf.addPage()
    pdf.text('Cedar report', 20, 20)
    await page.evaluate((data) => {
      sessionStorage.setItem('testFile', 'Attachments/Sub/Cedar.pdf')
      sessionStorage.setItem('testData', data)
      sessionStorage.setItem(
        'toolCalls',
        JSON.stringify([
          { tool: 'library_search', callId: 'search', arguments: {} },
          { tool: 'library_read', callId: 'note', arguments: { path: 'Team Work/Plan.md' } },
          {
            tool: 'library_read',
            callId: 'pdf',
            arguments: { path: 'Attachments/Sub/Cedar.pdf', page: 2 },
          },
        ]),
      )
    }, pdf.output())
    await page.reload()
    await page.locator('#settings').click()
    await page.getByRole('tab', { name: 'AI integration' }).click()
    await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
    await page.getByRole('combobox', { name: 'Default provider' }).selectOption(provider)
    if (provider === 'Ollama') {
      await page.getByRole('button', { name: 'Connect to Ollama' }).click()
      await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('library:7b')
    } else {
      const name = provider === 'Codex' ? 'Sign in to ChatGPT' : 'Sign in to ' + provider
      await page.getByRole('button', { name }).click()
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
    }
    await page.keyboard.press('Escape')
    const ask = page.getByRole('button', { name: 'Ask your library' })
    await ask.click()
    await expect(page.locator('.sheetBar .providerLogo')).toHaveAttribute('data-provider', provider)
    const message = page.getByLabel('Message', { exact: true })
    await message.fill('What is planned?')
    await message.press('Enter')
    await expect(page.locator('.reply')).toContainText('Team Work/Plan.md')
    await expect(page.locator('.reply')).toContainText('Attachments/Sub/Cedar.pdf')
    const saved = (key: string) => page.evaluate((key) => sessionStorage.getItem(key), key)
    expect(await saved('provider')).toBe(provider)
    expect(await saved('prompt')).not.toContain('Meeting')
    expect(await saved('search')).not.toContain('Private.md')
    expect(await saved('note')).toContain('Meeting')
    expect(await saved('pdf')).toContain('Cedar report')
    await page.getByRole('button', { name: 'Entire library' }).click()
    await message.fill('Summarize this')
    await message.press('Enter')
    await expect(page.locator('.reply')).toHaveCount(2)
    expect(await saved('prompt')).not.toContain('What is planned?')
    expect(await saved('search')).not.toContain('Plan.md')
    for (const key of ['note', 'pdf']) expect(JSON.parse((await saved(key))!).success).toBe(false)
    await page.reload()
    await expect(ask).toBeVisible()
    await page.locator('#settings').click()
    await page.getByRole('tab', { name: 'AI integration' }).click()
    await page.getByRole('button', { name: provider === 'Ollama' ? 'Disconnect' : 'Sign out' }).click()
    await expect(ask).toHaveCount(0)
  })
}

test('Codex can read an image in a library without Markdown files', async ({ page }) => {
  await page.evaluate(() => {
    const path = 'Attachments/Sketch.png'
    const canvas = document.createElement('canvas')
    sessionStorage.setItem('attachmentsOnly', 'true')
    sessionStorage.setItem('testFile', path)
    sessionStorage.setItem('testData', atob(canvas.toDataURL().split(',')[1]))
    sessionStorage.setItem(
      'toolCalls',
      JSON.stringify([{ tool: 'library_read', callId: 'image', arguments: { path } }]),
    )
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.codex = true
    settings.value.preferences['/Notes'] = { ai: true }
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Describe the sketch')
  await message.press('Enter')
  await expect(page.locator('.reply')).toContainText('Attachments/Sketch.png')
  expect(await page.evaluate(() => sessionStorage.getItem('image'))).toContain('data:image/png;base64,')
})

test('shows and cancels the selected client download before browser sign-in', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('pause', 'login')
    sessionStorage.setItem('download', 'yes')
  })
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'AI integration' }).click()
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true })
  const login = mistral.getByRole('button', { name: 'Sign in to Mistral' })
  await login.click()
  await expect(mistral.getByRole('status')).toContainText('Downloading AI client… 42 MB')
  await expect(page.getByText('Complete sign-in in your browser.')).toHaveCount(0)
  await mistral.getByRole('button', { name: 'Cancel' }).click()
  await expect(login).toBeEnabled()
  await expect(page.getByText('Downloading AI client…')).toHaveCount(0)
})

test('cancels browser sign-in and a pending question without losing the draft', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('pause', 'login'))
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'AI integration' }).click()
  const login = page.getByRole('button', { name: 'Sign in to ChatGPT' })
  await login.click()
  await expect(page.getByText('Complete sign-in in your browser.')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(login).toBeEnabled()
  await page.evaluate(() => sessionStorage.setItem('pause', 'ask'))
  await login.click()
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Still here')
  await message.press('Enter')
  const status = page.locator('.sourceOptions').getByRole('status')
  await expect(status).toHaveText('Asking Codex…')
  const spinner = status.locator('svg')
  await expect(spinner).toBeVisible()
  await expect(spinner).toHaveAttribute('aria-hidden', 'true')
  await expect(spinner).toHaveCSS('animation-name', 'spin')
  await expect(spinner).toHaveCSS('animation-iteration-count', 'infinite')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(spinner).toHaveCSS('animation-name', 'none')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(status).toHaveCount(0)
  await expect(message).toBeEnabled()
  await expect(message).toHaveValue('Still here')
  await expect(page.locator('.reply')).toHaveCount(0)
})

async function openSavedChat(page: Page) {
  await page.evaluate(() => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.codex = true
    for (const root of ['/Notes', '/Other']) {
      settings.value.preferences[root] = {
        ai: true,
        history: [{ question: 'Question', answer: 'Answer for ' + root, sources: [] }],
      }
    }
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Ask your library' }).click()
  await expect(page.getByRole('log')).toContainText('Answer for /Notes')
}

test('chat renders Markdown for new and saved answers while questions and code stay literal', async ({
  page,
}) => {
  await openSavedChat(page)
  const markdown = [
    '## Expenses',
    '',
    'The limit is **CHF 500** per *employee*.',
    '',
    '- Save the `receipt`',
    '- [x] Read the policy',
    '',
    '> Reimbursement is annual.',
    '',
    '| Item | Amount |',
    '| --- | ---: |',
    '| Laptop | CHF 500 |',
    '',
    '```text',
    '**literal** <b>code</b> https://example.org/code',
    '```',
    '',
    '[Details](https://example.org/expenses#limit) or https://example.org/help.',
  ].join('\n')
  await page.evaluate((answer) => sessionStorage.setItem('testAnswer', answer), markdown)
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('**How much?**')
  await message.press('Enter')
  const thread = page.getByRole('log')
  const answer = thread.locator('.reply').last()
  await expect(answer.getByRole('heading', { level: 2 })).toHaveText('Expenses')
  await expect(thread.locator('.question').last()).toHaveText('**How much?**')
  await expect(answer.locator('strong')).toHaveText('CHF 500')
  await expect(answer.locator('em')).toHaveText('employee')
  await expect(answer.locator('li code')).toHaveText('receipt')
  await expect(answer.getByRole('checkbox')).toBeChecked()
  await expect(answer.getByRole('checkbox')).toBeDisabled()
  await expect(answer.locator('blockquote')).toContainText('Reimbursement is annual.')
  await expect(answer.getByRole('cell')).toHaveText(['Laptop', 'CHF 500'])
  await expect(answer.getByRole('cell').last()).toHaveCSS('text-align', /^(?:-webkit-)?right$/)
  await expect(answer.locator('pre code')).toHaveText('**literal** <b>code</b> https://example.org/code')
  await expect(answer.getByRole('button')).toHaveCount(2)
  await answer.getByRole('button', { name: 'Details' }).press('Enter')
  expect(await page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBe(
    'https://example.org/expenses#limit',
  )
  await answer.getByRole('button', { name: 'https://example.org/help' }).click()
  expect(await page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBe('https://example.org/help')
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes'].history.at(-1)
            .answer,
      ),
    )
    .toBe(markdown)
  await page.reload()
  await page.getByRole('button', { name: 'Ask your library' }).click()
  await expect(answer.locator('strong')).toHaveText('CHF 500')
  await message.fill('Follow up')
  await message.press('Enter')
  await expect(thread.locator('.reply')).toHaveCount(3)
  expect(
    await page.evaluate(() => JSON.parse(sessionStorage.getItem('prompt')!).history.at(-1).answer),
  ).toBe(markdown)
})

test('chat keeps unsafe links, HTML and image embeds inert and contains wide tables', async ({
  page,
}) => {
  await openSavedChat(page)
  const markdown = [
    '[Unsafe](javascript:alert(1)) [File](file:///etc/passwd) [Local](../private.md)',
    '',
    '![No download](https://example.org/tracker.png)',
    '',
    '<img src="https://example.org/tracker.png" onerror="alert(1)">',
    '',
    '<script>alert(1)</script>',
    '',
    '| A | B | C | D | E | F | G | H |',
    '| - | - | - | - | - | - | - | - |',
    '| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |',
  ].join('\n')
  await page.evaluate((answer) => sessionStorage.setItem('testAnswer', answer), markdown)
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Show me the data')
  await message.press('Enter')
  const thread = page.getByRole('log')
  const answer = thread.locator('.reply').last()
  await expect(answer).toContainText('Unsafe')
  await expect(answer).toContainText('No download')
  await expect(answer.locator('a, button, img, script, [onerror]')).toHaveCount(0)
  const table = answer.locator('table')
  await expect(table).toBeVisible()
  expect(await table.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
  expect(await thread.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
})

async function openServerSettings(page: Page) {
  await page.getByRole('button', { name: 'Close chat' }).click()
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'MCP servers' }).click()
}

test('MCP tools run automatically, keep receipts and respect the selected library and servers', async ({
  page,
}) => {
  await openSavedChat(page)
  await openServerSettings(page)
  await page.getByRole('button', { name: 'Add Frankfurter' }).click()
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()
  await expect(page.locator('#preferences')).not.toContainText('get_rates')
  await page.keyboard.press('Escape')
  const ask = page.getByRole('button', { name: 'Ask your library' })
  await ask.click()
  await page.evaluate(() => {
    sessionStorage.setItem(
      'toolCalls',
      JSON.stringify([{ callId: 'note', tool: 'library_read', arguments: { path: 'A.md' } }]),
    )
    sessionStorage.setItem(
      'mcpResults',
      JSON.stringify([
        { url: 'https://mcp.frankfurter.dev/', tool: 'convert', success: true, preview: '94 CHF' },
      ]),
    )
  })
  const message = page.getByLabel('Message', { exact: true })
  async function send() {
    await message.fill('Convert this')
    await message.press('Enter')
  }
  await send()
  await expect(page.locator('.mcpReceipt')).toHaveCount(1)
  await expect(page.locator('.mcpReceipt summary')).toContainText('Frankfurter · convert')
  await page.evaluate(() => {
    const calls = JSON.parse(sessionStorage.getItem('mcpResults')!)
    calls.push({ ...calls[0], tool: 'get_rates', success: false, preview: 'Unavailable' })
    sessionStorage.setItem('mcpResults', JSON.stringify(calls))
  })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await send()
  await expect(page.locator('.mcpReceipt')).toHaveCount(2)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.reply').last()).toContainText('A.md')
  const receipt = page.locator('.mcpReceipt').last()
  const summary = receipt.locator(':scope > summary')
  await expect(summary).toHaveText('MCP · 2 calls · 1 failed · Frankfurter')
  await expect(receipt.locator('summary:visible')).toHaveCount(1)
  await summary.click()
  const calls = receipt.locator('details summary')
  await expect(calls).toHaveText([
    'Frankfurter · convert · Succeeded',
    'Frankfurter · get_rates · Failed',
  ])
  await calls.first().click()
  await expect(receipt.locator('pre:visible')).toHaveText('94 CHF')
  await summary.click()
  await expect(calls.first()).toBeHidden()
  const frankfurter = page.getByRole('checkbox', { name: 'Frankfurter' })
  await frankfurter.uncheck()
  await send()
  await expect(page.locator('.reply')).toHaveCount(4)
  const selection = () => page.evaluate(() => sessionStorage.getItem('selectedServers'))
  expect(await selection()).toEqual('[]')
  expect(await page.evaluate(() => sessionStorage.getItem('prompt'))).not.toContain('94 CHF')
  await pressShortcut(page, 'nextLibrary')
  await ask.click()
  await expect(frankfurter).toHaveCount(0)
  await send()
  await expect(page.locator('.reply')).toHaveCount(2)
  expect(await selection()).toEqual('[]')
  await pressShortcut(page, 'nextLibrary')
  await page.reload()
  await ask.click()
  await expect(frankfurter).toBeChecked()
  await expect(page.locator('.mcpReceipt')).toHaveCount(2)
  await openServerSettings(page)
  await page.getByRole('button', { name: 'Disconnect' }).click()
  await page.keyboard.press('Escape')
  await ask.click()
  await expect(frankfurter).toHaveCount(0)
  await send()
  await expect(page.locator('.reply')).toHaveCount(5)
  expect(await selection()).toEqual('[]')
  await expect(page.locator('.mcpReceipt')).toHaveCount(2)
})

test('MCP sign-in is independent of ChatGPT and disconnect forgets only this library’s grant', async ({
  page,
}) => {
  await page.locator('#settings').click()
  const integration = page.getByRole('tab', { name: 'AI integration' })
  const servers = page.getByRole('tab', { name: 'MCP servers' })
  await integration.click()
  await page.getByRole('group', { name: 'Notes' }).getByRole('checkbox').check()
  await servers.click()
  const settings = page.locator('#preferences')
  const url = 'https://example.org/mcp'
  await settings.getByLabel('Name', { exact: true }).fill('Private')
  await settings.getByLabel('URL', { exact: true }).fill(url)
  await settings.getByRole('button', { name: 'Add server' }).click()
  const connect = settings.getByRole('button', { name: 'Connect', exact: true })
  await connect.click()
  const connected = settings.getByText('Connected', { exact: true })
  await expect(connected).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('connectedMcp')!))).toEqual({
    root: '/Notes',
    url,
  })
  await integration.click()
  await page.getByRole('button', { name: 'Sign in to ChatGPT' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await servers.click()
  await expect(connected).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes'].servers[0],
      ),
    )
    .toMatchObject({ enabled: true, oauth: true })
  await page.reload()
  await page.locator('#settings').click()
  await servers.click()
  await expect(connected).toBeVisible()
  const forgotten = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('forgotten') ?? 'null'))
  expect(await forgotten()).toBeNull()
  await page.getByRole('button', { name: 'Disconnect' }).click()
  await expect(connect).toBeEnabled()
  expect(await forgotten()).toEqual({ root: '/Notes', url })
  await page.evaluate(() => {
    sessionStorage.removeItem('forgotten')
    sessionStorage.setItem(
      'revokeWarning',
      'Disconnected locally. Revoke access on the service’s website.',
    )
  })
  await connect.click()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(settings).not.toContainText(url)
  await expect(settings.getByRole('alert')).toContainText('Private · Disconnected locally.')
  expect(await forgotten()).toEqual({ root: '/Notes', url })
})

test('a legacy OAuth challenge prompts for reconnection without losing the chat answer', async ({
  page,
}) => {
  await openSavedChat(page)
  await page.evaluate(() => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    const url = 'https://example.org/mcp'
    settings.value.preferences['/Notes'].servers = [
      { name: 'Private', url, enabled: true, tools: ['read'] },
    ]
    sessionStorage.setItem('settings', JSON.stringify(settings))
    sessionStorage.setItem(
      'toolCalls',
      JSON.stringify([
        {
          kind: 'mcpUnavailable',
          url,
          reconnect: true,
          message: 'Reconnect this server in MCP settings',
        },
      ]),
    )
  })
  await page.reload()
  await page.locator('#settings').click()
  await page.getByRole('tab', { name: 'MCP servers' }).click()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()
  await expect(page.locator('#prefContent')).not.toContainText('signed in through Codex')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask your library' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Look up a phrase')
  await message.press('Enter')
  await expect(page.locator('.reply').last()).toContainText('A test response')
  await expect(page.getByRole('checkbox', { name: 'Private' })).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('connectedMcp'))).toBeNull()
  await openServerSettings(page)
  await expect(page.getByText('Sign in again to use this server.')).toBeVisible()
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()
})

test('MCP connections validate endpoints, reject empty discovery and support cancellation', async ({
  page,
}) => {
  await openSavedChat(page)
  await openServerSettings(page)
  const settings = page.locator('#preferences')
  async function add(url: string) {
    await settings.getByLabel('Name', { exact: true }).fill('Example')
    await settings.getByLabel('URL', { exact: true }).fill(url)
    await settings.getByRole('button', { name: 'Add server' }).click()
  }
  for (const url of ['http://example.com', 'https://user:secret@example.org', 'stdio:../test']) {
    await add(url)
    await expect(settings.getByRole('alert')).toContainText('Invalid URL')
  }
  await add('stdio:empty')
  const connect = settings.getByRole('button', { name: 'Connect', exact: true })
  await connect.click()
  await expect(settings.getByRole('alert')).toContainText('No tools marked read-only')
  await settings.getByRole('button', { name: 'Remove' }).click()
  await add('https://example.com')
  await add('https://example.com/')
  await expect(settings.getByRole('alert')).toContainText('Server already added')
  await page.evaluate(() => sessionStorage.setItem('pause', 'connect'))
  await connect.click()
  await settings.getByRole('button', { name: 'Cancel' }).click()
  await expect(connect).toBeEnabled()
  await expect(settings.getByRole('button', { name: 'Disconnect' })).toHaveCount(0)
})

test('switching and clearing chats isolates all providers across restarts', async ({ page }) => {
  await openSavedChat(page)
  const log = page.getByRole('log')
  const clear = page.locator('.sheetBar').getByRole('button', { name: 'Clear chat' })
  const message = page.getByLabel('Message', { exact: true })
  async function switchProvider(provider: string) {
    await pressShortcut(page, 'settings')
    await page.getByRole('tab', { name: 'AI integration' }).click()
    const login = page.getByRole('button', {
      name: provider === 'Ollama' ? 'Connect to Ollama' : 'Sign in to ' + provider,
    })
    if (await login.isVisible()) {
      await login.click()
      if (provider === 'Ollama')
        await page
          .getByRole('group', { name: 'Ollama', exact: true })
          .getByRole('combobox')
          .selectOption('library:7b')
    }
    await page.getByRole('combobox', { name: 'Default provider' }).selectOption(provider)
    await page.keyboard.press('Escape')
    await expect(page.locator('.sheetBar')).toContainText(provider)
  }
  async function clearProvider(provider: string) {
    await clear.click()
    const dialog = page.getByRole('dialog', { name: 'Clear chat' })
    await expect(dialog).toContainText(provider)
    await dialog.getByRole('button', { name: 'Clear chat' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(log).toBeEmpty()
    await expect(clear).toBeDisabled()
  }
  await switchProvider('Mistral')
  await expect(log).toBeEmpty()
  await message.fill('Mistral question')
  await message.press('Enter')
  await expect(log).toContainText('Mistral question')
  await switchProvider('Claude')
  await expect(log).toBeEmpty()
  await message.fill('Claude question')
  await message.press('Enter')
  await expect(log).toContainText('Claude question')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('prompt')!).history)).toEqual([])
  await switchProvider('Ollama')
  await expect(log).toBeEmpty()
  await message.fill('Local question')
  await message.press('Enter')
  await expect(log).toContainText('Local question')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('prompt')!).history)).toEqual([])
  await switchProvider('Codex')
  await expect(log).toContainText('Answer for /Notes')
  await expect(log).not.toContainText('Mistral question')
  await message.fill('Codex follow-up')
  await message.press('Enter')
  await expect(log).toContainText('Codex follow-up')
  await switchProvider('Mistral')
  await expect(log.locator('.question')).toHaveText(['Mistral question'])
  await clearProvider('Mistral')
  await page.reload()
  await page.getByRole('button', { name: 'Ask your library' }).click()
  await expect(log).toBeEmpty()
  await message.fill('New Mistral question')
  await message.press('Enter')
  await expect(log).toContainText('New Mistral question')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('prompt')!).history)).toEqual([])
  await switchProvider('Codex')
  await expect(log.locator('.question')).toHaveText(['Question', 'Codex follow-up'])
  await clearProvider('Codex')
  await switchProvider('Claude')
  await expect(log.locator('.question')).toHaveText(['Claude question'])
  await clearProvider('Claude')
  await switchProvider('Ollama')
  await expect(log.locator('.question')).toHaveText(['Local question'])
  await clearProvider('Ollama')
  await switchProvider('Mistral')
  await expect(log.locator('.question')).toHaveText(['New Mistral question'])
})

test('clearing chat removes only this library’s history and keeps unsent text', async ({ page }) => {
  await openSavedChat(page)
  const clear = page.locator('.sheetBar').getByRole('button', { name: 'Clear chat' })
  const dialog = page.getByRole('dialog', { name: 'Clear chat' })
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('New question')
  await clear.click()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(clear).toBeFocused()
  await expect(page.getByRole('log')).toContainText('Answer for /Notes')
  await clear.press('Enter')
  await dialog.getByRole('button', { name: 'Clear chat' }).click()
  await expect(message).toBeFocused()
  await expect(clear).toBeDisabled()
  await expect(page.getByRole('log')).toBeEmpty()
  await page.reload()
  const ask = page.getByRole('button', { name: 'Ask your library' })
  await ask.click()
  await expect(page.getByRole('log')).toBeEmpty()
  await expect(message).toHaveValue('New question')
  await message.press('Enter')
  await expect(page.getByRole('log')).toContainText('A test response')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('prompt')!).history)).toEqual([])
  await pressShortcut(page, 'nextLibrary')
  await ask.click()
  await expect(page.getByRole('log')).toContainText('Answer for /Other')
})

test('clearing chat ignores a late reply after cancellation', async ({ page }) => {
  await openSavedChat(page)
  await page.evaluate(() => {
    sessionStorage.setItem('pause', 'ask')
    sessionStorage.setItem('lateReply', 'yes')
  })
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Pending question')
  await message.press('Enter')
  await expect(message).toBeDisabled()
  await page.getByRole('button', { name: 'Clear chat' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear chat' }).click()
  await expect(message).toBeEnabled()
  await expect(message).toHaveValue('')
  await expect(page.getByRole('log')).toBeEmpty()
})

test('a failed clear keeps chat history and allows retry', async ({ page }) => {
  await openSavedChat(page)
  await page.evaluate(() => sessionStorage.setItem('failWrite', 'settings'))
  await page.getByRole('button', { name: 'Clear chat' }).click()
  const dialog = page.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: 'Clear chat' })
  await confirm.click()
  await expect(dialog.getByRole('alert')).toContainText('Disk full')
  await expect(page.locator('.reply')).toContainText('Answer for /Notes')
  await page.evaluate(() => sessionStorage.removeItem('failWrite'))
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('log')).toBeEmpty()
})

test('loads JSON settings and restores pending edits when switching libraries', async ({ page }) => {
  await page.evaluate(() => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.general = { automatic: false, language: 'de' }
    settings.value.preferences = { '/Notes': { mode: 'dark' }, '/Other': { theme: 'medieval' } }
    settings.value.lastLibrary = '/Other'
    sessionStorage.setItem('settings', JSON.stringify(settings))
    const drafts = JSON.parse(sessionStorage.getItem('drafts')!)
    drafts.value = {
      '/Notes': {
        'Z.md': { base: 'Last page.', text: 'Restored' },
        'Team Work/.cache/Draft.md': { base: 'Original', text: 'Private' },
      },
    }
    sessionStorage.setItem('drafts', JSON.stringify(drafts))
    localStorage.setItem('last', '/Notes')
  })
  await page.reload()
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'medieval')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.getByRole('button', { name: /Zoom zurücksetzen/ })).toHaveText('100%')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Z.md']))
    .toBe('Restored')
  await expect
    .poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('drafts')!).value))
    .toEqual({ '/Notes': { 'Team Work/.cache/Draft.md': { base: 'Original', text: 'Private' } } })
  await expect(page.locator('[data-section="all"] .count')).toHaveText('3')
  expect(await page.evaluate(() => localStorage.getItem('last'))).toBe('/Notes')
})

test('failed settings creation allows retry', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.clear()
    sessionStorage.setItem('failWrite', 'settings')
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Disk full')
  await page.evaluate(() => sessionStorage.removeItem('failWrite'))
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  expect(
    await page.evaluate(() => JSON.parse(sessionStorage.getItem('settings')!).value.lastLibrary),
  ).toBe('/Notes')
})

test('invalid settings are reported without overwriting the file', async ({ page }) => {
  const malformed = JSON.stringify({ revision: '1', value: { general: null } })
  await page.evaluate((malformed) => {
    sessionStorage.setItem('settings', malformed)
  }, malformed)
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Invalid settings.json')
  expect(await page.evaluate(() => sessionStorage.getItem('settings'))).toBe(malformed)
})

async function replaceNoteBody(page: Page, lines: string[]) {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.locator('.cm-content').evaluate((editor, text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
  }, lines.join('\n'))
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content')).not.toBeFocused()
}

async function pasteIntoEditor(page: Page, text: string, file?: { name: string; data: string }) {
  await page.locator('.cm-content').evaluate(
    (editor, { text, file }) => {
      const clipboardData = new DataTransfer()
      if (text) clipboardData.setData('text/plain', text)
      if (file) clipboardData.items.add(new File([file.data], file.name))
      editor.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
      )
    },
    { text, file },
  )
}

async function dropFilesAt(
  container: Locator,
  word: string,
  ...files: { name: string; data: string }[]
) {
  const position = await textPosition(container, word)
  await container.page().evaluate(
    ({ x, y, files }) => {
      const dataTransfer = new DataTransfer()
      for (const file of files) dataTransfer.items.add(new File([file.data], file.name))
      const options = { clientX: x, clientY: y, bubbles: true, cancelable: true, dataTransfer }
      const target = document.elementFromPoint(x, y)!
      if (target.dispatchEvent(new DragEvent('dragover', options))) throw Error('Drop not accepted')
      const caret = document.querySelector('.fileDropCaret')?.getBoundingClientRect()
      if (!caret || Math.abs(caret.left - x) > 2 || y < caret.top || y > caret.bottom)
        throw Error('Missing drop caret at the pointer')
      target.dispatchEvent(new DragEvent('drop', options))
      if (document.querySelector('.fileDropCaret')) throw Error('Drop caret still visible')
    },
    { ...position, files },
  )
}

test('pasting an image shows it immediately, fits the page and supports undo', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('AB')
  await page.keyboard.press('ArrowLeft')
  const image = {
    name: 'Wide map.SVG',
    data: '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="1500"></svg>',
  }
  await pasteIntoEditor(page, 'ignored', image)
  const line = page.locator('.cm-activeLine')
  const preview = page.locator('.cm-content img')
  await expect(preview).toBeVisible()
  await expect(page.locator('.cm-content')).toBeFocused()
  await expect(line).toHaveText('B')
  await page.keyboard.type('C')
  await expect(line).toHaveText('CB')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(line).toHaveText('AB')
  await expect(preview).toHaveCount(0)
  await page.keyboard.press((await isMac(page)) ? 'Meta+Shift+z' : 'Control+y')
  await expect(line).toHaveText('B')
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(3000)
  for (const width of [1280, 480]) {
    await page.setViewportSize({ width, height: 800 })
    await expect
      .poll(() =>
        preview.evaluate(
          (image) =>
            image.getBoundingClientRect().width <=
            image.closest('.noteBody')!.getBoundingClientRect().width,
        ),
      )
      .toBe(true)
  }
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toBe('---\ntags: [Strategy]\nAuthor: Maya\n---\nA![[Wide map.SVG]]\nB')
})

const mapImage = {
  name: 'Map.svg',
  data: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"></svg>',
}

async function lastParagraphBeforeImageLoad(page: Page) {
  await replaceNoteBody(page, [...Array(70).fill('Paragraph\n'), 'Last line'])
  const paper = page.locator('.paper.reading')
  await paper.evaluate((element) => element.scrollTo(0, element.scrollHeight))
  await page.evaluate(() => sessionStorage.setItem('holdImage', 'yes'))
  return page.locator('.cm-content p').filter({ hasText: 'Last line' })
}

async function expectLoadedImageInView(page: Page, target: string) {
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain(`![[${target}]]\nLast line`)
  await page.evaluate(() => {
    sessionStorage.removeItem('holdImage')
    window.dispatchEvent(new Event('resume-image'))
  })
  const preview = page.locator('.cm-content img')
  await expect(preview).toHaveJSProperty('naturalHeight', 360)
  await expect(preview).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.cm-activeLine')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.cm-activeLine')).toHaveText('Last line')
}

test('pasting a nested image uses its unambiguous path and scrolls it into view after loading', async ({
  page,
}) => {
  const path = 'Attachments/Trips/Map.svg'
  await page.evaluate(
    ({ path, data }) => {
      const info = { size: data.length, created: null, modified: 12345 }
      sessionStorage.setItem('nativePaste', path)
      sessionStorage.setItem('testFile', path)
      sessionStorage.setItem('testData', data)
      sessionStorage.setItem(
        'attachmentFiles',
        JSON.stringify({ [path]: info, 'Attachments/Map.svg': info }),
      )
    },
    { path, data: mapImage.data },
  )
  await page.reload()
  const last = await lastParagraphBeforeImageLoad(page)
  await clickPreviewText(last, 'Last')
  await pasteIntoEditor(page, '')
  await expectLoadedImageInView(page, path)
  await expect(page.locator('#attachmentToggle .count')).toHaveText('2')
})

test('dropping an image in a long note keeps the loaded preview and caret in view', async ({ page }) => {
  const last = await lastParagraphBeforeImageLoad(page)
  await dropFilesAt(last, 'Last', mapImage)
  await expectLoadedImageInView(page, mapImage.name)
})

test('dropping files into a preview uses the pointer position and ignores the clipboard', async ({
  page,
}) => {
  await replaceNoteBody(page, ['Earlier', '', 'LeftRight'])
  await page.evaluate(() => sessionStorage.setItem('nativePaste', 'Attachments/Clipboard.txt'))
  const editor = page.locator('.cm-content')
  await dropFilesAt(
    editor.locator('p').last(),
    'Right',
    { name: 'Key.pdf', data: 'key' },
    { name: 'Map.svg', data: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"></svg>' },
  )
  await expect(editor.locator('img')).toBeVisible()
  await expect(editor).toBeFocused()
  await expect(editor.locator('.cm-activeLine')).toHaveText('Right')
  await page.keyboard.type('X')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('Earlier\n\nLeft[[Key.pdf]]\n![[Map.svg]]\nXRight')
  expect(await page.evaluate(() => sessionStorage.getItem('testFile'))).toBe('Attachments/Map.svg')
})

test('a file drop in source only uses the selection as a label when dropped on it', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Keep this here')
  const line = page.locator('.cm-activeLine')
  await clickPreviewText(line, 'this')
  await page.keyboard.press('Shift+Home')
  await dropFilesAt(line, 'here', { name: 'Report.pdf', data: 'file' })
  await expect(line).toHaveText('Keep this [[Report.pdf]]here')
  await page.keyboard.type('X')
  await expect(line).toHaveText('Keep this [[Report.pdf]]Xhere')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Read more')
  await page.keyboard.press('Shift+Home')
  await dropFilesAt(line, 'more', { name: 'Guide.txt', data: 'guide' })
  await expect(line).toHaveText('[[Guide.txt|Read more]]')
})

test('native file drops use the note body and release files dropped outside it', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativeWindow', 'yes')
    sessionStorage.setItem('nativePaste', 'Attachments/Guide (1).pdf')
  })
  await page.reload()
  const title = await textPosition(page.locator('.noteTitle'), 'A')
  await page.evaluate(
    (position) => (window as any).notifyFileDrop({ ...position, selection: 43 }),
    title,
  )
  expect(await page.evaluate(() => sessionStorage.getItem('closedResource'))).toBe('43')
  expect(await page.evaluate(() => sessionStorage.getItem('attachmentFiles'))).toBeNull()

  const paragraph = await textPosition(page.locator('.cm-content p').first(), 'library')
  await page.evaluate(
    (position) => (window as any).notifyFileDrop({ ...position, selection: 42 }),
    paragraph,
  )
  await expect(page.locator('.cm-activeLine')).toHaveText(
    'A short paragraph about the [[Guide (1).pdf]]library.',
  )
  expect(await page.evaluate(() => sessionStorage.getItem('closedResource'))).toBe('43')
})

test('native file paste uses the final name and selected text, and a failed paste leaves the selection intact', async ({
  page,
}) => {
  await page.evaluate(() => sessionStorage.setItem('nativePaste', 'error'))
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Open this')
  await page.keyboard.press('Shift+Home')
  await pasteIntoEditor(page, '')
  await expect(page.getByText('Disk full')).toBeVisible()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Open this')
  await page.evaluate(() => {
    sessionStorage.setItem('nativePaste', 'Attachments/Brief (2).txt')
    sessionStorage.setItem('retainedPaste', 'yes')
  })
  await pasteIntoEditor(page, '')
  await expect(page.locator('.cm-activeLine')).toHaveText('[[Brief (2).txt|Open this]]')
  await expect(page.getByText(/The original could not be removed/)).toBeVisible()
  await page.keyboard.press('Escape')
  const link = page.locator('.cm-content .link')
  await expect(link).toHaveText('Open this')
  await link.click()
  await expect(page.getByRole('dialog')).toContainText('Brief (2).txt')
})

test('file paste remembers the caret while the user edits and moves the selection', async ({ page }) => {
  await page.evaluate(() => {
    sessionStorage.setItem('nativePaste', 'Attachments/A.md')
    sessionStorage.setItem('holdPaste', 'yes')
  })
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('End')
  await pasteIntoEditor(page, '')
  await page.keyboard.press('Home')
  await page.keyboard.type('Start ')
  await page.evaluate(() => window.dispatchEvent(new Event('resume-paste')))
  await expect(page.locator('.cm-activeLine')).toHaveText('Start End[[Attachments/A.md]]')
  await page.keyboard.type('and ')
  await expect(page.locator('.cm-activeLine')).toHaveText('Start and End[[Attachments/A.md]]')
})

test('selected text becomes the image description or web link label and plain paste stays literal', async ({
  page,
}) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Read [this]')
  await page.keyboard.press('Shift+Home')
  const url = 'https://example.org/page_(two)#section'
  await pasteIntoEditor(page, url)
  await page.keyboard.press('Escape')
  const link = page.locator('.cm-content .link')
  await expect(link).toHaveText('Read [this]')
  await link.click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBe(url)
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await pasteIntoEditor(page, 'Landscape\nNext')
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('Shift+End')
  await pasteIntoEditor(page, '', {
    name: 'View.svg',
    data: '<svg xmlns="http://www.w3.org/2000/svg"/>',
  })
  await expect(page.locator('.cm-content img')).toHaveAttribute('alt', 'Landscape')
  await expect(page.locator('.cm-activeLine')).toHaveText('Next')
  await pasteIntoEditor(page, url)
  await expect(page.locator('.cm-activeLine')).toHaveText(url + 'Next')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('![[View.svg|Landscape]]\n' + url + 'Next')
})

test('Wikilink suggestions distinguish paths and support keyboard selection', async ({ page }) => {
  await page.clock.install()
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' [[Pl')
  const popup = page.locator('.cm-tooltip-autocomplete')
  const option = popup.getByRole('option').filter({ hasText: 'Team Work/Plan.md' })
  const detail = option.locator('.cm-completionDetail')
  await expect(option).toHaveAttribute('aria-selected', 'true')
  await expect(option).toHaveCSS('padding', '8px 10px')
  await expect(popup).toHaveCSS('border-radius', '8px')
  await expect(option.locator('.cm-completionLabel')).toHaveCSS('font-size', '13px')
  await expect(detail).toHaveCSS('font-size', '12px')
  expect(await detail.evaluate((element) => getComputedStyle(element, '::before').content)).toBe('"·"')
  for (const theme of ['modern', 'medieval']) {
    for (const mode of ['light', 'dark']) {
      await page.evaluate((values) => Object.assign(document.documentElement.dataset, values), {
        theme,
        mode,
      })
      const titleColor = await option.evaluate((element) => getComputedStyle(element).color)
      await expect(detail).not.toHaveCSS('color', titleColor)
    }
  }
  await page.clock.fastForward(100) // CodeMirror ignores Enter during its 75 ms interaction delay.
  await page.keyboard.press('Enter')
  await expect(popup).toHaveCount(0)
  await expect(page.locator('.cm-line').first()).toContainText('[[Plan]]')
})

test('Wikilink Create note waits for confirmation and completes the renamed link', async ({ page }) => {
  await page.clock.install()
  await page.locator('nav [data-tag="Team Work"]').click()
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' [[Pl')
  const popup = page.locator('.cm-tooltip-autocomplete')
  const create = popup.getByRole('option', { name: 'Create note' })
  await expect(popup).toContainText('Plan')
  await expect(create).toHaveCount(0)
  await page.keyboard.type('anning')
  await expect(create).toBeVisible()
  await create.click()
  const dialog = page.getByRole('dialog', { name: 'Add note' })
  await expect(dialog.getByLabel('Title')).toHaveValue('Planning')
  await expect(dialog.getByLabel('Folder')).toHaveValue('Team Work')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content')).toBeFocused()
  await expect(page.locator('.cm-line').first()).toHaveText('## Agenda [[Planning')
  const library = () => page.evaluate(() => (window as any).libraries['/Notes'])
  expect(Object.keys(await library())).toHaveLength(3)
  await expect
    .poll(() => page.evaluate(() => document.getSelection()?.anchorNode?.textContent))
    .toBe('## Agenda [[Planning')
  await page.keyboard.type(' session')
  await expect(create).toBeVisible()
  await page.clock.fastForward(100)
  await page.keyboard.press('Enter')
  await expect(dialog.getByLabel('Title')).toHaveValue('Planning session')
  await dialog.getByLabel('Title').fill('Workshop')
  await dialog.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Workshop')
  await expect.poll(library).toMatchObject({
    'Team Work/Workshop.md': '',
    'Team Work/Plan.md': '## Agenda [[Workshop]]\n\nMeeting with [[A]].',
  })
})

test('missing Wikilinks require confirmation and update only the clicked target', async ({ page }) => {
  await page.locator('nav [data-tag="Team Work"]').click()
  const link = '[[Proposal.md#Summary|draft]]'
  await replaceNoteBody(page, [link, '', 'Review ' + link])
  const missing = page.locator('.cm-content .link.missing').last()
  await missing.click()
  const dialog = page.getByRole('dialog', { name: 'Add note' })
  await expect(dialog.getByLabel('Title')).toHaveValue('Proposal')
  await expect(dialog.getByLabel('Folder')).toHaveValue('Team Work')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const library = () => page.evaluate(() => (window as any).libraries['/Notes'])
  expect(Object.keys(await library())).toHaveLength(3)
  await missing.click()
  await dialog.getByLabel('Title').fill('Z')
  await dialog.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect.poll(library).toMatchObject({
    'Team Work/Z.md': '',
    'Team Work/Plan.md': link + '\n\nReview [[Team Work/Z.md#Summary|draft]]',
  })
})

test('a missing Wikilink allows a different folder and preserves the source on collision', async ({
  page,
}) => {
  await replaceNoteBody(page, ['[[Other/Proposal]]'])
  await page.locator('.cm-content .link.missing').click()
  const dialog = page.getByRole('dialog', { name: 'Add note' })
  const folder = dialog.getByLabel('Folder')
  await expect(folder).toHaveValue('')
  await expect(dialog.getByLabel('Title')).toHaveValue('Proposal')
  await folder.selectOption('Team Work')
  await dialog.getByLabel('Title').fill('Plan')
  await dialog.getByRole('button', { name: 'Create note' }).click()
  await expect(dialog).toContainText('Collision')
  const library = () => page.evaluate(() => (window as any).libraries['/Notes'])
  expect((await library())['A.md']).toContain('[[Other/Proposal]]')
  await dialog.getByLabel('Title').fill('Proposal')
  await dialog.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Proposal')
  await expect.poll(library).toMatchObject({
    'Team Work/Proposal.md': '',
    'A.md': '---\ntags: [Strategy]\nAuthor: Maya\n---\n[[Proposal]]',
  })
})

test('a missing Wikilink can be confirmed unchanged in the source folder', async ({ page }) => {
  await page.locator('nav [data-tag="Team Work"]').click()
  await replaceNoteBody(page, ['[[Proposal]]'])
  await page.locator('.cm-content .link.missing').click()
  await page.getByRole('button', { name: 'Create note' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('Proposal')
  expect(await page.evaluate(() => (window as any).libraries['/Notes'])).toMatchObject({
    'Team Work/Proposal.md': '',
    'Team Work/Plan.md': '[[Proposal]]',
  })
})

for (const blanks of [1, 2]) {
  test(`separate lists edit independently with ${blanks} blank ${blanks === 1 ? 'line' : 'lines'}`, async ({
    page,
  }) => {
    const bullets = ['- Normal list without', '- This is so and so', '- And it looks like this']
    const tasks = ['- [ ] This is a checkbox list', '- [ ] And it is fire!']
    await replaceNoteBody(page, [...bullets, ...Array(blanks).fill(''), ...tasks])
    const editor = page.locator('.cm-content')
    const lists = editor.locator(':scope > .rendered > ul')
    const lines = editor.locator(':scope > .cm-line')
    await expect(lists).toHaveCount(2)
    await expect(lines).toHaveCount(blanks)
    await expect(lists.locator('li > p')).toHaveCount(0)
    for (const theme of ['Modern', 'Medieval']) {
      await selectTheme(page, theme)
      await page.evaluate(() => document.fonts.ready)
      const first = (await lists.first().boundingBox())!
      const second = (await lists.last().boundingBox())!
      const height = (await lines.first().boundingBox())!.height
      expect(first.height).toBeCloseTo(height * bullets.length, 0)
      expect(second.height).toBeCloseTo(height * tasks.length, 0)
      expect(second.y - first.y - first.height).toBeCloseTo(height * blanks, 0)
      await clickPreviewText(lists.first(), 'looks')
      await expect(lists).toHaveCount(1)
      await expect(lists.getByRole('checkbox')).toHaveCount(2)
      await expect(editor.locator('.cm-activeLine')).toHaveText(bullets[2])
      await page.keyboard.press('Escape')
      await clickPreviewText(lists.last(), 'fire')
      await expect(lists).toHaveCount(1)
      await expect(lists.locator('li')).toHaveCount(3)
      await expect(editor.locator('.cm-activeLine')).toHaveText(tasks[1])
      await page.keyboard.press('Escape')
    }
    for (let index = 0; index < blanks; index++) {
      await lines.nth(index).click()
      await expect(lines.nth(index)).toHaveClass(/cm-activeLine/)
      await expect(lists).toHaveCount(2)
    }
    await page.keyboard.type('Between')
    await expect(editor.locator('.cm-activeLine')).toHaveText('Between')
    await expect
      .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
      .toContain([...bullets, ...Array(blanks - 1).fill(''), 'Between', ...tasks].join('\n'))
  })
}

test('separated ordered lists continue and renumber independently', async ({ page }) => {
  await replaceNoteBody(page, ['1. First', '', '2. Next', '3. Last'])
  const editor = page.locator('.cm-content')
  const lists = editor.locator(':scope > .rendered > ol')
  await expect(lists).toHaveCount(2)
  await clickPreviewText(lists.last(), 'Next')
  await page.keyboard.press('Tab')
  await expect(editor.locator('.cm-activeLine')).toHaveText('2. Next')
  await expect(lists).toHaveText('First')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  expect(await editor.locator('.cm-line').allTextContents()).toEqual(['', '2. Next', '3. ', '4. Last'])
  await page.keyboard.type('Inserted')
  await page.keyboard.press('Escape')
  await clickPreviewText(lists.first(), 'First')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  expect(await editor.locator('.cm-line').allTextContents()).toEqual(['1. First', '2. ', ''])
  await expect(lists).toHaveAttribute('start', '2')
})

test('list separators preserve checkbox offsets and paragraphs inside an item', async ({ page }) => {
  const first = ['- First', '', '  More detail', '  - Child']
  await replaceNoteBody(page, [...first, '  ', '- [ ] Second', '', '- [ ] Last'])
  const editor = page.locator('.cm-content')
  const lists = editor.locator(':scope > .rendered > ul')
  await expect(lists).toHaveCount(3)
  await expect(lists.first().locator('p')).toHaveText(['First', 'More detail'])
  await expect(lists.first().locator('ul > li')).toHaveText('Child')
  await editor.getByRole('checkbox', { name: 'Last' }).check()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain([...first, '  ', '- [ ] Second', '', '- [x] Last'].join('\n'))
})

test('unordered lists use em dashes at every level and preserve task and number markers', async ({
  page,
}) => {
  await replaceNoteBody(page, ['- Parent', '  - Child', '  - [x] Done', '', '1. First'])
  const parent = page.locator('.rendered > ul > li')
  const children = parent.locator('ul > li')
  await expect(parent).toHaveCSS('list-style-type', /—/)
  await expect(parent).toHaveCSS('text-decoration-line', 'none')
  await expect(children.first()).toHaveCSS('list-style-type', /—/)
  await expect(children.last()).toHaveCSS('list-style-type', 'none')
  await expect(children.last().getByRole('checkbox')).toBeChecked()
  await expect(page.locator('.rendered ol > li')).toHaveCSS('list-style-type', 'decimal')
})

test('Tab and Shift+Tab keep focus without editing prose or list markers in code', async ({ page }) => {
  await replaceNoteBody(page, ['Paragraph', '', '~~~', '- A', '- B', '~~~'])
  const editor = page.locator('.cm-content')
  for (const [selector, word] of [
    ['p', 'Paragraph'],
    ['pre', 'B'],
  ]) {
    await clickPreviewText(editor.locator(selector), word)
    await page.keyboard.press('Shift+End')
    const before = await editor.textContent()
    for (const key of ['Tab', 'Shift+Tab']) {
      await page.keyboard.press(key)
      await expect(editor).toBeFocused()
      expect(await editor.textContent()).toBe(before)
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(word)
    }
    await page.keyboard.press('Escape')
    await expect(editor).not.toBeFocused()
  }
})

test('Tab nests list items with their children and Shift+Tab restores them', async ({ page }) => {
  const lines = ['- Parent', '- [ ] Child', '  continued', '  - Grandchild', '- Last']
  await replaceNoteBody(page, lines)
  const editor = page.locator('.cm-content')
  await clickPreviewText(editor.locator('ul').first(), 'Child')
  await page.keyboard.press('Tab')
  await expect(editor).toBeFocused()
  expect(await editor.locator('.cm-line').allTextContents()).toEqual([
    '- Parent',
    '  - [ ] Child',
    '    continued',
    '    - Grandchild',
    '- Last',
  ])
  expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(8)
  await page.keyboard.press('ControlOrMeta+e')
  await expect(editor.locator('ul ul ul > li')).toHaveText('Grandchild')
  await page.keyboard.press('ControlOrMeta+e')
  await expect(editor).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  expect(await editor.locator('.cm-line').allTextContents()).toEqual(lines)
  await page.keyboard.press('Escape')
  await expect(editor.locator('ul ul > li')).toHaveText('Grandchild')
})

test('Tab and Shift+Tab renumber both levels in one undo step and save the numbers', async ({
  page,
}) => {
  const original = ['10. Parent', '11. Child', '12. Last']
  const nested = ['10. Parent', '    1. Child', '11. Last']
  await replaceNoteBody(page, original)
  const editor = page.locator('.cm-content')
  const lines = () => editor.locator('.cm-line').allTextContents()
  await clickPreviewText(editor.locator('ol'), 'Child')
  await page.keyboard.press('Tab')
  expect(await lines()).toEqual(nested)
  expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(nested[1].indexOf('Child'))
  await page.keyboard.press('ControlOrMeta+z')
  expect(await lines()).toEqual(original)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  expect(await lines()).toEqual(original)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await lines()).toEqual(nested)
  await page.keyboard.press('Escape')
  await expect(editor.locator('ol ol > li')).toHaveText('Child')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain(nested.join('\n'))
})

test('Medieval lists cycle through five drawings and keep each frame when checked', async ({ page }) => {
  await replaceNoteBody(page, [
    '- [ ] One',
    '- Ordinary',
    '- [ ] Two',
    '- [ ] Three',
    '- [ ] Four',
    '- [ ] Five',
    '- [ ] Six',
  ])
  const tasks = page.locator('.cm-content').getByRole('checkbox')
  const frames = () =>
    tasks.evaluateAll((inputs) => inputs.map((input) => getComputedStyle(input, '::before').maskImage))
  await expect(tasks).toHaveCount(6)
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    const empty = await frames()
    expect(new Set(empty.slice(0, 5)).size).toBe(5)
    expect(empty[5]).toBe(empty[0])
    for (const task of await tasks.all()) await task.check()
    expect(await frames()).toEqual(empty)
    const marks = await tasks.evaluateAll((inputs) =>
      inputs.map((input) => getComputedStyle(input).backgroundImage),
    )
    expect(new Set(marks.slice(0, 5)).size).toBe(5)
    expect(marks[5]).toBe(marks[0])
    for (const task of await tasks.all()) await task.uncheck()
  }
})

test('Medieval task checkboxes toggle without changing the list line height', async ({ page }) => {
  await replaceNoteBody(page, ['- Ordinary', '- [ ] Review'])
  const items = page.locator('.cm-content li')
  const task = page.getByRole('checkbox', { name: 'Review' })
  await expect(task).not.toHaveCSS('appearance', 'none')
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    await page.evaluate(() => document.fonts.ready)
    const height = await items.first().evaluate((item) => getComputedStyle(item).height)
    await expect(task).toHaveCSS('appearance', 'none')
    const frame = await task.evaluate((input) => getComputedStyle(input, '::before').maskImage)
    expect(frame).toContain('checkbox.svg')
    await expect(items.last()).toHaveCSS('height', height)
    const empty = await task.evaluate((input) => getComputedStyle(input).backgroundImage)
    await task.check()
    await expect(task).not.toHaveCSS('background-image', empty)
    await expect(items.last()).toHaveCSS('height', height)
    await task.uncheck()
    await expect(task).toHaveCSS('background-image', empty)
  }
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(task).not.toHaveCSS('appearance', 'none')
})

test('Medieval Select all distinguishes partial and full selections', async ({ page }) => {
  await selectTheme(page, 'Medieval', 'Dark')
  await pressShortcut(page, 'replace')
  await page.getByRole('radio', { name: 'All notes' }).check()
  await page.locator('#find').fill('a')
  const selectAll = page.getByRole('checkbox', { name: 'Select all' })
  const background = () => selectAll.evaluate((input) => getComputedStyle(input).backgroundImage)
  await expect(selectAll).toHaveCSS('appearance', 'none')
  const empty = await background()
  await page.locator('#rpRows input').first().check()
  await expect(selectAll).toBeChecked({ indeterminate: true })
  const partial = await background()
  expect(partial).not.toBe(empty)
  await selectAll.press('Space')
  await expect(selectAll).toBeChecked()
  expect([empty, partial]).not.toContain(await background())
})

test('checking a parent strikes only its own label and keeps nested tasks independent', async ({
  page,
}) => {
  await replaceNoteBody(page, ['- [ ] Parent', '  - [ ] Open', '  - [x] Done'])
  const parent = page.locator('.cm-content ul').first().locator(':scope > li')
  const children = parent.locator('ul > li')
  await parent.getByRole('checkbox', { name: 'Parent', exact: true }).check()
  await expect(parent).toHaveCSS('text-decoration-line', 'none')
  await expect(parent.locator('.taskLabel')).toHaveCSS('text-decoration-line', 'line-through')
  await expect(children.first()).toHaveCSS('text-decoration-line', 'none')
  await expect(children.first().getByRole('checkbox')).not.toBeChecked()
  await expect(children.last()).toHaveCSS('text-decoration-line', 'line-through')
  await parent.getByRole('checkbox', { name: 'Parent', exact: true }).uncheck()
  await expect(parent.locator('.taskLabel')).toHaveCSS('text-decoration-line', 'none')
  await expect(children.last().getByRole('checkbox')).toBeChecked()
})

test('dragging a checkbox moves its whole task live and undoes the drag in one step', async ({
  page,
}) => {
  const parent = ['- [X] Parent', '  continued', '  - [ ] Child', '    - Detail']
  const siblings = ['- [ ] Middle', '- [ ] Last']
  await replaceNoteBody(page, ['Before', '', ...parent, ...siblings, '', 'After'])
  const items = page.locator('.cm-content .rendered > ul > li')
  const checkbox = (name: string) => items.getByRole('checkbox', { name })
  const family = /Parent.*continued.*Child.*Detail/s
  await checkbox('Parent').hover()
  await page.mouse.down()
  await checkbox('Middle').hover({ force: true })
  await expect(items).toHaveText(['Middle', family, 'Last'])
  await expect(page.locator('.orderPreview')).toHaveCount(0)
  await checkbox('Last').hover({ force: true })
  await expect(items).toHaveText(['Middle', 'Last', family])
  await page.mouse.up()
  await expect(checkbox('Parent')).toBeChecked()
  await expect(checkbox('Child')).not.toBeChecked()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain(['Before', '', ...siblings, ...parent, '', 'After'].join('\n'))
  await page.keyboard.press('ControlOrMeta+e')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('Escape')
  await expect(items).toHaveText([family, 'Middle', 'Last'])
})

test('dragging a nested checkbox up reorders siblings within its parent', async ({ page }) => {
  const before = ['- [ ] Separate', '', '- [ ] Parent']
  const first = '  - [x] First'
  const second = '  - [ ] Second'
  const last = '- [ ] Last'
  await replaceNoteBody(page, [...before, first, second, last])
  const children = page.locator('.cm-content ul ul > li')
  const secondTask = children.getByRole('checkbox', { name: 'Second' })
  await secondTask.hover()
  await page.mouse.down()
  await children.getByRole('checkbox', { name: 'First' }).hover({ force: true })
  await expect(children).toHaveText(['Second', 'First'])
  await page.mouse.up()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain([...before, second, first, last].join('\n'))
  await secondTask.check()
  await expect(secondTask).toBeChecked()
})

test('dragging a checkbox right nests its subtree and dragging the only child left restores it', async ({
  page,
}) => {
  const task = ['- [X] Move', '  continued', '  - [ ] Detail']
  const original = ['- [X] Parent', ...task, '- [ ] Last']
  const nested = ['- [X] Parent', ...task.map((line) => '  ' + line), '- [ ] Last']
  await replaceNoteBody(page, original)
  const editor = page.locator('.cm-content')
  const items = editor.locator('.rendered > ul > li')
  const handle = editor.getByRole('checkbox', { name: 'Move' })
  const detail = editor.getByRole('checkbox', { name: 'Detail' })
  const saved = () => page.evaluate(() => (window as any).libraries['/Notes']['A.md'])
  async function dragToLevel(reference: Locator) {
    await handle.hover()
    const { y, height } = (await handle.boundingBox())!
    const { x, width } = (await reference.boundingBox())!
    await page.mouse.down()
    await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 })
  }
  await dragToLevel(detail)
  await expect(items).toHaveCount(2)
  await expect(items.first()).toHaveCSS('text-decoration-line', 'none')
  await expect(items.first().locator(':scope > ul > li > ul > li')).toHaveText('Detail')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(items).toHaveCount(3)
  await expect(handle).toHaveCSS('cursor', 'pointer')
  await dragToLevel(detail)
  await page.mouse.up()
  await expect.poll(saved).toContain(nested.join('\n'))
  await dragToLevel(editor.getByRole('checkbox', { name: 'Parent' }))
  await expect(items).toHaveCount(3)
  await expect(items.nth(1).locator('ul > li')).toHaveText('Detail')
  await page.mouse.up()
  await expect.poll(saved).toContain(original.join('\n'))
  await expect(handle).toBeChecked()
  await expect(detail).not.toBeChecked()
})

for (const nested of [false, true]) {
  const start = nested ? 'a nested task left' : 'a top-level task'
  test(`dragging ${start} then up several rows and right nests it at the new position`, async ({
    page,
  }) => {
    const rows = ['- [ ] Target', '- [ ] Next', '- [ ] Later', '- [ ] Previous']
    const task = ['- [x] Move', '  - [ ] Child']
    const indented = task.map((line) => '  ' + line)
    await replaceNoteBody(page, [...rows, ...(nested ? indented : task)])
    const editor = page.locator('.cm-content')
    const items = editor.locator('.rendered > ul > li')
    const checkbox = (name: string) => editor.getByRole('checkbox', { name })
    const handle = checkbox('Move')
    await handle.hover()
    const target = (await checkbox('Next').boundingBox())!
    const level = (await checkbox(nested ? 'Move' : 'Child').boundingBox())!
    const x = target.x + target.width / 2
    const y = target.y + target.height / 2
    await page.mouse.down()
    if (nested) {
      await page.mouse.move(x, level.y + level.height / 2, { steps: 4 })
      await expect(items).toHaveCount(rows.length + 1)
    }
    await page.mouse.move(x, y, { steps: 10 })
    await expect(items).toHaveText(['Target', /Move.*Child/s, 'Next', 'Later', 'Previous'])
    await page.mouse.move(level.x + level.width / 2, y, { steps: 4 })
    await expect(items).toHaveText([/Target.*Move.*Child/s, 'Next', 'Later', 'Previous'])
    await page.mouse.up()
    await expect
      .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
      .toContain([rows[0], ...indented, ...rows.slice(1)].join('\n'))
  })
}

test('a diagonal drag outdents and reorders a task without moving its siblings', async ({ page }) => {
  await selectTheme(page, 'Medieval')
  const parent = '- [ ] Parent'
  const sibling = '  - [ ] Stay'
  const last = '- [ ] Last'
  await replaceNoteBody(page, [parent, '  - [x] Move', sibling, last])
  const editor = page.locator('.cm-content')
  const items = editor.locator('.rendered > ul > li')
  const handle = editor.getByRole('checkbox', { name: 'Move' })
  await handle.hover()
  await expect(handle).toHaveCSS('cursor', 'pointer')
  await page.mouse.down()
  await editor.getByRole('checkbox', { name: 'Last' }).hover({ force: true })
  await expect(items).toHaveText([/Parent.*Stay/s, 'Last', 'Move'])
  await expect(handle).toHaveCSS('cursor', 'grabbing')
  await page.mouse.up()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain([parent, sibling, last, '- [x] Move'].join('\n'))
  await page.keyboard.press('ControlOrMeta+e')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('Escape')
  await expect(items.first().locator('ul > li')).toHaveText(['Move', 'Stay'])
})

test('a checkbox click tolerates jitter and a drag back to its starting point does not toggle', async ({
  page,
}) => {
  await replaceNoteBody(page, ['- [ ] First', '- [ ] Second'])
  const items = page.locator('.cm-content li')
  const first = items.getByRole('checkbox', { name: 'First' })
  const bounds = (await first.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 1, y + 1)
  await page.mouse.up()
  await expect(first).toBeChecked()
  await first.hover()
  await expect(first).toHaveCSS('cursor', 'pointer')
  await page.mouse.down()
  await expect(first).toHaveCSS('cursor', 'pointer')
  await items.getByRole('checkbox', { name: 'Second' }).hover({ force: true })
  await expect(items).toHaveText(['Second', 'First'])
  await expect(first).toHaveCSS('cursor', 'grabbing')
  await page.mouse.move(x, y)
  await page.mouse.up()
  await expect(first).toHaveCSS('cursor', 'pointer')
  await expect(items).toHaveText(['First', 'Second'])
  await expect(first).toBeChecked()
})

test('dragging a checkbox scrolls a long list and Escape restores the original order', async ({
  page,
}) => {
  const tasks = Array.from({ length: 60 }, (_, index) => '- [ ] Task ' + index)
  await replaceNoteBody(page, tasks)
  const paper = page.locator('.paper.reading')
  const items = paper.locator('.cm-content li')
  const first = items.getByRole('checkbox', { name: 'Task 0' })
  await first.hover()
  const handle = (await first.boundingBox())!
  const bounds = (await paper.boundingBox())!
  const scrollTop = () => paper.evaluate((element) => element.scrollTop)
  const initial = await scrollTop()
  await page.mouse.down()
  await page.mouse.move(handle.x, bounds.y + bounds.height - 8)
  await expect.poll(scrollTop).toBeGreaterThan(initial + 50)
  await expect(items.first()).toHaveText('Task 1')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(items.first()).toHaveText('Task 0')
  await expect(first).not.toBeChecked()
})

test('only checked tasks in preview can be removed, including their nested lists', async ({ page }) => {
  const tasks = ['- [ ] Keep', '- [X] Finish', '  continued', '  - [ ] Child', '- [ ] Later']
  await replaceNoteBody(page, ['Before', '', ...tasks, '', 'After'])
  const list = page.locator('.cm-content .rendered > ul')
  const remove = page.getByRole('button', { name: 'Remove task' })
  await expect(remove).toHaveCount(1)
  await expect(list.locator('li').filter({ hasText: 'Finish' }).getByRole('button')).toBeVisible()
  await clickPreviewText(list, 'Finish')
  await expect(page.locator('.cm-activeLine')).toHaveText(tasks[1])
  await expect(remove).toHaveCount(0)
  await page.keyboard.press('Escape')
  await remove.click()
  await expect(list.locator('li')).toHaveText(['Keep', 'Later'])
  await expect(remove).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('Before\n\n- [ ] Keep\n- [ ] Later\n\nAfter')
  const later = list.getByRole('checkbox', { name: 'Later' })
  await later.check()
  await expect(remove).toBeVisible()
  await later.uncheck()
  await expect(remove).toHaveCount(0)
})

test('clicking beside a checked task in preview puts the caret at its source line end', async ({
  page,
}) => {
  const tasks = ['- [x] First', '- [X] Finish **report**', '  - [x] Child', '- [x] Last', '  continued']
  await replaceNoteBody(page, tasks)
  const buttons = page.getByRole('button', { name: 'Remove task' })
  for (const [index, distance, line] of [
    [0, 60, tasks[0]],
    [1, -2, tasks[1]],
    [2, 2, tasks[2]],
    [3, 60, tasks[4]],
  ] as const) {
    const bounds = (await buttons.nth(index).boundingBox())!
    const x = bounds.x + (distance < 0 ? 0 : bounds.width) + distance
    await page.mouse.click(x, bounds.y + bounds.height / 2)
    await page.keyboard.type('!')
    await expect(page.locator('.cm-activeLine')).toHaveText(line + '!')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Escape')
  }
})

test('removing the final checked task is undoable', async ({ page }) => {
  await replaceNoteBody(page, ['- [ ] Keep', '- [x] Done'])
  const remove = page.getByRole('button', { name: 'Remove task' })
  await remove.press('Enter')
  await expect(page.locator('.cm-content li')).toHaveText(['Keep'])
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content li')).toHaveText(['Keep', 'Done'])
  await expect(remove).toBeVisible()
})

test('the remove button wraps with the final word of a checked task', async ({ page }) => {
  await replaceNoteBody(page, ['- [x] Send the final **report**', '- [x] Review the [[Plan]]'])
  await page.evaluate(() => document.fonts.ready)
  const items = page.locator('.cm-content li')
  await expect(items).toHaveCount(2)
  for (const item of await items.all()) {
    const layout = await item.evaluate((item) => {
      const word = item.querySelector('strong, .link')!
      const button = item.querySelector('[aria-label="Remove task"]')!
      const width = word.getBoundingClientRect().right - item.getBoundingClientRect().left
      const firstRow = word.getBoundingClientRect().top
      item.style.width = width + 1 + 'px'
      const lastRow = word.getBoundingClientRect()
      const icon = button.getBoundingClientRect()
      return { firstRow, top: lastRow.top, bottom: lastRow.bottom, center: icon.top + icon.height / 2 }
    })
    expect(layout.top).toBeGreaterThan(layout.firstRow)
    expect(layout.center).toBeGreaterThan(layout.top)
    expect(layout.center).toBeLessThan(layout.bottom)
  }
})

test('trailing whitespace on the last task does not add a row before a divider', async ({ page }) => {
  const tasks = ['- [x] First', '- [ ] Second', '- [ ] Last task ']
  await replaceNoteBody(page, ['## Tasks', '', ...tasks, '', '---', '', '- Next list'])
  const checklist = page.locator('.cm-content ul').first()
  const divider = page.locator('.cm-content hr')
  const following = page.locator('.cm-content ul').last()
  await selectTheme(page, 'Medieval')
  await page.evaluate(() => document.fonts.ready)
  const preview = await divider.boundingBox()
  const next = await textPosition(following, 'Next')
  await clickPreviewText(checklist, 'Last task')
  expect(await page.locator('.cm-activeLine').textContent()).toBe(tasks[2])
  expect(await divider.boundingBox()).toEqual(preview)
  expect(await textPosition(following, 'Next')).toEqual(next)
  await page.keyboard.press('Escape')
  await expect(checklist.getByRole('checkbox')).toHaveCount(3)
  expect(await divider.boundingBox()).toEqual(preview)
})

test('checklist preview aligns task text and wrapped lines with ordinary list text', async ({
  page,
}) => {
  await replaceNoteBody(page, [
    '- Ordinary',
    '- [ ] Something important',
    '',
    '1. [x] Finished',
    '   yesterday',
    '',
    '   Details',
  ])
  await page.addStyleTag({ content: '.cm-content .rendered li { width: 8em }' })
  const items = page.locator('.cm-content li')
  await expect(items).toHaveCount(3)
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    const ordinary = await textPosition(items.first(), 'Ordinary')
    const task = items.nth(1)
    const first = await textPosition(task, 'Something')
    expect(first.x).toBeCloseTo(ordinary.x, 0)
    const checkbox = await task.getByRole('checkbox').boundingBox()
    const list = await page.locator('.cm-content ul').boundingBox()
    expect(checkbox!.x).toBeGreaterThanOrEqual(list!.x)
    expect(checkbox!.x + checkbox!.width).toBeLessThan(ordinary.x)
    const wrapped = await textPosition(task, 'important')
    expect(wrapped.y).toBeGreaterThan(first.y)
    expect(wrapped.x).toBeCloseTo(first.x, 0)
    const checked = await textPosition(items.last(), 'Finished')
    for (const word of ['yesterday', 'Details']) {
      const continued = await textPosition(items.last(), word)
      expect(continued.y).toBeGreaterThan(checked.y)
      expect(continued.x).toBeCloseTo(checked.x, 0)
    }
  }
})

test('editing a checklist keeps the following paragraph in place', async ({ page }) => {
  const tasks = ['- [ ] First', '- [x] Second', '- [ ] Third']
  await replaceNoteBody(page, ['Before', '', ...tasks, '', 'After'])
  const list = page.locator('.cm-content ul')
  const paragraph = page.locator('.cm-content p').last()
  // Native checkbox sizes vary by platform. Exercise a larger control than Chromium's default.
  await page.addStyleTag({ content: '.cm-content input { width: 16px; height: 16px }' })
  for (const theme of ['Medieval', 'Modern']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    const preview = await textPosition(paragraph, 'After')
    await clickPreviewText(list, 'Second')
    await expect(page.locator('.cm-activeLine')).toHaveText(tasks[1])
    expect((await textPosition(paragraph, 'After')).y, theme).toBe(preview.y)
    await page.keyboard.press('Escape')
    await expect(list).toBeVisible()
    expect((await textPosition(paragraph, 'After')).y, theme).toBe(preview.y)
  }
})

test('arrows reach all source lines and keep the entire list editable', async ({ page }) => {
  const list = ['- first', '  - nested', '- [ ] last']
  const lines = ['Start', '', '---', '## Heading', ...list, '', 'Created: 2023-05-21', 'Tags: #testing']
  await replaceNoteBody(page, lines)
  const paragraph = page.locator('.rendered p').last()
  await expect.poll(() => paragraph.innerText()).toBe(lines.slice(-2).join('\n'))
  await page.locator('.rendered p').first().click()
  await page.keyboard.press('Home')
  await expect(page.locator('.noteBody')).toHaveCSS('box-shadow', 'none')
  for (const direction of ['ArrowDown', 'ArrowUp']) {
    const ordered = direction === 'ArrowDown' ? lines : [...lines].reverse()
    for (const line of ordered.slice(1)) {
      await page.keyboard.press(direction)
      const active = await page.evaluate(() => {
        const node = window.getSelection()?.focusNode
        const element = node instanceof Element ? node : node?.parentElement
        return element?.closest('.cm-line')?.textContent
      })
      expect(active, direction + ' to ' + line).toBe(line)
      if (list.includes(line)) {
        await expect(page.locator('.rendered ul')).toHaveCount(0)
        expect(await page.locator('.cm-line').allTextContents()).toEqual(expect.arrayContaining(list))
      } else await expect(page.locator('.rendered ul').first()).toBeVisible()
    }
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('.rendered hr')).toBeVisible()
  await expect(page.locator('.rendered h2')).toHaveText('Heading')
})

test('Modern note text and lower headings share the sidebar font', async ({ page }) => {
  await replaceNoteBody(page, ['## Section', '### Topic', '##### Detail', 'Text', '', '- Item'])
  const sidebarFont = await page
    .locator('nav [data-section="all"]')
    .evaluate((element) => getComputedStyle(element).fontFamily)
  for (const selector of ['p', 'li', 'h3', 'h5'])
    await expect(page.locator('.rendered ' + selector)).toHaveCSS('font-family', sidebarFont)
  await expect(page.locator('.rendered h3')).toHaveCSS('font-weight', '700')
  await expect(page.locator('.rendered h5')).toHaveCSS('font-style', 'italic')
  await expect(page.locator('.noteTitle')).toHaveCSS('font-family', /Georgia/)
  await expect(page.locator('.rendered h2')).toHaveCSS('font-family', /Georgia/)
  await page.locator('.rendered p').click()
  await expect(page.locator('.cm-line').filter({ hasText: 'Text' })).toHaveCSS(
    'font-family',
    sidebarFont,
  )
  await page.keyboard.press('Escape')
  await selectTheme(page, 'Medieval')
  await expect(page.locator('.rendered p')).toHaveCSS('font-family', /Lora/)
})

test('table of contents fonts and colors match headings even when the note skips levels', async ({
  page,
}) => {
  const levels = [4, 2, 3, 5, 6]
  await replaceNoteBody(
    page,
    levels.map((level) => '#'.repeat(level) + ' Level ' + level),
  )
  const entries = page.locator('.outline button')
  const headings = page.locator('.rendered :is(h2, h3, h4, h5, h6)')
  const fonts = (locator: Locator) =>
    locator.evaluateAll((elements) =>
      elements.map((element) => {
        const { fontFamily, fontSize, fontWeight, fontStyle, color } = getComputedStyle(element)
        return { fontFamily, fontSize, fontWeight, fontStyle, color }
      }),
    )
  await expect(entries).toHaveText(levels.map((level) => 'Level ' + level))
  for (const theme of ['Modern', 'Medieval']) {
    for (const mode of ['Light', 'Dark']) {
      await selectTheme(page, theme, mode)
      await page.mouse.move(0, 0)
      for (const [width, height] of [
        [1280, 800],
        [1720, 960],
        [1440, 480],
      ]) {
        await page.setViewportSize({ width, height })
        expect(await fonts(entries), theme + ' ' + mode + ' at ' + width).toEqual(await fonts(headings))
      }
    }
  }
})

async function textPosition(container: Locator, word: string) {
  await container.scrollIntoViewIfNeeded()
  return container.evaluate((element, word) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const offset = node.textContent!.indexOf(word)
      if (offset < 0) continue
      const range = document.createRange()
      range.setStart(node, offset)
      range.setEnd(node, offset + 1)
      const rectangle = range.getBoundingClientRect()
      return { x: rectangle.left + 1, y: rectangle.top + rectangle.height / 2 }
    }
    throw new Error('Missing word ' + word)
  }, word)
}

async function clickPreviewText(container: Locator, word: string) {
  const position = await textPosition(container, word)
  await container.page().mouse.click(position.x, position.y)
}

const scrollbarTest = test.extend({
  launchOptions: { executablePath: process.env.CHROME_PATH, ignoreDefaultArgs: ['--hide-scrollbars'] },
})

scrollbarTest(
  'clicking beside a full-width image selects the embed contents while clicking it opens the viewer',
  async ({ page }) => {
    await prepareAttachment(
      page,
      'Maps/Travel map.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="400"/>',
    )
    const line = '![[Attachments/Maps/Travel map.svg|1200]]'
    await replaceNoteBody(page, ['Before', line, ...Array(30).fill('After\n')])
    const editor = page.locator('.cm-content')
    const image = editor.locator('img')
    await image.click()
    await expect(page.locator('#fileCanvas img')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#fileViewer')).toBeHidden()

    for (const [theme, width, zoom] of [
      ['Modern', 1100, 100],
      ['Medieval', 1100, 100],
      ['Medieval', 580, 60],
    ] as const) {
      await selectTheme(page, theme)
      await page.setViewportSize({ width, height: 800 })
      if (zoom === 60) {
        for (let index = 0; index < 4; index++) await page.keyboard.press('Control+-')
        await expect(page.locator('.pageZoom output')).toHaveText('60%')
      }
      await page.evaluate(() => document.fonts.ready)
      const paper = page.locator('.paper.reading')
      expect(await paper.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
      expect(
        await paper.evaluate((element: HTMLElement) => element.offsetWidth - element.clientWidth),
      ).toBeGreaterThan(0)
      for (const side of ['left', 'right']) {
        await expect(image).toHaveJSProperty('naturalWidth', 1800)
        const bounds = (await image.boundingBox())!
        expect(bounds.width).toBeCloseTo((await editor.boundingBox())!.width, 0)
        const edge = side === 'left' ? bounds.x - 10 : bounds.x + bounds.width + 10
        await page.mouse.click(edge, bounds.y + bounds.height / 2)
        await expect(editor).toBeFocused()
        await expect(editor.locator('.cm-activeLine')).toHaveText(line)
        expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
          'Attachments/Maps/Travel map.svg|1200',
        )
        expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(line.indexOf(']]'))
        await page.keyboard.press('Escape')
      }
    }
  },
)

test('typing after an image edge click replaces the path and description inside the brackets', async ({
  page,
}) => {
  await prepareAttachment(page, mapImage.name, mapImage.data)
  const line = 'Route ![[Map.svg|Walking route]]'
  await replaceNoteBody(page, ['![[Map.svg]]', line, 'Next'])
  await expect(page.locator('.cm-content .rendered')).toContainText('Next')
  const image = page.locator('.cm-content img[alt="Walking route"]')
  await expect(image).toHaveJSProperty('naturalWidth', 240)
  await image.scrollIntoViewIfNeeded()
  const bounds = (await image.boundingBox())!
  await page.mouse.click(bounds.x + bounds.width + 4, bounds.y + bounds.height / 2)
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Map.svg|Walking route')
  expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(line.indexOf(']]'))
  await page.keyboard.type('Other.svg')
  await expect(page.locator('.cm-activeLine')).toHaveText('Route ![[Other.svg]]')
  await expect(page.locator('.cm-content img')).toHaveCount(1)
})

test('clicking beside a Markdown image selects its destination and keeps the separate alt text', async ({
  page,
}) => {
  await prepareAttachment(page, mapImage.name, mapImage.data)
  await replaceNoteBody(page, ['![Route](Attachments/Map.svg)'])
  const image = page.locator('.cm-content img[alt="Route"]')
  await expect(image).toHaveJSProperty('naturalWidth', 240)
  const bounds = (await image.boundingBox())!
  await page.mouse.click(bounds.x - 5, bounds.y + bounds.height / 2)
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Attachments/Map.svg')
  await page.keyboard.type('Other.svg')
  await expect(page.locator('.cm-activeLine')).toHaveText('![Route](Other.svg)')
})

test('clicking just left of a link places the caret before its opening brackets', async ({ page }) => {
  const wiki = '[[Team Work/Plan|Agenda]]'
  const url = 'https://example.org/details'
  const inline = `See [Details](${url}) here`
  await replaceNoteBody(page, [wiki, '', 'Before', inline, 'After'])
  const editor = page.locator('.cm-content')
  const agenda = editor.getByRole('button', { name: 'Agenda' })
  const details = editor.getByRole('button', { name: 'Details' })
  for (const [link, line, distance] of [
    [agenda, wiki, 10],
    [details, inline, 1],
  ] as const) {
    const bounds = (await link.boundingBox())!
    await page.mouse.click(bounds.x - distance, bounds.y + bounds.height / 2)
    await expect(editor).toBeFocused()
    await expect(editor.locator('.cm-activeLine')).toHaveText(line)
    expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(line.indexOf('['))
    await page.keyboard.press('Escape')
  }
  await details.click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBe(url)
})

test('clicking just past a link or farther right places the caret after its closing syntax', async ({
  page,
}) => {
  const wiki = '[[Team Work/Plan|Agenda]]'
  const markdown = '[Read more](https://example.org/long/path)'
  await replaceNoteBody(page, [wiki, '', 'Before', markdown, 'After'])
  for (const [line, label] of [
    [wiki, 'Agenda'],
    [markdown, 'Read more'],
  ]) {
    for (const distance of [0, 1, 90]) {
      const link = page.locator('.cm-content .link').filter({ hasText: label })
      const bounds = (await link.boundingBox())!
      await page.mouse.click(bounds.x + bounds.width + distance, bounds.y + bounds.height / 2)
      await expect(page.locator('.cm-activeLine')).toHaveText(line)
      expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(line.length)
      await page.keyboard.press('Escape')
    }
  }
})

for (const modifier of ['ControlOrMeta', 'Alt'] as const) {
  test(`${modifier}+click selects image and link destinations without opening them`, async ({
    page,
  }) => {
    await prepareAttachment(page, mapImage.name, mapImage.data)
    const editor = page.locator('.cm-content')
    const examples = [
      [editor.locator('img[alt="Walking route"]'), '![[', 'Attachments/Map.svg|Walking route', ']]'],
      [editor.getByRole('button', { name: 'Agenda' }), 'See [[', 'Team Work/Plan|Agenda', ']]'],
      [editor.locator('img[alt="Route"]'), '![Route](', 'Attachments/Map.svg', ')'],
      [editor.getByRole('button', { name: 'Details' }), '[Details](<', 'https://example.org/#map', '>)'],
    ] as const
    await replaceNoteBody(
      page,
      examples.map(([, prefix, contents, suffix]) => prefix + contents + suffix),
    )
    for (const [target, prefix, contents, suffix] of examples) {
      await target.click({ modifiers: [modifier] })
      await expect(editor).toBeFocused()
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(contents)
      expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(
        prefix.length + contents.length,
      )
      await page.keyboard.type('Z')
      await expect(editor.locator('.cm-activeLine')).toHaveText(prefix + 'Z' + suffix)
    }
    await expect(page.locator('#fileViewer')).toBeHidden()
    await expect(page.locator('.noteTitle')).toHaveText('A')
    expect(await page.evaluate(() => sessionStorage.getItem('openedUrl'))).toBeNull()
  })
}

async function expectCaretAtSelection(page: Page) {
  await expect
    .poll(() =>
      page.locator('.selectionCaret').evaluate((caret) => {
        const selection = window.getSelection()!
        const range = document.createRange()
        range.setStart(selection.focusNode!, selection.focusOffset)
        range.collapse(true)
        const endpoint = range.getBoundingClientRect()
        const marker = caret.getBoundingClientRect()
        return (
          Math.abs(marker.left - endpoint.left) <= 1 &&
          marker.top < endpoint.bottom &&
          marker.bottom > endpoint.top
        )
      }),
    )
    .toBe(true)
}

test('mouse and keyboard selections keep the caret at the moving end of the text', async ({ page }) => {
  await replaceNoteBody(page, ['First line', 'Second line', 'Third line', 'Last line'])
  await page.addStyleTag({
    content: '.cm-editor :is(.cm-scroller, .cm-layer, .cm-layer > *) { position: static }',
  })
  const paragraph = page.locator('.cm-content p')
  const start = await textPosition(paragraph, 'First')
  const end = await textPosition(paragraph, 'line')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y)
  await page.mouse.up()
  await expectCaretAtSelection(page)
  await page.keyboard.press('Shift+ArrowDown')
  await expectCaretAtSelection(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.selectionCaret')).toHaveCount(0)
})

test('dragging from a preview selects Markdown across intervening blocks', async ({ page }) => {
  const lines = ['Start here', '', '- first', '- second', '', '```', 'code text', '```', 'Finish here']
  await replaceNoteBody(page, lines)
  const start = await textPosition(page.locator('.cm-content p').first(), 'here')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const finish = await textPosition(page.locator('.cm-content p').last(), 'here')
  await page.mouse.move(finish.x, finish.y)
  await page.mouse.up()
  await expect(page.locator('.cm-activeLine')).toHaveText('Finish here')
  await expect(page.locator('.cm-content .rendered')).toHaveCount(0)
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
    lines.join('\n').slice('Start '.length, -'here'.length),
  )
  await page.keyboard.type('and end ')
  await expect(page.locator('.cm-line')).toHaveText(['Start and end here'])
})

test('dragging upward from source into a rendered list selects the clicked item', async ({ page }) => {
  await replaceNoteBody(page, ['- first', '- second item', '- last', '', 'After list'])
  await page.locator('.cm-content p').click()
  const start = await textPosition(page.locator('.cm-activeLine'), 'list')
  const end = await textPosition(page.locator('.cm-content ul'), 'item')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 10 })
  await page.mouse.up()
  await expect(page.locator('.cm-activeLine')).toHaveText('- second item')
  expect(await page.evaluate(() => window.getSelection()?.toString())).toContain('- last\n\nAfter ')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.cm-content ul')).toBeVisible()
})

test('Shift+Up keeps the caret and selected code visible across both fences', async ({ page }) => {
  const lines = ['Above', '```js', 'one', 'two', '```', 'Below']
  await replaceNoteBody(page, lines)
  await page.locator('.cm-content p').filter({ hasText: 'Below' }).click()
  await page.keyboard.press('Home')
  const active = page.locator('.cm-activeLine')
  const caret = page.locator('.selectionCaret')
  await expect(active).toHaveText('Below')
  for (const line of lines.slice(0, -1).reverse()) {
    await page.keyboard.press('Shift+ArrowUp')
    await expect(active).toHaveText(line)
    await expect(page.locator('.cm-content pre')).toHaveCount(0)
    await expect(caret).toBeVisible()
    await expect
      .poll(async () => {
        const row = await active.boundingBox()
        const cursor = await caret.boundingBox()
        return row && cursor && cursor.y >= row.y - 1 && cursor.y < row.y + row.height
      })
      .toBe(true)
  }
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
    lines.slice(0, -1).join('\n') + '\n',
  )
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.cm-content pre')).toBeVisible()
  await expect(caret).toHaveCount(0)
})

test('the caret line fills the editor width in both themes and modes', async ({ page }) => {
  await replaceNoteBody(page, ['Text'])
  await page.locator('.cm-content p').click()
  for (const theme of ['modern', 'medieval']) {
    for (const mode of ['light', 'dark']) {
      await page.evaluate(
        ({ theme, mode }) => Object.assign(document.documentElement.dataset, { theme, mode }),
        { theme, mode },
      )
      const active = page.locator('.cm-activeLine')
      const color = await active.evaluate((element) => getComputedStyle(element).backgroundColor)
      expect(color).not.toBe('rgba(0, 0, 0, 0)')
      if (theme === 'medieval') expect(color).toContain('0.65')
      expect((await active.boundingBox())!.width).toBeCloseTo(
        (await page.locator('.cm-content').boundingBox())!.width,
        0,
      )
    }
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content p')).toBeVisible()
})

test('clicking a preview after leaving a selection keeps keyboard focus', async ({ page }) => {
  await replaceNoteBody(page, ['First line', 'Second line', '', '- [ ] Check item', '- [ ] Next item'])
  await selectTheme(page, 'Medieval')
  await clickPreviewText(page.locator('.cm-content p'), 'Second')
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content')).not.toBeFocused()
  await page.evaluate(() => window.getSelection()?.removeAllRanges())
  await clickPreviewText(page.locator('.cm-content ul'), 'Next')
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.press('Shift+ArrowUp')
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Check item\n- [ ] ')
})

test('Medieval clicks stay on each source row below a heading', async ({ page }) => {
  const tasks = Array.from({ length: 7 }, (_, index) => '- [ ] Testing checkbox item' + (index + 1))
  const code = Array.from({ length: 7 }, (_, index) => 'Testing example code' + (index + 1))
  await replaceNoteBody(page, ['## Header', '', ...tasks, '', '```', ...code, '```'])
  await selectTheme(page, 'Medieval')
  await page.evaluate(() => document.fonts.ready)
  for (const [selector, lines] of [
    ['ul', tasks],
    ['pre', code],
  ] as const) {
    await clickPreviewText(page.locator('.cm-content ' + selector), 'Testing')
    await expect(page.locator('.cm-activeLine')).toHaveText(lines[0])
    for (const [index, line] of lines.entries()) {
      const word = line.split(' ').at(-1)!
      await clickPreviewText(page.locator('.cm-line').filter({ hasText: word }), word)
      await expect(page.locator('.cm-activeLine')).toHaveText(line)
      const column = line.indexOf(word)
      expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(column)
      if (index > 0) {
        await page.keyboard.press('Shift+ArrowUp')
        expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
          lines[index - 1].slice(column) + '\n' + line.slice(0, column),
        )
        await page.keyboard.press('Shift+ArrowDown')
        expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true)
      }
    }
  }
})

test('repeated clicks change columns within the same paragraph line', async ({ page }) => {
  const line = 'First middle last'
  await replaceNoteBody(page, ['## Header', '', 'Before', line, 'After'])
  for (const theme of ['Medieval', 'Modern']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    await clickPreviewText(page.locator('.cm-content p'), 'middle')
    const active = page.locator('.cm-activeLine')
    for (const word of ['last', 'First', 'middle', 'last']) {
      await clickPreviewText(active, word)
      await expect(active).toHaveText(line)
      expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(line.indexOf(word))
    }
    await page.keyboard.press('Escape')
  }
})

test('Medieval Shift arrows select at the same column below a heading', async ({ page }) => {
  await replaceNoteBody(page, [
    '## Header',
    '',
    'prefix first',
    'prefix second',
    'prefix third',
    '',
    'After',
  ])
  await selectTheme(page, 'Medieval')
  await page.evaluate(() => document.fonts.ready)
  await clickPreviewText(page.locator('.cm-content p').first(), 'second')
  for (const [direction, expected] of [
    ['Up', 'first\nprefix '],
    ['Down', ''],
    ['Down', 'second\nprefix '],
  ]) {
    await page.keyboard.press('Shift+Arrow' + direction)
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(expected)
  }
})

test('small mouse movements keep the clicked code or checkbox text position', async ({ page }) => {
  await replaceNoteBody(page, [
    'Intro',
    '',
    '- [ ] Buy fruit',
    '- [x] Find apples',
    '- [ ] More',
    '',
    '```js',
    'const one = 1',
    'const two = 2',
    '```',
  ])
  await page.locator('.cm-content p').click()
  for (const [selector, word, expected] of [
    ['ul', 'apples', '- [x] Find Xapples'],
    ['pre', 'two', 'const Xtwo = 2'],
  ]) {
    const { x, y } = await textPosition(page.locator('.cm-content ' + selector), word)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 1, y + 1)
    await page.mouse.up()
    await page.keyboard.type('X')
    await expect(page.locator('.cm-activeLine')).toHaveText(expected)
  }
})

for (const count of [2, 3]) {
  test(count + ' clicks select the original word or line after preview reflows', async ({ page }) => {
    await replaceNoteBody(page, [
      '- [ ] Buy fruit',
      '- [x] Find apples',
      '- [ ] More',
      '',
      '```js',
      'const one = 1',
      'const two = 2',
      '```',
      '',
      'Plain text',
    ])
    for (const [selector, word, line] of [
      ['ul', 'apples', '- [x] Find apples'],
      ['pre', 'two', 'const two = 2'],
      ['p', 'text', 'Plain text'],
    ]) {
      const { x, y } = await textPosition(page.locator('.cm-content ' + selector), word)
      await page.mouse.click(x, y, { clickCount: count })
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
        count === 2 ? word : line,
      )
      await expectCaretAtSelection(page)
      await page.keyboard.press('Escape')
    }
  })
}

test('Shift arrows from column zero select whole source lines in both directions', async ({ page }) => {
  const lines = [
    'Top',
    'long wrapped text '.repeat(12).trim(),
    'Last',
    '```',
    'first',
    'second',
    '```',
    'End',
  ]
  await replaceNoteBody(page, lines)
  await page.locator('.cm-content p').filter({ hasText: 'End' }).click()
  await page.keyboard.press('Home')
  for (const direction of ['Up', 'Down']) {
    if (direction === 'Down') await page.keyboard.press('ArrowLeft')
    for (let step = 1; step < lines.length; step++) {
      await page.keyboard.press('Shift+Arrow' + direction)
      const index = direction === 'Up' ? lines.length - 1 - step : step
      await expect(page.locator('.cm-activeLine')).toHaveText(lines[index])
      const selected = direction === 'Up' ? lines.slice(index, -1) : lines.slice(0, index)
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
        selected.join('\n') + '\n',
      )
    }
  }
})

test('Shift arrows preserve the initial horizontal position across short lines and fences', async ({
  page,
}) => {
  const lines = [
    'prefix first',
    'x',
    'prefix third',
    '```',
    'prefix code',
    '',
    'prefix more',
    '```',
    'prefix last',
  ]
  await replaceNoteBody(page, lines)
  await clickPreviewText(page.locator('.cm-content p').first(), 'third')
  const caretLeft = () =>
    page.evaluate(() => {
      const selection = window.getSelection()!
      const range = document.createRange()
      range.setStart(selection.focusNode!, selection.focusOffset)
      range.collapse(true)
      return range.getBoundingClientRect().left
    })
  const initialLeft = await caretLeft()
  let index = 2
  for (const target of [1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2]) {
    await page.keyboard.press(target < index ? 'Shift+ArrowUp' : 'Shift+ArrowDown')
    index = target
    await expect(page.locator('.cm-activeLine')).toHaveText(lines[index])
    if (index === 4 || index === 6) {
      const width = await page.locator('.cm-activeLine').evaluate((line) => {
        const range = document.createRange()
        range.setStart(line.firstChild!, 0)
        range.setEnd(line.firstChild!, 1)
        return range.getBoundingClientRect().width
      })
      expect(Math.abs((await caretLeft()) - initialLeft)).toBeLessThanOrEqual(width / 2 + 1)
    } else {
      const offset = await page.evaluate(() => window.getSelection()!.focusOffset)
      expect(offset, lines[index]).toBe(Math.min(lines[index].length, 7))
    }
  }
})

test('clicks in list items and code lines place the caret at the clicked word', async ({ page }) => {
  const list = ['- **first**', '  - nested item', '- [ ] third task', '- fourth', '  continued here']
  const code = ['```ts', 'first', '  second line', '', 'third line', '```']
  await replaceNoteBody(page, [...list, '', ...code])
  for (const [selector, word, line] of [
    ['ul', 'item', list[1]],
    ['ul', 'third', list[2]],
    ['ul', 'fourth', list[3]],
    ['ul', 'here', list[4]],
    ['pre', 'first', code[1]],
    ['pre', 'second', code[2]],
    ['pre', 'third', code[4]],
  ]) {
    await clickPreviewText(page.locator('.cm-content .rendered > ' + selector), word)
    await page.keyboard.type('X')
    await expect(page.locator('.cm-line').filter({ hasText: 'X' }), word).toHaveText(
      line.replace(word, 'X' + word),
    )
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Escape')
  }
})

test('clicking repeated list text or a blank code line preserves the row', async ({ page }) => {
  await replaceNoteBody(page, ['1. same', '2. same', '3. same', '', '```', 'above', '', 'below', '```'])
  await clickPreviewText(page.locator('.cm-content ol li').nth(1), 'same')
  await page.keyboard.type('X')
  await expect(page.locator('.cm-line').filter({ hasText: 'X' })).toHaveText('2. Xsame')
  await page.keyboard.press('Escape')
  const code = page.locator('.cm-content pre')
  const height = await code.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight))
  await code.click({ position: { x: 22, y: 12 + height * 1.5 } })
  await page.keyboard.type('X')
  await expect(page.locator('.cm-line')).toHaveText(['', '```', 'above', 'X', 'below', '```'])
})

test('Home visits the list text before the line start and skips markers only in lists', async ({
  page,
}) => {
  const items = ['- Parent', '  - [ ] Child', '  - [X] Checked', '1. Numbered', '2. [x] Done']
  await replaceNoteBody(page, [...items, '', '```', '- [ ] Literal', '```'])
  const offset = () => page.evaluate(() => window.getSelection()?.focusOffset)
  for (const item of items) {
    const word = item.split(' ').at(-1)!
    await clickPreviewText(page.locator('.cm-content .rendered').filter({ hasText: word }), word)
    await page.keyboard.press('End')
    await page.keyboard.press('Home')
    expect(await offset(), item).toBe(item.indexOf(word))
    await page.keyboard.press('Home')
    expect(await offset(), item).toBe(0)
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Home')
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(item)
    await page.keyboard.press('Escape')
  }
  await clickPreviewText(page.locator('.cm-content pre'), 'Literal')
  await page.keyboard.press('Home')
  expect(await offset()).toBe(0)
})

test('Home visits quoted text before the line start and ignores literal markers in code', async ({
  page,
}) => {
  await replaceNoteBody(page, ['> First', '', '> > Nested', '', '```', '> Literal', '```'])
  const selected = () => page.evaluate(() => window.getSelection()?.toString())
  for (const line of ['> First', '> > Nested', '> Literal']) {
    const word = line.split(' ').at(-1)!
    await clickPreviewText(page.locator('.cm-content .rendered').filter({ hasText: word }), word)
    await page.keyboard.press('End')
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+End')
    expect(await selected()).toBe(word === 'Literal' ? line : word)
    await page.keyboard.press('End')
    await page.keyboard.press('Home')
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+End')
    expect(await selected()).toBe(line)
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Home')
    expect(await selected()).toBe(line)
    await page.keyboard.press('Escape')
  }
})

test('Home and End span the full source line when it wraps', async ({ page }) => {
  const line = 'A long line of text with several words. '.repeat(8).trim()
  await replaceNoteBody(page, ['Before', line, 'After'])
  await expect(page.locator('.cm-content p')).toContainText('After')
  await clickPreviewText(page.locator('.cm-content p'), 'several')
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(line)
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Home')
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(line)
})

test('rendered code lines have the same left edge', async ({ page }) => {
  await replaceNoteBody(page, ['```', 'abc', 'abc', '```'])
  const positions = await page.locator('.cm-content pre code').evaluate((code) =>
    [0, 4].map((offset) => {
      const range = document.createRange()
      range.setStart(code.firstChild!, offset)
      range.setEnd(code.firstChild!, offset + 1)
      return range.getBoundingClientRect().left
    }),
  )
  expect(positions[0]).toBeCloseTo(positions[1], 1)
})

test('Home and End move and extend selections within the current source line', async ({ page }) => {
  await replaceNoteBody(page, [
    'Start',
    'ordinary text',
    'Next',
    '',
    '```',
    '  code line',
    'last',
    '```',
  ])
  const selected = () => page.evaluate(() => window.getSelection()?.toString())
  await page.locator('.cm-content p').click()
  await page.keyboard.press('ControlOrMeta+Home')
  for (const [steps, line] of [
    [1, 'ordinary text'],
    [4, '  code line'],
  ] as const) {
    for (let index = 0; index < steps; index++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Shift+Home')
    expect(await selected()).toBe(line.slice(0, -1))
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+End')
    expect(await selected()).toBe(line.slice(1))
    await page.keyboard.press('Home')
  }
})

test('Insert checkbox list starts a task with the caret after its marker', async ({ page }) => {
  await replaceNoteBody(page, ['Shopping'])
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+Shift+l')
  expect(await page.locator('.cm-activeLine').textContent()).toBe('- [ ] ')
  await page.keyboard.type('Milk')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Bread')
  await page.keyboard.press('Escape')
  const tasks = page.locator('.cm-content').getByRole('checkbox')
  await expect(tasks).toHaveCount(2)
  await expect(tasks.first()).toHaveAccessibleName('Milk')
  await expect(tasks.last()).toHaveAccessibleName('Bread')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('Shopping\n- [ ] Milk\n- [ ] Bread')
})

test('the shortcut list shows all three Insert commands and lets users rebind checklists', async ({
  page,
}) => {
  await page.keyboard.press('F1')
  const rows = page.locator('.keyRow')
  for (const [name, key] of [
    ['Insert checkbox list', 'L'],
    ['Insert inline code', 'I'],
    ['Insert code block', 'C'],
  ]) {
    await expect(rows.filter({ hasText: name }).locator('kbd')).toContainText('Shift+' + key)
  }
  await page.keyboard.press('Escape')
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Keyboard shortcuts' }).click()
  await rows.filter({ hasText: 'Insert checkbox list' }).locator('.binding').click()
  await page.keyboard.press('ControlOrMeta+Shift+j')
  await page.keyboard.press('Escape')
  await page.locator('.cm-content p').first().click()
  await page.keyboard.press('ControlOrMeta+Shift+j')
  await expect(page.locator('.cm-activeLine')).toHaveText('- [ ] A short paragraph about the library.')
})

test('German shortcut help shows the Insert commands and macOS uses Cmd+Shift+L', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }))
  await page.reload()
  await pressShortcut(page, 'settings')
  await page.getByLabel('Language').selectOption('de')
  await page.keyboard.press('Escape')
  await page.keyboard.press('F1')
  const rows = page.locator('.keyRow')
  await expect(page.getByRole('heading', { name: 'Notizeditor' })).toBeVisible()
  await expect(rows.filter({ hasText: 'Checkliste einfügen' }).locator('kbd')).toHaveText('Cmd+Shift+L')
  await expect(rows.filter({ hasText: 'Inline-Code einfügen' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'Codeblock einfügen' })).toHaveCount(1)
  await page.keyboard.press('Escape')
  await page.locator('.cm-content p').first().click()
  await page.keyboard.press('Meta+Shift+l')
  await expect(page.locator('.cm-activeLine')).toHaveText('- [ ] A short paragraph about the library.')
})

test('Markdown shortcuts toggle selected text and render in the note preview', async ({ page }) => {
  await replaceNoteBody(page, ['Word'])
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Home')
  const line = page.locator('.cm-line')
  for (const [key, source] of [
    ['b', '**Word**'],
    ['i', '*Word*'],
    ['Shift+x', '~~Word~~'],
    ['Shift+i', '`Word`'],
  ]) {
    await page.keyboard.press('ControlOrMeta+' + key)
    await expect(line).toHaveText(source)
    await page.keyboard.press('ControlOrMeta+' + key)
    await expect(line).toHaveText('Word')
  }
  await page.keyboard.press('ControlOrMeta+i')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content em')).toHaveText('Word')
})

test('Markdown shortcuts follow reassignment in the open editor', async ({ page }) => {
  await replaceNoteBody(page, ['Word'])
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'Keyboard shortcuts' }).click()
  const binding = page.locator('.keyRow').filter({ hasText: 'Bold' }).locator('.binding')
  await binding.click()
  await page.keyboard.press('ControlOrMeta+Shift+j')
  await expect(binding).toContainText('Shift+J')
  await page.keyboard.press('Escape')
  await page.locator('.cm-content p').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+Shift+j')
  await expect(page.locator('.cm-line')).toHaveText('**Word**')
})

test('Markdown shortcuts pair markers at the caret and wrap selected lines in a code block', async ({
  page,
}) => {
  await replaceNoteBody(page, ['One', 'Two'])
  await page.locator('.cm-content p').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+Shift+c')
  await expect(page.locator('.cm-line')).toHaveText(['```', 'One', 'Two', '```'])
  await page.keyboard.press('ControlOrMeta+Shift+c')
  await expect(page.locator('.cm-line')).toHaveText(['One', 'Two'])
  await page.keyboard.press('ArrowRight')
  await page.keyboard.type(' ')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type('three')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type(' four')
  await expect(page.locator('.cm-activeLine')).toHaveText('Two **three** four')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content strong')).toHaveText('three')
})

test('Enter pairs code fences and keeps the whole block editable until the caret leaves', async ({
  page,
}) => {
  await replaceNoteBody(page, ['Before'])
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('```')
  const source = page.locator('.cm-line.sourceCode')
  await expect(source).toHaveText(['```'])
  const background = await source.evaluate((element) => getComputedStyle(element).backgroundColor)
  await page.keyboard.press('Enter')
  const lines = page.locator('.cm-line')
  const preview = page.locator('.cm-content pre')
  await expect(lines).toHaveText(['```', '', '```'])
  await expect(source).toHaveCount(3)
  await expect(page.locator('.cm-activeLine')).toHaveCSS('background-color', background)
  await page.keyboard.type('first')
  await page.keyboard.press('Enter')
  await page.keyboard.type('second')
  await expect(lines).toHaveText(['```', 'first', 'second', '```'])
  await page.keyboard.press('ArrowDown')
  await expect(preview).toHaveCount(0)
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('After')
  await expect(preview).toHaveText('first\nsecond')
  await expect(preview).toHaveCSS('background-color', background)
  await expect(lines).toHaveText(['After'])
  await preview.click()
  await expect(lines).toHaveText(['```', 'first', 'second', '```'])
  await page.keyboard.press('Escape')
  await expect(preview).toBeVisible()
})

test('Backspace erases a code block from the bottom without restoring its fence', async ({ page }) => {
  await replaceNoteBody(page, ['```', 'one', 'two', '```', ''])
  await page.locator('.cm-content pre').click()
  await page.keyboard.press('ControlOrMeta+End')
  let remaining = '```\none\ntwo\n```\n'
  while (remaining.length) {
    await page.keyboard.press('Backspace')
    remaining = remaining.slice(0, -1)
    await expect(page.locator('.cm-line')).toHaveText(remaining.split('\n'))
  }
  await expect(page.locator('.cm-content pre')).toHaveCount(0)
})

test('blank lines in an unfinished code block keep the source open', async ({ page }) => {
  await replaceNoteBody(page, ['```js', 'example'])
  await page.locator('.cm-content pre').click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-line')).toHaveText(['```js', 'example', ''])
  await page.keyboard.type('next')
  await expect(page.locator('.cm-line')).toHaveText(['```js', 'example', 'next'])
})

test('language suggestions filter by prefix and Enter opens the selected code block', async ({
  page,
}) => {
  await replaceNoteBody(page, ['Before'])
  await page.clock.install()
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('```Sq')
  const popup = page.locator('.cm-tooltip-autocomplete')
  const selected = popup.locator('[aria-selected=true] .cm-completionLabel')
  await expect(selected).toHaveText('SQL')
  await expect(popup).not.toContainText('MySQL')
  await page.clock.fastForward(100)
  await page.keyboard.press('ArrowDown')
  await expect(selected).toHaveText('SQLite')
  await page.keyboard.press('Enter')
  await expect(popup).toHaveCount(0)
  await page.keyboard.type('SELECT 1')
  await expect(page.locator('.cm-line')).toHaveText(['```sqlite', 'SELECT 1', '```'])
  await expect(page.locator('.cm-activeLine .codeKeyword')).toHaveText('SELECT')
})

test('language suggestions accept aliases and preserve an existing block', async ({ page }) => {
  await replaceNoteBody(page, ['```', 'const n = 1', '```'])
  await page.locator('.cm-content pre').click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('End')
  await page.keyboard.type('js')
  const popup = page.locator('.cm-tooltip-autocomplete')
  await popup.getByRole('option').filter({ hasText: 'JavaScript' }).click()
  await expect(popup).toHaveCount(0)
  await expect(page.locator('.cm-line')).toHaveText(['```js', 'const n = 1', '```'])
  await expect(page.locator('.cm-line .codeKeyword')).toHaveText('const')
})

test('a complete language tag keeps its casing and Ctrl+E leaves the editor', async ({ page }) => {
  await replaceNoteBody(page, ['Before'])
  await page.clock.install()
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('```SQL')
  const popup = page.locator('.cm-tooltip-autocomplete')
  await expect(popup).toContainText('SQL')
  await page.clock.fastForward(100)
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-line')).toHaveText(['```SQL', '', '```'])
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('L')
  await expect(popup).toContainText('SQLite')
  await page.keyboard.press('ControlOrMeta+e')
  await expect(page.locator('.cm-content')).not.toBeFocused()
  await expect(popup).toHaveCount(0)
})

test('language suggestions can be dismissed and ignore inline and nested backticks', async ({
  page,
}) => {
  await replaceNoteBody(page, ['Before'])
  await page.clock.install()
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  const popup = page.locator('.cm-tooltip-autocomplete')
  await page.keyboard.type(' ```pyt')
  await page.clock.fastForward(300)
  await expect(popup).toHaveCount(0)
  await page.keyboard.press('Enter')
  await page.keyboard.type('````pyt')
  await expect(popup).toContainText('Python')
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('```pyt')
  await page.clock.fastForward(300)
  await expect(popup).toHaveCount(0)
  await expect(page.locator('.cm-line')).toHaveText(['````pyt', '```pyt', '````'])
})

test('typing a language fence loads syntax coloring without changing code or indentation', async ({
  page,
}) => {
  await replaceNoteBody(page, ['Before'])
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('```python')
  await page.keyboard.press('Enter')
  await page.keyboard.type('if True:')
  await expect(page.locator('.cm-activeLine .codeKeyword')).toHaveText('if')
  await page.keyboard.press('Enter')
  await page.keyboard.type('    print("ready")')
  await expect(page.locator('.cm-line')).toHaveText([
    '```python',
    'if True:',
    '    print("ready")',
    '```',
  ])
  await page.keyboard.press('Escape')
  const code = page.locator('.cm-content pre code')
  await expect(code.locator('.codeString')).toHaveText('"ready"')
  expect(await code.textContent()).toBe('if True:\n    print("ready")\n')
})

test('syntax coloring requires an explicit supported fence and preserves literal code', async ({
  page,
}) => {
  const query = 'SELECT COUNT(*) FROM MyTable;'
  await replaceNoteBody(page, [
    '```sql',
    query,
    '```',
    '',
    '```',
    query,
    '```',
    '',
    '```unknown-sql',
    query,
    '```',
    '',
    '```JS',
    'const label = "<img src=x> [[Plan]]";',
    '```',
  ])
  const blocks = page.locator('.cm-content pre code')
  await expect(blocks).toHaveCount(4)
  await expect(blocks.first().locator('.codeKeyword')).toHaveText(['SELECT', 'COUNT', 'FROM'])
  await expect(blocks.nth(1).locator('span')).toHaveCount(0)
  await expect(blocks.nth(2).locator('span')).toHaveCount(0)
  await expect(blocks.last().locator('.codeKeyword')).toHaveText('const')
  await expect(blocks.last().locator('.codeString')).toHaveText('"<img src=x> [[Plan]]"')
  await expect(blocks.last().locator('img, button')).toHaveCount(0)
  await clickPreviewText(blocks.first(), 'COUNT')
  await expect(page.locator('.cm-activeLine .codeKeyword')).toHaveText(['SELECT', 'COUNT', 'FROM'])
  await page.keyboard.type('X')
  await expect(page.locator('.cm-activeLine')).toHaveText('SELECT XCOUNT(*) FROM MyTable;')
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('End')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
  await expect(page.locator('.cm-line .codeKeyword')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(blocks.first()).toHaveText('SELECT XCOUNT(*) FROM MyTable;')
  await expect(blocks.first().locator('span')).toHaveCount(0)
})

test('syntax coloring keeps code layout and caret positions in every theme', async ({ page }) => {
  const lines = ['SELECT COUNT(*) FROM MyTable;', "WHERE label = 'ABC' AND id = 42; -- filter"]
  await replaceNoteBody(page, ['## Header', '', '```sql', ...lines, '```', '', '```', ...lines, '```'])
  const blocks = page.locator('.cm-content pre')
  for (const theme of ['Modern', 'Medieval']) {
    for (const mode of ['Light', 'Dark']) {
      await selectTheme(page, theme, mode)
      await page.evaluate(() => document.fonts.ready)
      const keyword = blocks.first().locator('.codeKeyword').first()
      await expect(keyword).toHaveText('SELECT')
      await expect(keyword).toHaveCSS(
        'color',
        mode === 'Light' ? 'rgb(99, 58, 154)' : 'rgb(222, 185, 255)',
      )
      const sizes = await blocks.evaluateAll((blocks) =>
        blocks.map((block) => {
          const style = getComputedStyle(block)
          const rect = block.getBoundingClientRect()
          return [rect.width, rect.height, style.margin, style.padding, style.lineHeight, style.fontSize]
        }),
      )
      expect(sizes[0]).toEqual(sizes[1])
      for (const word of ['COUNT', 'filter']) {
        const positions = []
        for (const block of [blocks.first(), blocks.last()]) {
          const point = await textPosition(block, word)
          const bounds = (await block.boundingBox())!
          positions.push({ x: point.x - bounds.x, y: point.y - bounds.y })
        }
        expect(positions[0].x).toBeCloseTo(positions[1].x, 0)
        expect(positions[0].y).toBeCloseTo(positions[1].y, 0)
      }
      await clickPreviewText(blocks.first(), 'WHERE')
      await expect(page.locator('.cm-activeLine')).toHaveText(lines[1])
      await expect(page.locator('.cm-activeLine .codeKeyword').first()).toHaveText('WHERE')
      await clickPreviewText(page.locator('.cm-activeLine'), 'label')
      await page.keyboard.press('Shift+Home')
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('WHERE ')
      await page.keyboard.press('Escape')
    }
  }
})

test('Medieval code blocks keep the same top and bottom rules while editing', async ({ page }) => {
  await replaceNoteBody(page, ['```js', 'const count = 1', '```'])
  const preview = page.locator('.cm-content pre')
  const rows = page.locator('.cm-content .sourceCode')
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    const rules = await preview.evaluate((element) => getComputedStyle(element).boxShadow)
    await clickPreviewText(preview, 'count')
    const [top, middle, bottom] = await rows.evaluateAll((lines) =>
      lines.map((line) => getComputedStyle(line).boxShadow),
    )
    expect(top).toContain('inset')
    expect(middle).toBe('none')
    expect(bottom).toContain('inset')
    expect(rules).toBe(top + ', ' + bottom)
    await page.keyboard.press('Escape')
  }
})

test('rounded inline code shares the code block tint in both themes', async ({ page }) => {
  await replaceNoteBody(page, ['An `example`.', '', '```', 'example', '```'])
  const inline = page.locator('.cm-content p code')
  const preview = page.locator('.cm-content pre')
  for (const theme of ['modern', 'medieval']) {
    for (const mode of ['light', 'dark']) {
      await page.evaluate(
        ({ theme, mode }) => Object.assign(document.documentElement.dataset, { theme, mode }),
        { theme, mode },
      )
      const background = await preview.evaluate((element) => getComputedStyle(element).backgroundColor)
      await expect(inline).toHaveCSS('background-color', background)
      await expect(inline).toHaveCSS('border-radius', '4px')
      const opacity = await preview.evaluate((element) => {
        const context = document.createElement('canvas').getContext('2d')!
        context.fillStyle = getComputedStyle(element).backgroundColor
        context.fillRect(0, 0, 1, 1)
        return context.getImageData(0, 0, 1, 1).data[3] / 255
      })
      expect(opacity).toBeCloseTo(theme === 'medieval' ? 0.4 : 1)
      if (theme === 'medieval')
        await expect(preview.locator('code')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    }
  }
})

for (const laterFence of ['```', '```sql']) {
  test('Enter pairs a new fence before a block starting with ' + laterFence, async ({ page }) => {
    await replaceNoteBody(page, [
      'Before',
      '',
      '',
      'Between',
      '',
      laterFence,
      'SELECT 1',
      '```',
      '',
      '````',
      'Last',
      '```',
      '````',
    ])
    await clickPreviewText(page.locator('.cm-content p').first(), 'Before')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('```')
    await page.keyboard.press('Enter')
    await page.keyboard.type('New')
    await expect(page.locator('.cm-activeLine')).toHaveText('New')
    await page.keyboard.press('Escape')
    await expect(page.locator('.cm-content pre')).toHaveText(['New', 'SELECT 1', 'Last\n```'])
    await expect(page.locator('.cm-content p')).toHaveText(['Before', 'Between'])
  })
}

test('language completion pairs a new fence between existing code blocks', async ({ page }) => {
  await replaceNoteBody(page, ['```', 'First', '```', '', 'Middle', '', '```', 'Last', '```'])
  await page.locator('.cm-content p').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('```pyt')
  await page.getByRole('option', { name: 'Python' }).click()
  await page.keyboard.type('pass')
  await expect(page.locator('.cm-activeLine .codeKeyword')).toHaveText('pass')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content pre')).toHaveText(['First', 'pass', 'Last'])
})

test('Enter preserves an existing closing fence', async ({ page }) => {
  await replaceNoteBody(page, [
    '```ts',
    'example',
    '```',
    '```',
    'Second',
    '```',
    '```sql',
    'SELECT 1',
    '```',
  ])
  await page.locator('.cm-content pre').first().click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-line')).toHaveText(['```ts', '', 'example', '```'])
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content pre')).toHaveText(['example', 'Second', 'SELECT 1'])
})

test('fenced code keeps its text, background and surrounding layout in both themes', async ({
  page,
}) => {
  const lines = ['  alpha', '', '  omega']
  await replaceNoteBody(page, ['Before', '  ```js', ...lines, '  ```', 'After'])
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    const preview = page.locator('.cm-content pre')
    const following = page.locator('.cm-content p').last()
    const before = await textPosition(following, 'After')
    const first = await textPosition(preview, 'alpha')
    const last = await textPosition(preview, 'omega')
    const background = await preview.evaluate((element) => getComputedStyle(element).backgroundColor)
    await clickPreviewText(preview, 'alpha')
    const source = page.locator('.cm-content .sourceCode')
    await expect(source).toHaveText(['  ```js', ...lines, '  ```'])
    for (const row of await source.all()) await expect(row).toHaveCSS('background-color', background)
    expect(await textPosition(source.nth(1), 'alpha')).toEqual(first)
    expect(await textPosition(source.nth(3), 'omega')).toEqual(last)
    expect(await textPosition(following, 'After')).toEqual(before)
    await page.keyboard.press('Escape')
    expect(await textPosition(preview, 'alpha')).toEqual(first)
  }
})

test('heading hashes can be clicked, added and removed in both themes', async ({ page }) => {
  await replaceNoteBody(page, ['## Heading'])
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.locator('.cm-content h2').click()
    const heading = page.locator('.cm-activeLine')
    await clickPreviewText(heading, '# Heading')
    expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(1)
    await page.keyboard.press('Backspace')
    await expect(heading).toHaveText('# Heading')
    await page.keyboard.press('Escape')
    await page.locator('.cm-content h1').click()
    await page.keyboard.press('Home')
    await page.keyboard.type('#')
    await expect(heading).toHaveText('## Heading')
    await page.keyboard.press('Escape')
    await expect(page.locator('.cm-content h2')).toHaveText('Heading')
  }
})

test('two presses of Enter leave a block quote and start a separate paragraph', async ({ page }) => {
  await replaceNoteBody(page, ['> Quoted'])
  const quote = page.locator('.cm-content blockquote')
  await quote.click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-activeLine')).toHaveText('>')
  await page.keyboard.press('Enter')
  await expect(quote).toHaveText('Quoted')
  await page.keyboard.type('Outside')
  await expect(page.locator('.cm-line')).toHaveText(['', 'Outside'])
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content .rendered > p')).toHaveText('Outside')
  await expect(quote).toHaveText('Quoted')
})

test('Enter preserves a literal quote marker in fenced code', async ({ page }) => {
  await replaceNoteBody(page, ['```', '>', '```'])
  await clickPreviewText(page.locator('.cm-content pre'), '>')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-line')).toHaveText(['```', '>', '', '```'])
})

test('block quotes keep their lines and the following text in place while editing', async ({ page }) => {
  const lines = ['> First ' + 'wrapped text '.repeat(10) + 'end', '> Second', '>', '> Last']
  await replaceNoteBody(page, ['Before', '', ...lines, '', 'After'])
  const quote = page.locator('.cm-content blockquote')
  const following = page.locator('.cm-content p').last()
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    const first = await textPosition(quote, 'First')
    const second = await textPosition(quote, 'Second')
    const last = await textPosition(quote, 'Last')
    const after = await textPosition(following, 'After')
    await clickPreviewText(quote, 'Last')
    const source = page.locator('.cm-line').filter({ hasText: /^>/ })
    await expect(source).toHaveText(lines)
    await expect(source.last()).toHaveCSS('font-style', 'normal')
    await expect(source.last()).toHaveCSS('padding-left', '0px')
    expect(await source.last().evaluate((line) => line.firstChild?.textContent)).toBe('> Last')
    await expect(page.locator('.cm-activeLine')).toHaveText('> Last')
    expect((await textPosition(source.first(), 'First')).y).toBe(first.y)
    expect((await textPosition(source.nth(1), 'Second')).y).toBe(second.y)
    expect((await textPosition(source.last(), 'Last')).y).toBe(last.y)
    expect(await textPosition(following, 'After')).toEqual(after)
    await page.keyboard.press('Escape')
    expect(await textPosition(quote, 'Last')).toEqual(last)
    expect(await textPosition(following, 'After')).toEqual(after)
  }
})

test('quote markers remain editable and quoted blank lines keep their height', async ({ page }) => {
  await replaceNoteBody(page, ['>', '> Quoted', '>', '>', '> Final', '>', '', 'After'])
  await selectTheme(page, 'Medieval')
  await page.evaluate(() => document.fonts.ready)
  const quote = page.locator('.cm-content blockquote')
  const following = page.locator('.cm-content p').last()
  const first = await textPosition(quote, 'Quoted')
  const last = await textPosition(quote, 'Final')
  const after = await textPosition(following, 'After')
  await clickPreviewText(quote, 'Final')
  const active = page.locator('.cm-activeLine')
  await expect(active).toHaveText('> Final')
  expect((await textPosition(page.locator('.cm-line').filter({ hasText: 'Quoted' }), 'Quoted')).y).toBe(
    first.y,
  )
  expect((await textPosition(active, 'Final')).y).toBe(last.y)
  expect(await textPosition(following, 'After')).toEqual(after)
  await clickPreviewText(active, '>')
  await page.keyboard.press('Delete')
  await expect(active).toHaveText(' Final')
  await page.keyboard.type('>')
  await expect(active).toHaveText('> Final')
  await page.keyboard.press('Escape')
  expect(await textPosition(following, 'After')).toEqual(after)
})

test('blank lines set the spacing around headings in both themes', async ({ page }) => {
  await replaceNoteBody(page, ['Before', '', '## Heading', '', '', 'After'])
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    const paragraphs = page.locator('.cm-content p')
    const before = (await paragraphs.first().boundingBox())!
    const after = (await paragraphs.last().boundingBox())!
    const blank = (await page.locator('.cm-line').first().boundingBox())!
    const heading = page.locator('.cm-content h2')
    const bounds = (await heading.boundingBox())!
    expect(bounds.y - before.y - before.height).toBe(blank.height)
    expect(after.y - bounds.y - bounds.height).toBe(2 * blank.height)
    await heading.click()
    expect(await page.locator('.cm-activeLine').boundingBox()).toEqual(bounds)
    await page.keyboard.press('Escape')
  }
})

test('heading sizes and vertical positions match the preview while editing in both themes', async ({
  page,
}) => {
  const headings = Array.from({ length: 6 }, (_, index) => '#'.repeat(index + 1) + ' Heading')
  await replaceNoteBody(page, [...headings, 'Following'])
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    for (const [index, heading] of headings.entries()) {
      const preview = page.locator('.rendered h' + (index + 1))
      await expect(preview).toHaveCSS('margin', '0px')
      await expect(preview).toHaveCSS('padding', '0px')
      const size = await preview.evaluate((element) => getComputedStyle(element).fontSize)
      const position = await textPosition(preview, 'Heading')
      const following = page.locator('.cm-content p')
      const before = await textPosition(following, 'Following')
      await preview.click()
      await expect(page.locator('.cm-line').first()).toHaveText(heading)
      await expect(page.locator('.cm-line').first()).toHaveCSS('font-size', size)
      await expect(page.locator('.cm-activeLine')).toHaveCSS('margin', '0px')
      await expect(page.locator('.cm-activeLine')).toHaveCSS('padding', '0px')
      expect((await textPosition(page.locator('.cm-activeLine'), 'Heading')).y).toBe(position.y)
      expect(await textPosition(following, 'Following')).toEqual(before)
      await page.keyboard.press('Escape')
      await expect(preview).toBeVisible()
    }
  }
})

test('Markdown rules match the title separator in both themes', async ({ page }) => {
  await replaceNoteBody(page, ['Before', '', '---', '', 'After'])
  const rule = page.locator('.cm-content hr')
  for (const theme of ['modern', 'medieval']) {
    for (const mode of ['light', 'dark']) {
      await page.evaluate(
        ({ theme, mode }) => Object.assign(document.documentElement.dataset, { theme, mode }),
        { theme, mode },
      )
      const separator = await page
        .locator('.readingTitle > h1')
        .evaluate((title) => getComputedStyle(title).borderBottom)
      expect(await rule.evaluate((element) => getComputedStyle(element, '::before').borderTop)).toBe(
        separator,
      )
    }
  }
})

test('editing a Medieval title keeps the divider and body in place', async ({ page }) => {
  await selectTheme(page, 'Medieval')
  const title = page.locator('.noteTitle')
  const field = page.locator('.titleField')
  const layout = () =>
    page.evaluate(() => ({
      divider: document.querySelector('.readingTitle > h1')!.getBoundingClientRect().bottom,
      body: document.querySelector('.cm-content h2')!.getBoundingClientRect().top,
    }))
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 400]) {
    await page.setViewportSize({ width, height: 800 })
    if (width === 400) {
      const longTitle = 'A manuscript title that wraps across several lines'
      await title.click()
      await field.fill(longTitle)
      await field.press('Enter')
      await expect(title).toHaveText(longTitle)
    }
    const before = await layout()
    await title.click()
    await expect(field).toBeFocused()
    expect(await layout()).toEqual(before)
    await field.fill('Another title')
    expect(await layout()).toEqual(before)
    await field.press('Escape')
    await expect(title).toBeVisible()
    expect(await layout()).toEqual(before)
  }
})

test('only Medieval note titles get a large blackletter initial', async ({ page }) => {
  const title = page.locator('.noteTitle')
  const initial = (locator: Locator) =>
    locator.evaluate((element) => {
      const text = getComputedStyle(element)
      const letter = getComputedStyle(element.querySelector('.titleInitial') ?? element)
      return {
        blackletter: letter.fontFamily.includes('UnifrakturMaguntia'),
        scale: Number((parseFloat(letter.fontSize) / parseFloat(text.fontSize)).toFixed(2)),
        framed: letter.backgroundImage.includes('initial-frame.svg'),
      }
    })
  const plain = { blackletter: false, scale: 1, framed: false }
  const illuminated = { blackletter: true, scale: 1.45, framed: true }
  await selectTheme(page, 'Modern')
  expect(await initial(title)).toEqual(plain)
  await title.click()
  await page.locator('.titleField').fill('Manuscript')
  await page.keyboard.press('Enter')
  await expect(title).toHaveText('Manuscript')
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    await expect(title).toHaveAccessibleName('Manuscript')
    await expect(title.locator('.titleInitial')).toHaveText('M')
    expect(await initial(title)).toEqual(illuminated)
    expect(await initial(page.locator('.cm-content h2'))).toEqual(plain)
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.fonts.check('40px UnifrakturMaguntia'))).toBe(true)
    await page.locator('.readingTitle').screenshot({ path: 'test-results/initial-' + mode + '.png' })
  }
  await title.click()
  await expect(page.locator('.titleField')).toHaveValue('Manuscript')
  await page.keyboard.press('Escape')
  await title.click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clip to the side/ }).click()
  await page.locator('#next').click()
  expect(await initial(page.locator('.clipText > h1'))).toEqual(illuminated)
})

test('Medieval ornaments appear on page dividers and rendered Markdown rules', async ({ page }) => {
  await replaceNoteBody(page, ['## Before', '', '---', '', 'After'])
  const ornaments = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((elements) =>
        elements.map((element) =>
          getComputedStyle(element, '::after').maskImage.includes('divider.svg'),
        ),
      )
  const dividers = '.readingTitle > h1, .reading hr, .outline, .backlinks, .fields'
  await selectTheme(page, 'Modern')
  expect(await ornaments(dividers)).toEqual([false, false, false, false, false])
  for (const mode of ['Light', 'Dark']) {
    await selectTheme(page, 'Medieval', mode)
    expect(await ornaments(dividers)).toEqual([true, true, true, true, true])
    expect(await ornaments('.tagGroup')).toEqual([false])
    await page.screenshot({ path: 'test-results/dividers-' + mode + '.png' })
  }
  await page.setViewportSize({ width: 600, height: 800 })
  await expect(page.locator('.reading .tagGroup')).toBeVisible()
  expect(await ornaments('.reading .detailGroup')).toEqual([true, true, true])
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.locator('.noteTitle').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Clip to the side/ }).click()
  await page.locator('#next').click()
  await expect(page.locator('.clipText hr')).toBeVisible()
  expect(await ornaments('.clipText > h1, .clipText hr')).toEqual([true, true])
})

test('editing a Markdown rule keeps the following text in place', async ({ page }) => {
  await replaceNoteBody(page, ['Before', '', '---', '', 'After'])
  const rule = page.locator('.cm-content hr')
  const following = page.locator('.cm-content p').filter({ hasText: 'After' })
  for (const theme of ['Modern', 'Medieval']) {
    await selectTheme(page, theme)
    await page.evaluate(() => document.fonts.ready)
    for (const offset of [-12, 12]) {
      const { width, height } = (await rule.boundingBox())!
      const before = await textPosition(following, 'After')
      await rule.click({ position: { x: width / 2, y: height / 2 + offset } })
      await expect(page.locator('.cm-content')).toBeFocused()
      const source = page.locator('.cm-line').filter({ hasText: '---' })
      await expect(source).toHaveText('---')
      expect((await source.boundingBox())!.height).toBe(height)
      expect(await textPosition(following, 'After')).toEqual(before)
      await page.keyboard.press('End')
      await page.keyboard.type('-')
      await expect(source).toHaveText('----')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await expect(page.locator('.cm-line.sourceRule')).toHaveCount(0)
      await page.keyboard.type('-')
      expect(await textPosition(following, 'After')).toEqual(before)
      await page.keyboard.press('Escape')
      await expect(rule).toBeVisible()
      expect(await textPosition(following, 'After')).toEqual(before)
    }
  }
})

test('wrapped source lines keep the caret column across a short rule', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 800 })
  const paragraph = 'Repeated words for a wrapped paragraph. '.repeat(6).trim()
  await replaceNoteBody(page, [paragraph, '', '---', 'Repeated words'])
  await expect(page.locator('.rendered p').last()).toHaveText('Repeated words')
  await page.locator('.rendered p').last().click()
  await page.keyboard.press('Home')
  for (let index = 0; index < 6; index++) await page.keyboard.press('ArrowRight')
  const caret = () =>
    page.evaluate(() => {
      const selection = window.getSelection()!
      const rect = selection.getRangeAt(0).getBoundingClientRect()
      return { left: rect.left, top: rect.top, offset: selection.focusOffset }
    })
  const start = await caret()
  for (let index = 0; index < 3; index++) await page.keyboard.press('ArrowUp')
  const lastRow = await caret()
  expect(lastRow.offset).toBeGreaterThan(paragraph.length / 2)
  await page.keyboard.press('ArrowUp')
  expect((await caret()).top).toBeLessThan(lastRow.top)
  for (let index = 0; index < 4; index++) await page.keyboard.press('ArrowDown')
  expect((await caret()).offset).toBe(start.offset)
  expect((await caret()).left).toBeCloseTo(start.left, 0)
})

test('rapid typing keeps previews mounted and updates the outline and saved note', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('largeLibrary', 'yes'))
  await page.reload()
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  const task = await page.locator('.rendered input[type=checkbox]').elementHandle()
  const suffix = ' for the next meeting'
  await page.keyboard.type(suffix)
  await expect(page.locator('.cm-line').first()).toHaveText('## Decisions' + suffix)
  expect(await task!.evaluate((element) => element.isConnected)).toBe(true)
  await expect(page.locator('.outline button')).toHaveText('Decisions' + suffix)
  await page.locator('.rendered input[type=checkbox]').check()
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain('## Decisions' + suffix + '\n\nA short paragraph about the library.\n\n- [x] Review')
  await page.locator('.rendered .link').click()
  await expect(page.locator('.noteTitle')).toHaveText('Plan')
})

test('switching libraries immediately after typing flushes pending edits', async ({ page }) => {
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' final')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  expect(await page.evaluate(() => (window as any).libraries['/Notes']['A.md'])).toContain(
    '## Decisions final',
  )
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.rendered h2')).toHaveText('Decisions final')
})

test('outline jumps follow moved preview blocks after an edit', async ({ page }) => {
  await replaceNoteBody(page, ['## First', '', 'Text', '', '## Second'])
  await expect(page.locator('.outline button').last()).toHaveText('Second')
  await page.locator('.rendered h2').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' extended')
  await page.locator('.outline button').last().click()
  await expect(page.locator('.rendered').filter({ hasText: 'Second' })).toBeFocused()
})

async function enableAiActions(page: Page, answer: string) {
  await page.evaluate((answer) => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.claude = true
    settings.value.general.claudeModel = 'sonnet'
    settings.value.preferences['/Notes'] = {
      ai: true,
      provider: 'Claude',
      history: [
        { provider: 'Claude', question: 'Private question', answer: 'Private answer', sources: [] },
      ],
      question: 'Unsent',
      servers: [{ name: 'Example', url: 'https://example.org/mcp', enabled: true }],
    }
    sessionStorage.setItem('settings', JSON.stringify(settings))
    sessionStorage.setItem('nativeWindow', 'yes')
    sessionStorage.setItem('testAnswer', answer)
  }, answer)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Ask your library' })).toBeVisible()
}

test('the Medieval Ask your library clasp stays clickable as it presses down', async ({ page }) => {
  await enableAiActions(page, 'Ready')
  await selectTheme(page, 'Medieval')
  const ask = page.getByRole('button', { name: 'Ask your library' })
  const raised = (await ask.boundingBox())!
  await page.mouse.move(raised.x + raised.width / 2, raised.y + 1)
  await page.mouse.down()
  expect((await ask.boundingBox())!.y).toBeGreaterThan(raised.y)
  await page.mouse.up()
  await expect(page.getByLabel('Message', { exact: true })).toBeVisible()
})

test('the Medieval clasp clears the page counter with a long label and folds down to its icon', async ({
  page,
}) => {
  await enableAiActions(page, 'Ready')
  await selectTheme(page, 'Medieval', 'Dark')
  await pressShortcut(page, 'settings')
  await page.getByRole('tab', { name: 'General' }).click()
  await page.getByLabel('Language').selectOption('fr')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 600, height: 480 })
  const ask = page.getByRole('button', { name: 'Interroger la bibliothèque' })
  await expect(ask).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => document.fonts.ready)
  const position = (await page.locator('#position').boundingBox())!
  const labelled = (await ask.boundingBox())!
  expect(labelled.x).toBeGreaterThan(position.x + position.width)
  await page.setViewportSize({ width: 480, height: 480 })
  await expect(ask.locator('svg')).toBeInViewport({ ratio: 1 })
  expect((await ask.boundingBox())!.width).toBeLessThan(labelled.width)
})

function noteRequest(page: Page) {
  return page.evaluate(() => ({
    provider: sessionStorage.getItem('provider'),
    selection: JSON.parse(sessionStorage.getItem('selection')!),
    prompt: JSON.parse(sessionStorage.getItem('prompt')!),
    servers: JSON.parse(sessionStorage.getItem('selectedServers')!),
  }))
}

test('AI actions open AI integration from the menu and shortcuts when setup is missing', async ({
  page,
}) => {
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: /Delete note/ })).toBeInViewport({ ratio: 1 })
  const arrowRight = (action: string) =>
    page
      .locator(`#actions [data-action="${action}"] > svg`)
      .evaluate((arrow) => arrow.getBoundingClientRect().right)
  expect(await arrowRight('ai')).toBeCloseTo(await arrowRight('copy'), 0)
  await page.getByRole('menuitem', { name: 'AI actions' }).click()
  const action = page.getByRole('menuitem', { name: /Proofread…/ })
  await expect(action).toContainText(/(Alt|Option)\+Shift\+S/)
  await action.click()
  const integration = page.getByRole('tab', { name: 'AI integration', selected: true })
  await expect(integration).toBeVisible()
  await page.getByRole('group', { name: 'Notes', exact: true }).getByRole('checkbox').check()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+Shift+s')
  await expect(integration).toBeVisible()
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(sessionStorage.getItem('settings')!).value.preferences['/Notes']?.ai,
      ),
    )
    .toBe(true)
  await page.keyboard.press('Alt+Shift+t')
  await expect(integration).toBeVisible()
  await page.keyboard.press('Escape')
  await enableAiActions(page, '[]')
  await pressShortcut(page, 'nextLibrary')
  await expect(page.locator('.noteTitle')).toHaveText('Private')
  await page.keyboard.press('Alt+Shift+s')
  await expect(integration).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('prompt'))).toBeNull()
})

test('AI proofreading reviews the current draft without chat or tools and applies anchored changes once', async ({
  page,
}) => {
  const corrections = [
    { from: 'Decisions', to: 'Decisions about the library' },
    { from: 'about the library', to: 'about our library' },
    { from: 'retorisch', to: 'rhetorisch' },
  ]
  await enableAiActions(page, 'Answer\n```json\n' + JSON.stringify(corrections) + '\n```')
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.insertText(' retorisch')
  await page.keyboard.press('Alt+Shift+s')
  const review = page.getByRole('dialog', { name: 'AI proofreading' })
  await expect(review.getByRole('row')).toHaveCount(4)
  const original =
    '## Decisions\n\nA short paragraph about the library.\n\n- [ ] Review\n\n[[Plan]] retorisch'
  expect(await noteRequest(page)).toEqual({
    provider: 'Claude',
    selection: { model: 'sonnet' },
    prompt: { body: original },
    servers: [],
  })
  await review.getByRole('button', { name: 'Apply', exact: true }).first().click()
  await expect(review.getByRole('button', { name: 'Applied' })).toBeDisabled()
  await expect(page.locator('.noteBody')).toContainText('Decisions about the library')
  await expect(page.locator('.noteBody')).toContainText('retorisch')
  await review.getByRole('button', { name: 'Apply all' }).click()
  await expect(review).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toBe(
      '---\ntags: [Strategy]\nAuthor: Maya\n---\n## Decisions about the library\n\nA short paragraph about our library.\n\n- [ ] Review\n\n[[Plan]] rhetorisch',
    )
  await page.getByRole('button', { name: 'Ask your library' }).click()
  await expect(page.getByRole('log')).toContainText('Private answer')
  await expect(page.locator('.reply')).toHaveCount(1)
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('Unsent')
})

test('AI proofreading targets a sidebar note and Cancel keeps only applied corrections', async ({
  page,
}) => {
  await enableAiActions(page, '[{"from":"Last","to":"Final"},{"from":"page","to":"note"}]')
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'AI actions' }).click()
  await page.getByRole('menuitem', { name: /Proofread…/ }).click()
  const review = page.getByRole('dialog', { name: 'AI proofreading' })
  await expect(review).toContainText('Z.md')
  await review.getByRole('button', { name: 'Apply', exact: true }).last().click()
  await review.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.noteTitle')).toHaveText('A')
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['Z.md']))
    .toBe('Last note.')
})

test('AI proofreading handles malformed, empty, cancelled and stale replies without editing', async ({
  page,
}) => {
  await enableAiActions(page, '[{"from":"Decisions","to":"Plans"},]')
  const review = page.getByRole('dialog', { name: 'AI proofreading' })
  await page.keyboard.press('Alt+Shift+s')
  await expect(review.getByRole('alert')).toContainText('invalid')
  await expect(review.getByRole('table')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.evaluate(() => sessionStorage.setItem('testAnswer', '[]'))
  await page.keyboard.press('Alt+Shift+s')
  await expect(review.getByRole('status')).toHaveText('No corrections suggested.')
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    sessionStorage.setItem('pause', 'proofread')
    sessionStorage.setItem('lateReply', 'yes')
  })
  await page.keyboard.press('Alt+Shift+s')
  await expect(review.getByRole('status')).toContainText('Proofreading…')
  await review.getByRole('button', { name: 'Cancel' }).click()
  await page.evaluate(() => {
    sessionStorage.removeItem('pause')
    sessionStorage.setItem('testAnswer', '[{"from":"Decisions","to":"Plans"}]')
  })
  await page.keyboard.press('Alt+Shift+s')
  await expect(review.getByRole('table')).toBeVisible()
  await page.evaluate(() => {
    const desk = window as any
    desk.libraries['/Notes']['A.md'] = 'Updated on disk'
    desk.notifyLibraryChange()
  })
  await expect(review.getByRole('alert')).toContainText('note changed')
  await expect(review.getByRole('button', { name: 'Apply all' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.noteBody')).toHaveText('Updated on disk')
  expect(await page.evaluate(() => (window as any).saveAttempts)).toEqual([])
})

test('AI proofreading fits a narrow German desk and keeps suggested Markdown literal', async ({
  page,
}) => {
  const replacement = '**Entscheidungen** <b>Text</b>'
  await enableAiActions(page, JSON.stringify([{ from: 'Decisions', to: replacement }]))
  await page.evaluate(() => {
    const settings = JSON.parse(sessionStorage.getItem('settings')!)
    settings.value.general.language = 'de'
    Object.assign(settings.value.preferences['/Notes'], { theme: 'medieval', mode: 'dark' })
    sessionStorage.setItem('settings', JSON.stringify(settings))
  })
  await page.setViewportSize({ width: 360, height: 400 })
  await page.reload()
  await expect(page.locator('.noteTitle')).toBeVisible()
  await page.keyboard.press('Alt+Shift+s')
  const review = page.getByRole('dialog', { name: 'KI-Korrekturlesen' })
  await expect(review.getByRole('cell', { name: replacement })).toBeVisible()
  await expect(review.getByRole('button', { name: 'Alle übernehmen' })).toBeInViewport()
  expect(await review.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
  await review.getByRole('button', { name: 'Übernehmen', exact: true }).click()
  await expect(review).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => (window as any).libraries['/Notes']['A.md']))
    .toContain(replacement)
})

test('AI translation sends only the selected occurrence and undoes it separately from typing', async ({
  page,
}) => {
  await enableAiActions(page, '{"translation":"Décisions"}')
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' / Decisions')
  for (let index = 0; index < 'Decisions'.length; index++) await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'AI actions' }).click()
  const translate = page.getByRole('menuitem', { name: /Translate selection/ })
  await expect(translate).toContainText(/(Alt|Option)\+Shift\+T/)
  await translate.click()
  await page.getByRole('menuitem', { name: /French/ }).click()
  await expect(page.locator('.noteBody')).toContainText('Decisions / Décisions')
  expect(await noteRequest(page)).toEqual({
    provider: 'Claude',
    selection: { model: 'sonnet' },
    prompt: { body: 'Decisions', language: 'French' },
    servers: [],
  })
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator('.noteBody')).toContainText('Decisions / Decisions')
})

test('AI translation keeps a right-clicked selection through menu navigation and the shortcut', async ({
  page,
}) => {
  await enableAiActions(page, '{"translation":"Decisioni"}')
  await page.locator('.rendered h2').click()
  await page.keyboard.press('End')
  for (let index = 0; index < 'Decisions'.length; index++) await page.keyboard.press('Shift+ArrowLeft')
  const position = await textPosition(page.locator('.cm-activeLine'), 'cisions')
  await page.mouse.click(position.x, position.y, { button: 'right' })
  const actions = page.getByRole('menuitem', { name: 'AI actions' })
  await actions.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  const translate = page.getByRole('menuitem', { name: /Translate selection/ })
  await expect(translate).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('menuitem', { name: /English/ })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(translate).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(actions).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content')).toBeFocused()
  await page.keyboard.press('Alt+Shift+t')
  await page.keyboard.press('4')
  await expect(page.locator('.noteBody')).toContainText('Decisioni')
  expect((await noteRequest(page)).prompt).toEqual({ body: 'Decisions', language: 'Italian' })
})

test('AI translation offers five numbered languages and translates the body without YAML', async ({
  page,
}) => {
  const translation = '## Entscheide\n\nEin kurzer Absatz.\n\n- [ ] Prüfen\n\n[[Plan]]'
  await enableAiActions(page, JSON.stringify({ translation }))
  const saved = () => page.evaluate(() => (window as any).libraries['/Notes']['A.md'] as string)
  const original = await saved()
  const prefix = '---\ntags: [Strategy]\nAuthor: Maya\n---\n'
  await page.keyboard.press('Alt+Shift+t')
  const languages = ['English', 'German', 'French', 'Italian', 'Rumantsch']
  for (const [index, language] of languages.entries()) {
    const choice = page.getByRole('menuitem', { name: new RegExp(language) })
    await expect(choice.locator('kbd')).toHaveText(String(index + 1))
  }
  await page.keyboard.press('2')
  await expect.poll(saved).toBe(prefix + translation)
  expect((await noteRequest(page)).prompt).toEqual({
    body: original.slice(prefix.length),
    language: 'German',
  })
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(saved).toBe(original)
})

test('AI translation from the sidebar targets the chosen note and allows immediate undo', async ({
  page,
}) => {
  await enableAiActions(page, '{"translation":"Ultima pagina."}')
  await page.locator('.rendered h2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.locator('nav [data-path="Z.md"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'AI actions' }).click()
  await page.getByRole('menuitem', { name: /Translate note/ }).click()
  await page.keyboard.press('5')
  await expect(page.locator('.noteTitle')).toHaveText('Z')
  await expect(page.locator('.noteBody')).toHaveText('Ultima pagina.')
  expect((await noteRequest(page)).prompt).toEqual({ body: 'Last page.', language: 'Rumantsch' })
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator('.noteBody')).toHaveText('Last page.')
})

test('AI translation rejects malformed, cancelled and stale results without editing', async ({
  page,
}) => {
  await enableAiActions(page, '{"translation":"incomplete')
  const dialog = page.getByRole('dialog', { name: 'AI translation' })
  await page.keyboard.press('Alt+Shift+t')
  await page.keyboard.press('1')
  await expect(dialog.getByRole('alert')).toContainText('invalid')
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    sessionStorage.setItem('pause', 'translate')
    sessionStorage.setItem('lateReply', 'yes')
  })
  await page.keyboard.press('Alt+Shift+t')
  await page.keyboard.press('4')
  await expect(dialog.getByRole('status').locator('.spinner')).toBeVisible()
  await expect(dialog).toContainText('Claude')
  await expect(dialog).toContainText('sonnet')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.noteBody')).toContainText('Decisions')
  await page.keyboard.press('Alt+Shift+t')
  await page.keyboard.press('3')
  await expect(dialog.getByRole('status')).toBeVisible()
  await page.evaluate(() => {
    const desk = window as any
    desk.libraries['/Notes']['A.md'] = 'Updated on disk'
    desk.notifyLibraryChange()
  })
  await expect(dialog.getByRole('alert')).toContainText('note changed')
  await page.keyboard.press('Escape')
  await expect(page.locator('.noteBody')).toHaveText('Updated on disk')
  expect(await page.evaluate(() => (window as any).saveAttempts)).toEqual([])
})
