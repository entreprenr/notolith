import { expect, test } from 'vitest'
import { correctedBody, parseCorrections } from './proofreading'

test('accepts a wrapped array and applies exact edits in source order without cascading', () => {
  const body = 'Ich sage dass\r\n„retorisch“ [sic].'
  const answer = JSON.stringify([
    { from: ' [sic]', to: '' },
    { from: 'retorisch', to: 'rhetorisch' },
    { from: 'Ich sage dass', to: 'Ich sage, dass retorisch' },
  ])
  const corrections = parseCorrections('Answer\n```json\n' + answer + '\n```\nEnd', body)
  expect(correctedBody(body, corrections.slice(0, 1))).toBe(
    'Ich sage, dass retorisch\r\n„retorisch“ [sic].',
  )
  expect(correctedBody(body, corrections)).toBe('Ich sage, dass retorisch\r\n„rhetorisch“.')
  expect(parseCorrections('[]', body)).toEqual([])
})

test('allows repeated words when adjacent context makes the match unique', () => {
  const body = 'a a a'
  const edits = parseCorrections('[{"from":"a a a","to":"a $&"}]', body)
  expect(correctedBody(body, edits)).toBe('a $&')
})

test.each([
  'no answer',
  '[',
  '[{},]',
  '[] []',
  '{"changes":[]}',
  '[null]',
  '[[]]',
  '[{"from":"cat","to":1}]',
  '[{"from":null,"to":"dog"}]',
  '[{"from":"cat"}]',
  '[{"from":"","to":"dog"}]',
  '[{"from":"cat","to":"cat"}]',
  '[{"from":"cat","to":"dog","extra":true}]',
  '[{"from":"cat","to":"dog"},false]',
])('rejects an invalid response in full: %s', (reply) => {
  expect(() => parseCorrections(reply, 'cat')).toThrow(/invalid/)
})

test.each([['Cat'], ['at'], ['aa'], ['cat', 'cat'], ['cat', 'at a']])(
  'rejects missing, repeated or overlapping matches starting with %s',
  (...sources) => {
    const reply = JSON.stringify(sources.map((from) => ({ from, to: 'dog' })))
    expect(() => parseCorrections(reply, 'cat aaa hat')).toThrow(/overlap/)
  },
)
