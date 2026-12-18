export function openDropdown(select: HTMLSelectElement) {
  if (typeof select.showPicker === 'function') {
    select.showPicker()
    return
  }
  openListbox(select)
}

function openListbox(select: HTMLSelectElement) {
  const list = document.createElement('select')
  list.className = 'dropdownList'
  list.size = Math.max(2, Math.min(10, select.options.length))
  const label = select.getAttribute('aria-label') ?? select.labels?.[0]?.firstChild?.textContent
  if (label) list.setAttribute('aria-label', label)
  for (const option of select.options) list.append(option.cloneNode(true))
  list.selectedIndex = select.selectedIndex

  function close() {
    select.focus({ preventScroll: true })
  }
  function commit() {
    const index = list.selectedIndex
    close()
    if (index < 0 || list.options[index].disabled || index === select.selectedIndex) return
    select.selectedIndex = index
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  list.onblur = () => list.remove()
  list.onclick = (event) => {
    if (event.target instanceof HTMLOptionElement) commit()
  }
  list.onkeydown = (event) => {
    if (event.key === 'Tab') return close()
    if (!['Escape', 'Enter', ' '].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'Escape') close()
    else commit()
  }

  const bounds = select.getBoundingClientRect()
  const below = innerHeight - bounds.bottom
  list.style.left = bounds.left + 'px'
  list.style.width = bounds.width + 'px'
  list.style.maxHeight = Math.max(bounds.top, below) + 'px'
  const container = select.closest('dialog') ?? document.body
  container.append(list)
  if (list.offsetHeight <= below) list.style.top = bounds.bottom + 'px'
  else list.style.bottom = innerHeight - bounds.top + 'px'
  list.focus({ preventScroll: true })
}
