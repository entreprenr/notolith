import { useEffectEvent, useLayoutEffect, useState } from 'react'

type Pointer = { x: number; y: number }

type Drag<Item> = {
  item: Item
  pointerId: number
  origin: Pointer
  container: HTMLElement
}

function targetAt(container: HTMLElement, x: number, y: number) {
  const element = document.elementFromPoint(x, y)
  return container.contains(element) ? element : null
}

export function useOrderDrag<Item>(drop: (item: Item, target: Element) => void) {
  const [drag, setDrag] = useState<Drag<Item> | null>(null)
  const [pointer, setPointer] = useState<Pointer | null>(null)
  const [target, setTarget] = useState<Element | null>(null)
  const commit = useEffectEvent(drop)

  function start(event: React.PointerEvent, item: Item, container: HTMLElement) {
    if (event.button !== 0 || !event.isPrimary) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({
      item,
      container,
      pointerId: event.pointerId,
      origin: { x: event.clientX, y: event.clientY },
    })
  }

  useLayoutEffect(() => {
    if (!drag) return
    const { container, origin, pointerId, item } = drag
    let moving = false
    function move(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      const { clientX: x, clientY: y } = event
      if (!moving) {
        if (Math.hypot(x - origin.x, y - origin.y) < 4) return
        // Keep capture if the sidebar expands a folder and removes the source row.
        container.setPointerCapture(pointerId)
        moving = true
      }
      setPointer({ x, y })
    }
    function reset() {
      setDrag(null)
      setPointer(null)
      setTarget(null)
    }
    function finish(event: PointerEvent) {
      if (event.pointerId !== pointerId) return
      const destination = targetAt(container, event.clientX, event.clientY)
      reset()
      if (moving && destination) commit(item, destination)
    }
    function cancel(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      reset()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', reset)
    window.addEventListener('keydown', cancel, true)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', reset)
      window.removeEventListener('keydown', cancel, true)
      window.removeEventListener('blur', reset)
    }
  }, [drag])

  useLayoutEffect(() => {
    if (!pointer || !drag) return
    const { container } = drag
    const { x, y } = pointer
    const bounds = container.getBoundingClientRect()
    const step = y < bounds.top + 28 ? -6 : y > bounds.bottom - 28 ? 6 : 0
    let frame = 0
    function updateTarget() {
      setTarget(targetAt(container, x, y))
      if (!step || x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return
      const previous = container.scrollTop
      container.scrollTop += step
      if (container.scrollTop !== previous) frame = requestAnimationFrame(updateTarget)
    }
    updateTarget()
    return () => cancelAnimationFrame(frame)
  }, [drag, pointer])

  return { start, dragged: drag?.item, target, pointer }
}

export function OrderPreview({ pointer, name }: { pointer: Pointer; name: string }) {
  return (
    <span
      className="orderPreview"
      aria-hidden="true"
      style={{
        top: Math.min(pointer.y + 10, window.innerHeight - 40),
        ...(pointer.x < window.innerWidth / 2
          ? { left: pointer.x + 12 }
          : { right: window.innerWidth - pointer.x + 12 }),
      }}
    >
      {name}
    </span>
  )
}
