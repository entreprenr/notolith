import { invoke } from '@tauri-apps/api/core'
import { renderMarkdown } from './markdown'
import { orderedProperties, title, type Note } from './model'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Tag, Folder } from 'lucide-react'

export async function exportNote(note: Note, propertyOrder: string[], displayedTags: string[]) {
  const [{ jsPDF }, { default: canvas }] = await Promise.all([import('jspdf'), import('html2canvas')])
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
  for (const tag of displayedTags) {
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
  try {
    await Promise.all(
      Array.from(sheet.querySelectorAll('img')).map(
        (image) =>
          new Promise<void>((resolve) => {
            if (image.src && image.complete) return resolve()
            image.addEventListener('load', () => resolve())
            image.addEventListener('error', () => resolve())
            setTimeout(resolve, 5000)
          }),
      ),
    )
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
      pdf.addImage(page, 'PNG', 10, 12, 190, 270)
    }
    await invoke('export_pdf', {
      name: title(note.path) + '.pdf',
      bytes: Array.from(new Uint8Array(pdf.output('arraybuffer'))),
    })
  } finally {
    sheet.remove()
  }
}
