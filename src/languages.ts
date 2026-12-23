import { german } from './de'
import { french } from './fr'
import { italian } from './it'

export const languages = {
  en: { nativeName: 'English', messages: {} },
  de: { nativeName: 'Deutsch', messages: german },
  fr: { nativeName: 'Français', messages: french },
  it: { nativeName: 'Italiano', messages: italian },
}
type Language = keyof typeof languages
const pluralRules = Object.fromEntries(
  Object.keys(languages).map((code) => [code, new Intl.PluralRules(code)]),
)

export function languageFor(locale: string): Language {
  const code = locale.split('-', 1)[0].toLowerCase()
  return Object.hasOwn(languages, code) ? (code as Language) : 'en'
}

export function translate(language: Language, text: string) {
  const messages: Record<string, string> = languages[language].messages
  return Object.hasOwn(messages, text) ? messages[text] : text
}

export function quantity(language: Language, count: number, singular: string, plural: string) {
  const word = pluralRules[language].select(count) === 'one' ? singular : plural
  return count + ' ' + translate(language, word)
}
