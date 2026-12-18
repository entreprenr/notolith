import { useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export function SettingsSelect(props: ComponentProps<'select'>) {
  const trigger = useRef<HTMLSelectElement>(null)
  const menu = useRef<HTMLSpanElement>(null)
  const id = useId()
  const [active, setActive] = useState<number | null>(null)
  const open = active !== null
  const search = useRef({ text: '', time: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const select = trigger.current!
    const list = menu.current!
    const bounds = select.getBoundingClientRect()
    const below = innerHeight - bounds.bottom
    list.style.minWidth = bounds.width + 'px'
    list.style.maxHeight = Math.min(320, Math.max(bounds.top, below) - 12) + 'px'
    list.style.left = Math.min(bounds.left, innerWidth - list.offsetWidth - 8) + 'px'
    if (list.offsetHeight + 8 <= below) list.style.top = bounds.bottom + 4 + 'px'
    else list.style.bottom = innerHeight - bounds.top + 4 + 'px'

    const content = select.closest('#prefContent')!
    const close = () => setActive(null)
    content.addEventListener('scroll', close)
    window.addEventListener('resize', close)
    return () => {
      content.removeEventListener('scroll', close)
      window.removeEventListener('resize', close)
    }
  }, [open])

  useLayoutEffect(() => {
    if (active !== null) menu.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function toggle() {
    const select = trigger.current!
    select.focus({ preventScroll: true })
    search.current.text = ''
    setActive(open ? null : select.selectedIndex)
  }

  function choose(index: number) {
    const select = trigger.current!
    setActive(null)
    if (index === select.selectedIndex) return
    select.selectedIndex = index
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }

  function navigate(event: React.KeyboardEvent<HTMLSelectElement>) {
    const options = event.currentTarget.options
    if (!open) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return
      event.preventDefault()
      toggle()
      return
    }
    if (event.key === 'Tab') return setActive(null)
    if (event.ctrlKey || event.metaKey) return
    event.preventDefault()
    switch (event.key) {
      case 'Escape':
        return setActive(null)
      case 'Enter':
      case ' ':
        return choose(active)
      case 'Home':
        return setActive(0)
      case 'End':
        return setActive(options.length - 1)
      case 'ArrowDown':
        return setActive(Math.min(active + 1, options.length - 1))
      case 'ArrowUp':
        return setActive(Math.max(active - 1, 0))
    }
    if (event.key.length !== 1) return
    const previous = event.timeStamp - search.current.time < 700 ? search.current.text : ''
    const text = previous + event.key.toLocaleLowerCase()
    search.current = { text, time: event.timeStamp }
    const match = Array.from(options).findIndex((option) =>
      option.label.toLocaleLowerCase().startsWith(text),
    )
    if (match >= 0) setActive(match)
  }

  return (
    <span className="settingsSelect">
      <select
        {...props}
        ref={trigger}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onMouseDown={(event) => {
          if (event.button === 0) event.preventDefault()
        }}
        onClick={toggle}
        onKeyDown={navigate}
        onBlur={() => setActive(null)}
      />
      <ChevronDown aria-hidden="true" />
      {open && (
        <span
          ref={menu}
          id={id}
          className="settingsOptions"
          role="listbox"
          aria-label={
            props['aria-label'] ?? trigger.current?.labels?.[0]?.firstChild?.textContent ?? undefined
          }
          onMouseDown={(event) => event.preventDefault()}
        >
          {Array.from(trigger.current!.options, (option, index) => (
            <span
              key={option.value}
              id={id + '-' + index}
              role="option"
              aria-selected={option.selected}
              data-active={index === active}
              onClick={(event) => {
                event.preventDefault()
                choose(index)
              }}
            >
              <span>{option.label}</span>
              {option.selected && <Check aria-hidden="true" />}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
