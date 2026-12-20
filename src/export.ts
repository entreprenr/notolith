import { renderMarkdown } from './markdown'
import { orderedProperties, title, type Note } from './model'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Tag, Folder } from 'lucide-react'

function waitForImage(image: HTMLImageElement, signal: AbortSignal) {
  if (image.src && image.complete) return
  return new Promise<void>((resolve) => {
    const timeout = window.setTimeout(finish, 5000)
    function finish() {
      clearTimeout(timeout)
      image.removeEventListener('load', finish)
      image.removeEventListener('error', finish)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    image.addEventListener('load', finish)
    image.addEventListener('error', finish)
    signal.addEventListener('abort', finish)
  })
}

async function allowCancellation(signal: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  signal.throwIfAborted()
}

export async function preparePdf(note: Note, propertyOrder: string[], signal: AbortSignal) {
  signal.throwIfAborted()
  const [{ jsPDF }, { default: canvas }] = await Promise.all([import('jspdf'), import('html2canvas')])
  signal.throwIfAborted()
  const sheet = document.createElement('div')
  sheet.className = 'printNote export'
  function add(parent: HTMLElement, tag: string, value: string) {
    const element = document.createElement(tag)
    element.textContent = value
    parent.append(element)
    return element
  }
  add(sheet, 'h1', title(note.path))
  const tags = add(sheet, 'div', '')
  tags.className = 'printTags'
  for (const tag of note.tags) {
    const chip = add(tags, 'span', tag)
    chip.insertAdjacentHTML(
      'afterbegin',
      renderToStaticMarkup(createElement(tag === note.folder ? Folder : Tag)),
    )
  }
  sheet.append(renderMarkdown(note.body, note.path))
  const list = add(sheet, 'dl', '')
  for (const field of orderedProperties(note, propertyOrder)) {
    add(list, 'dt', field)
    add(list, 'dd', note.properties[field])
  }
  document.body.append(sheet)
  const removeSheet = () => sheet.remove()
  signal.addEventListener('abort', removeSheet)
  try {
    await Promise.all(Array.from(sheet.querySelectorAll('img'), (image) => waitForImage(image, signal)))
    await allowCancellation(signal)
    const pdf = new jsPDF()
    for (let top = 0; top < sheet.scrollHeight; top += 1080) {
      if (top) pdf.addPage()
      const page = await canvas(sheet, {
        y: top,
        width: 760,
        height: 1080,
        scale: 1.5,
        backgroundColor: '#fff',
      })
      await allowCancellation(signal)
      pdf.addImage(page, 'PNG', 10, 12, 190, 270)
      await allowCancellation(signal)
    }
    const bytes = Array.from(new Uint8Array(pdf.output('arraybuffer')))
    await allowCancellation(signal)
    return bytes
  } finally {
    signal.removeEventListener('abort', removeSheet)
    removeSheet()
  }
}
