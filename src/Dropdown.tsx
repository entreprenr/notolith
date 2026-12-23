import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export function positionDropdown(
  trigger: HTMLElement,
  list: HTMLElement,
  maxHeight: number,
  { avoid, align = 'left' }: { avoid?: Element | null; align?: 'left' | 'right' } = {},
) {
  const bounds = trigger.getBoundingClientRect()
  const below = innerHeight - bounds.bottom
  const above = bounds.top
  const start = align === 'right' ? bounds.right - list.offsetWidth : bounds.left
  const left = Math.max(8, Math.min(start, innerWidth - list.offsetWidth - 8))
  const overlaps = avoid && left + list.offsetWidth > avoid.getBoundingClientRect().left
  list.style.maxHeight = Math.min(maxHeight, Math.max(above, below) - 12) + 'px'
  list.style.left = left + 'px'
  const openAbove = above > below && (overlaps || list.offsetHeight + 8 > below)
  list.style.top = (openAbove ? above - list.offsetHeight - 4 : bounds.bottom + 4) + 'px'
}

type DropdownProps = ComponentProps<'select'> & { iconFor?: (value: string) => ReactNode }

export function Dropdown({ iconFor, ...props }: DropdownProps) {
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
    list.style.minWidth = bounds.width + 'px'
    positionDropdown(select, list, 320)

    const close = () => setActive(null)
    function onScroll(event: Event) {
      if (!(event.target instanceof Node) || !event.target.contains(select)) return
      const current = select.getBoundingClientRect()
      if (current.top !== bounds.top || current.left !== bounds.left) close()
    }
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('scroll', onScroll, true)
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
    if (open) return setActive(null)
    const index = select.selectedIndex
    if (index >= 0 && !select.options[index].disabled) setActive(index)
    else highlight(0, 1)
  }

  function highlight(start: number, step: number) {
    const options = trigger.current!.options
    for (let index = start; index >= 0 && index < options.length; index += step) {
      if (!options[index].disabled) return setActive(index)
    }
  }

  function choose(index: number) {
    const select = trigger.current!
    if (select.options[index].disabled) return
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
        return highlight(0, 1)
      case 'End':
        return highlight(options.length - 1, -1)
      case 'ArrowDown':
        return highlight(active + 1, 1)
      case 'ArrowUp':
        return highlight(active - 1, -1)
    }
    if (event.key.length !== 1) return
    const previous = event.timeStamp - search.current.time < 700 ? search.current.text : ''
    const text = previous + event.key.toLocaleLowerCase()
    search.current = { text, time: event.timeStamp }
    const match = Array.from(options).findIndex(
      (option) => !option.disabled && option.label.toLocaleLowerCase().startsWith(text),
    )
    if (match >= 0) setActive(match)
  }

  return (
    <span className="dropdown">
      {iconFor?.(String(props.value ?? ''))}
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
          className="dropdownOptions"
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
              lang={option.lang || undefined}
              aria-disabled={option.disabled}
              aria-selected={option.selected}
              data-active={index === active}
              onClick={(event) => {
                event.preventDefault()
                choose(index)
              }}
            >
              <span>
                {iconFor?.(option.value)}
                {option.label}
              </span>
              {option.selected && <Check aria-hidden="true" />}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
