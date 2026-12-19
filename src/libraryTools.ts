import { invoke } from '@tauri-apps/api/core'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Note, Snapshot } from './model'

export type ToolCall = {
  callId: string
  tool: string
  arguments: { query?: string; path?: string; offset?: number; page?: number }
}

function textResult(data: unknown) {
  return { type: 'inputText', text: JSON.stringify(data) }
}

function excerpt(text: string, offset: number, length = 16000) {
  let end = Math.min(offset + length, text.length)
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
  return { text: text.slice(offset, end), nextOffset: end < text.length ? end : undefined }
}

async function imageUrl(bytes: ArrayBuffer, type: string) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type }))
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    bitmap.close()
  }
}

async function pdfPage(data: ArrayBuffer, pageNumber: number, offset: number) {
  const library = await import('pdfjs-dist')
  library.GlobalWorkerOptions.workerSrc = worker
  const document = await library.getDocument({ data }).promise
  try {
    const page = await document.getPage(pageNumber)
    const content = await page.getTextContent()
    const text = content.items
      .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
      .join('')
    const info = { page: pageNumber, pages: document.numPages }
    if (text.trim()) return [textResult({ ...info, ...excerpt(text, offset) })]
    const canvas = window.document.createElement('canvas')
    const size = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: 1600 / Math.max(size.width, size.height) })
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    return [textResult(info), { type: 'inputImage', imageUrl: canvas.toDataURL('image/png') }]
  } finally {
    await document.destroy()
  }
}

async function attachment(root: string, path: string, page: number, offset: number) {
  const data = await invoke<ArrayBuffer>('attachment', { root, path })
  if (/\.pdf$/i.test(path)) return pdfPage(data, page, offset)
  const format = path.split('.').at(-1)?.toLowerCase()
  if (format && ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'].includes(format)) {
    const type = 'image/' + (format === 'jpg' ? 'jpeg' : format)
    return [{ type: 'inputImage', imageUrl: await imageUrl(data, type) }]
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
  if (text.includes('\0')) throw Error('Unsupported binary attachment')
  return [textResult(excerpt(text, offset))]
}

export function libraryTools(
  root: string,
  notes: Pick<Note, 'path' | 'text'>[],
  snapshot: Snapshot,
  currentPath?: string,
) {
  const contents = new Map(
    notes
      .filter((note) => currentPath === undefined || note.path === currentPath)
      .map((note) => [note.path, note.text]),
  )
  const attachments = currentPath === undefined ? snapshot.attachments : {}
  const folders =
    currentPath === undefined ? Object.keys(snapshot.folders).map((path) => path + '/') : []
  const paths = [...contents.keys(), ...folders, ...Object.keys(attachments)]
  const sources = new Set<string>()

  function noteExcerpts(question: string, active?: string) {
    const words = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu))].slice(0, 16)
    const candidates = []
    for (const [path, text] of contents) {
      const title = path.toLowerCase()
      const lower = text.toLowerCase()
      let score = 0
      let position = -1
      for (const word of words) {
        if (title.includes(word)) score += 2
        const index = lower.indexOf(word)
        if (index < 0) continue
        score++
        if (position < 0) position = index
      }
      if (path === active || score) candidates.push({ path, text, position, score })
    }
    candidates.sort(
      (left, right) =>
        Number(right.path === active) - Number(left.path === active) || right.score - left.score,
    )
    const selected = candidates.slice(0, 3)
    const length = Math.floor(6000 / Math.max(1, selected.length))
    return selected.map(({ path, text, position }) => {
      let start = Math.max(0, Math.min(position - 300, text.length - length))
      if (start && /[\uDC00-\uDFFF]/.test(text[start])) start--
      sources.add(path)
      return { path, excerpt: excerpt(text, start, length).text }
    })
  }

  function search(query: string, offset: number) {
    const needle = query.toLowerCase()
    const matches = []
    let count = 0
    for (const path of paths) {
      const text = contents.get(path)
      const position = needle && text ? text.toLowerCase().indexOf(needle) : -1
      if (position < 0 && !path.toLowerCase().includes(needle)) continue
      if (count++ < offset) continue
      if (matches.length === 50) return { matches, nextOffset: offset + matches.length }
      const start = Math.max(0, position - 100)
      matches.push(
        position < 0 ? { path } : { path, offset: start, preview: text?.slice(start, start + 300) },
      )
    }
    return { matches }
  }

  async function execute(call: ToolCall) {
    try {
      const { query = '', path, offset = 0, page = 1 } = call.arguments
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(page) || page < 1)
        throw Error('Invalid offset or page')
      if (call.tool === 'note_excerpts')
        return { success: true, contentItems: [textResult(noteExcerpts(query, path))] }
      if (call.tool === 'library_search')
        return { success: true, contentItems: [textResult(search(query, offset))] }
      if (call.tool !== 'library_read' || typeof path !== 'string')
        throw Error('Unknown library request')
      const text = contents.get(path)
      if (text === undefined && !Object.hasOwn(attachments, path)) throw Error('File outside scope')
      const contentItems =
        text === undefined
          ? await attachment(root, path, page, offset)
          : [textResult(excerpt(text, offset))]
      sources.add(path)
      return { success: true, contentItems }
    } catch (error) {
      return { success: false, contentItems: [textResult({ error: String(error) })] }
    }
  }

  return { execute, sources }
}
