export type Correction = {
  from: string
  to: string
  start: number
}

const invalid = 'The AI returned an invalid list of corrections.'
const ambiguous = 'Some corrections overlap or do not match the note exactly once.'

function readArray(answer: string): unknown[] {
  const start = answer.indexOf('[')
  const end = answer.lastIndexOf(']')
  if (
    start < 0 ||
    end < start ||
    /[{"\]]/.test(answer.slice(0, start)) ||
    /[}"]/.test(answer.slice(end + 1))
  )
    throw Error(invalid)
  try {
    return JSON.parse(answer.slice(start, end + 1))
  } catch {
    throw Error(invalid)
  }
}

export function parseCorrections(answer: string, body: string): Correction[] {
  const corrections = readArray(answer).map((entry) => {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !('from' in entry) ||
      !('to' in entry) ||
      Object.keys(entry).length !== 2
    )
      throw Error(invalid)
    const { from, to } = entry
    if (typeof from !== 'string' || !from || typeof to !== 'string' || from === to) throw Error(invalid)
    const start = body.indexOf(from)
    if (start < 0 || body.indexOf(from, start + 1) !== -1) throw Error(ambiguous)
    return { from, to, start }
  })
  corrections.sort((first, second) => first.start - second.start)
  let end = 0
  for (const correction of corrections) {
    if (correction.start < end) throw Error(ambiguous)
    end = correction.start + correction.from.length
  }
  return corrections
}

export function correctedBody(body: string, corrections: Correction[]) {
  let result = ''
  let offset = 0
  for (const { start, from, to } of corrections) {
    result += body.slice(offset, start) + to
    offset = start + from.length
  }
  return result + body.slice(offset)
}
