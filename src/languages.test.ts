import { expect, it } from 'vitest'
import { languageFor, languages, quantity, translate } from './languages'

it('uses the primary language of regional locales and falls back to English', () => {
  expect(languageFor('fr-CA')).toBe('fr')
  expect(languageFor('it-CH')).toBe('it')
  expect(languageFor('de-AT')).toBe('de')
  expect(languageFor('es-ES')).toBe('en')
  expect(translate('fr', 'Unknown message')).toBe('Unknown message')
  expect(translate('it', 'constructor')).toBe('constructor')
})

it('keeps translations nonempty and preserves placeholders', () => {
  for (const { messages } of Object.values(languages)) {
    for (const [key, message] of Object.entries(messages)) {
      expect(message.trim(), key).not.toBe('')
      expect(message.match(/{\w+}/g)?.sort(), key).toEqual(key.match(/{\w+}/g)?.sort())
    }
  }
})

it('uses local singular and plural forms for counts', () => {
  expect(quantity('fr', 0, 'file', 'files')).toBe('0 fichier')
  expect(quantity('fr', 2, 'file', 'files')).toBe('2 fichiers')
  expect(quantity('it', 0, 'note', 'notes')).toBe('0 note')
  expect(quantity('it', 1, 'note', 'notes')).toBe('1 nota')
})
