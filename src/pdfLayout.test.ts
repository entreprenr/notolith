import { expect, it } from 'vitest'
import { paginate } from './pdfLayout'

it('moves every fragment of a wrapped line to the next page together', () => {
  const lines = [
    { top: 2, bottom: 20 },
    { top: 64, bottom: 83 },
    { top: 92, bottom: 99 },
    { top: 90, bottom: 107 },
    { top: 115, bottom: 134 },
  ]
  const pages = paginate(lines, 140, 100)
  expect(pages).toHaveLength(2)
  expect(pages[0].bottom).toBeGreaterThanOrEqual(83)
  expect(pages[1].top).toBeLessThanOrEqual(90)
  for (const line of lines) {
    expect(pages.filter((page) => page.top <= line.top && page.bottom >= line.bottom)).toHaveLength(1)
  }
})

it('keeps a heading with the first line of its section and avoids a trailing blank page', () => {
  const pages = paginate(
    [
      { top: 0, bottom: 50 },
      { top: 70, bottom: 92, keepNext: true },
      { top: 100, bottom: 120 },
      { top: 135, bottom: 160 },
    ],
    166,
    100,
  )
  expect(pages).toEqual([
    { top: 0, bottom: 60 },
    { top: 60, bottom: 160 },
  ])
})

it('keeps a row that exactly fits and leaves a tall following row intact', () => {
  const pages = paginate(
    [
      { top: 0, bottom: 100 },
      { top: 112, bottom: 212 },
    ],
    212,
    100,
  )
  expect(pages).toEqual([
    { top: 0, bottom: 100 },
    { top: 112, bottom: 212 },
  ])
})
