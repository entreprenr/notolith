import { useState, useLayoutEffect } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  GripVertical,
  Check,
  Globe,
  Keyboard,
  Link,
  Palette,
  Plus,
  Server,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { Dropdown } from './Dropdown'
import { languageFor, languages } from './languages'
import { OrderPreview, useOrderDrag } from './OrderPreview'
import {
  configure,
  dialog,
  dismiss,
  errorText,
  general,
  preference,
  preferences,
  reorderLibraries,
  switchLibrary,
  t,
  useDesk,
} from './store'
import { chord, commands, eligible, label, shortcut, shortcutGroup, binding } from './commands'
import { type ColorPalette, displayPath, key, name, palettes, reordered, webAddress } from './model'
import { Updates } from './Updates'
import { Integration, Servers } from './assistant'
const sections = [
  'General',
  'Libraries',
  'Links',
  'Keyboard shortcuts',
  'AI integration',
  'MCP servers',
  'Properties',
  'Themes',
]
const icons = [Globe, BookOpen, Link, Keyboard, Sparkles, Server, SlidersHorizontal, Palette]
const themes = [
  { id: 'modern', name: 'Modern' },
  { id: 'medieval', name: 'Medieval' },
]
function Themes({ root }: { root: string }) {
  const prefs = preferences(root)
  return (
    <div id="themePicker">
      <fieldset>
        <legend>{t('Theme')}</legend>
        <div className="themeCards">
          {themes.map((theme) => (
            <label className="themeCard" key={theme.id}>
              <input
                type="radio"
                name="theme"
                checked={theme.id === prefs.theme}
                onChange={() => preference({ theme: theme.id }, root)}
              />
              <span
                className={'swatch ' + theme.id}
                data-mode={prefs.mode}
                data-palette={theme.id === 'modern' ? prefs.palette : undefined}
              >
                <span className="tinyBook">
                  <span>Aa</span>
                  <span />
                </span>
              </span>
              <span className="themeName">
                {t(theme.name)}
                <Check />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="themeOptions">
        <fieldset>
          <legend>{t('Appearance')}</legend>
          <div className="modePair">
            {['Light', 'Dark'].map((mode) => (
              <label key={mode}>
                <input
                  name="mode"
                  type="radio"
                  checked={prefs.mode === mode.toLowerCase()}
                  onChange={() => preference({ mode: mode.toLowerCase() }, root)}
                />
                <span>{t(mode)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {prefs.theme === 'modern' && (
          <fieldset>
            <legend>{t('Color palette')}</legend>
            <Dropdown
              aria-label={t('Color palette')}
              value={prefs.palette}
              onChange={(event) => preference({ palette: event.target.value as ColorPalette }, root)}
            >
              {palettes.map((palette) => (
                <option key={palette} value={palette}>
                  {t(palette[0].toUpperCase() + palette.slice(1))}
                </option>
              ))}
            </Dropdown>
          </fieldset>
        )}
      </div>
    </div>
  )
}
function settingIndex(element: Element | null) {
  const row = element?.closest<HTMLElement>('.orderedSetting')
  return row ? Number(row.dataset.index) : null
}

function OrderedSettings<Item>({
  items,
  describe,
  onChange,
}: {
  items: Item[]
  describe: (item: Item) => { name: string; detail?: string; actions?: React.ReactNode }
  onChange: (items: Item[]) => void
}) {
  const { start, dragged, target, pointer } = useOrderDrag<number>((from, element) => {
    const to = settingIndex(element)
    if (to !== null) move(from, to)
  })

  function move(from: number, to: number) {
    if (from === to) return
    onChange(reordered(items, from, to))
  }

  const destination = settingIndex(target)
  function dropPosition(index: number) {
    if (destination !== index || dragged === undefined || dragged === index) return
    return dragged < index ? 'after' : 'before'
  }

  return items.map((item, index) => {
    const { name, detail, actions } = describe(item)
    return (
      <div
        key={typeof item === 'string' ? item : index}
        className="prefRow orderedSetting"
        role="group"
        aria-label={name}
        data-drop={dropPosition(index)}
        data-index={index}
      >
        <span
          className="orderHandle"
          title={t('Drag to reorder')}
          onPointerDown={(event) => start(event, index, event.currentTarget.closest('#prefContent')!)}
        >
          <GripVertical />
        </span>
        {dragged === index && pointer && <OrderPreview pointer={pointer} name={name} />}
        <div className="detail">
          <b>{name}</b>
          {detail && <div className="copyable">{detail}</div>}
        </div>
        <button title={t('Move up')} disabled={index === 0} onClick={() => move(index, index - 1)}>
          <ArrowUp />
        </button>
        <button
          title={t('Move down')}
          disabled={index === items.length - 1}
          onClick={() => move(index, index + 1)}
        >
          <ArrowDown />
        </button>
        {actions ?? (
          <button
            className="remove"
            onClick={() => onChange(items.filter((_, position) => position !== index))}
          >
            {t('Remove')}
          </button>
        )}
      </div>
    )
  })
}

function Libraries({ roots, root }: { roots: string[]; root: string }) {
  const [remove, setRemove] = useState('')
  const [error, setError] = useState('')

  async function reorder(order: string[]) {
    try {
      await reorderLibraries(order)
      setError('')
    } catch (error) {
      setError(t('Could not save library order.') + ' ' + errorText(error))
    }
  }

  function actions(path: string) {
    return (
      <>
        {root === path ? (
          <span className="badge">{t('Active')}</span>
        ) : (
          <button onClick={() => void switchLibrary(path)}>{t('Open')}</button>
        )}
        {remove === path ? (
          <>
            <button autoFocus onClick={() => setRemove('')}>
              {t('Cancel')}
            </button>
            <button
              className="danger"
              onClick={() => {
                void configure(path)
                setRemove('')
              }}
            >
              {t('Confirm removal')}
            </button>
          </>
        ) : (
          <button className="remove" onClick={() => setRemove(path)}>
            {t('Remove')}
          </button>
        )}
      </>
    )
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <OrderedSettings
        items={roots}
        describe={(path) => ({
          name: name(displayPath(path)),
          detail: displayPath(path),
          actions: actions(path),
        })}
        onChange={reorder}
      />
      <button className="primary" onClick={() => void configure()}>
        <Plus />
        {t('Add library')}
      </button>
    </>
  )
}

function Fields({ root, links }: { root: string; links: boolean }) {
  const prefs = preferences(root)
  const [error, setError] = useState('')
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const field = form.elements.namedItem('field') as HTMLInputElement
    const address = form.elements.namedItem('url') as HTMLInputElement
    const name = field.value.trim(),
      url = address?.value.trim()
    if (
      !name ||
      (!links && (key(name) === 'tags' || prefs.properties.some((field) => key(field) === key(name))))
    ) {
      field.focus()
      return setError(t('Invalid name'))
    }
    if (links && !webAddress(url)) {
      address.focus()
      return setError(t('Invalid URL'))
    }
    preference(
      links ? { links: [...prefs.links, { name, url }] } : { properties: [...prefs.properties, name] },
      root,
    )
    setError('')
    form.reset()
    field.focus()
  }
  return (
    <>
      {links ? (
        <OrderedSettings
          items={prefs.links}
          describe={({ name, url }) => ({ name, detail: url })}
          onChange={(links) => preference({ links }, root)}
        />
      ) : (
        <OrderedSettings
          items={prefs.properties}
          describe={(name) => ({ name })}
          onChange={(properties) => preference({ properties }, root)}
        />
      )}
      <form className="prefForm" onSubmit={submit}>
        <label>
          {t('Name')}
          <input name="field" />
        </label>
        {links && (
          <label>
            URL
            <input name="url" />
          </label>
        )}
        <div role="alert">{error}</div>
        <button className="primary">
          <Plus />
          {t(links ? 'Add link' : 'Add property')}
        </button>
      </form>
    </>
  )
}
function Keys({ help = false }: { help?: boolean }) {
  const { general: settings } = useDesk()
  const [filter, setFilter] = useState(''),
    [recording, record] = useState(''),
    [error, setError] = useState('')
  const ids = Object.keys(commands).filter(
    (id) =>
      (label(id) + ' ' + shortcut(id)).toLowerCase().includes(filter.toLowerCase()) &&
      (!help || id !== 'chat' || eligible()),
  )
  function assign(id: string, value: string) {
    const conflict = Object.keys(commands).find(
      (other) =>
        other !== id && id.startsWith('mode') === other.startsWith('mode') && binding(other) === value,
    )
    if (conflict) return setError(t('Already assigned') + ' · ' + label(conflict))
    general({ bindings: { ...settings.bindings, [id]: value } })
    record('')
    setError('')
  }
  return (
    <div
      className={help ? 'shortcutList' : undefined}
      tabIndex={help ? 0 : undefined}
      onKeyDown={(event) => {
        if (help && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          event.stopPropagation()
          return dismiss()
        }
        if (!recording) return
        event.preventDefault()
        if (event.key === 'Escape') return record('')
        if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey) return
        if (!['Meta', 'Control', 'Shift', 'Alt'].includes(event.key))
          assign(recording, chord(event.nativeEvent))
      }}
    >
      <div className="keyTools">
        <input
          type="search"
          data-initial={help || undefined}
          aria-label={t('Filter shortcuts')}
          placeholder={t('Find a command…')}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        {!help && (
          <>
            <button aria-label={t('Keyboard shortcuts')} onClick={() => dialog('help')}>
              <Keyboard />
            </button>
            <button onClick={() => general({ bindings: {} })}>{t('Reset all')}</button>
          </>
        )}
      </div>
      <div role="alert">{error}</div>
      <span role="status" className="screenReader">
        {ids.length}
      </span>
      {['Reading desk', 'Note editor', 'Search'].map((group) => {
        const members = ids.filter((id) => shortcutGroup(id) === group)
        if (!members.length) return null
        return (
          <div key={group} role="group" aria-label={t(group)}>
            <h3>{t(group)}</h3>
            {members.map((id) => (
              <div className="keyRow" key={id}>
                <span>{label(id)}</span>
                {help ? (
                  <kbd>
                    {shortcut(id)}
                    {id === 'translate' && ', 1–5'}
                  </kbd>
                ) : (
                  <>
                    <button className="binding" onClick={() => record(id)}>
                      {recording === id ? '…' : shortcut(id, false)}
                    </button>
                    <button onClick={() => assign(id, commands[id][1])}>{t('Reset')}</button>
                  </>
                )}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
export function Help() {
  return (
    <>
      <div className="line" data-tauri-drag-region="deep">
        <h2>{t('Keyboard shortcuts')}</h2>
        <button aria-label={t('Close')} onClick={dismiss}>
          <X />
        </button>
      </div>
      <Keys help />
    </>
  )
}
export function Settings({ initial = 'General' }: { initial?: string }) {
  const { roots, root, general: settings } = useDesk()
  const systemLanguage = languageFor(navigator.language)
  const [tab, setTab] = useState(initial),
    [scope, setScope] = useState(root)
  useLayoutEffect(() => {
    document.querySelector<HTMLButtonElement>('#prefTabs [aria-selected=true]')?.focus()
    document.getElementById('prefContent')?.scrollTo(0, 0)
    setScope(root)
  }, [tab, root])
  const scoped = ['Links', 'Properties', 'Themes', 'MCP servers'].includes(tab)
  return (
    <>
      <div id="prefMenu">
        <h2 data-tauri-drag-region>{t('Settings')}</h2>
        <div
          id="prefTabs"
          role="tablist"
          aria-orientation="vertical"
          onKeyDown={(event) => {
            if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
              event.preventDefault()
              setTab(
                sections[
                  (sections.indexOf(tab) + (event.key === 'ArrowDown' ? 1 : -1) + sections.length) %
                    sections.length
                ],
              )
            }
          }}
        >
          {sections.map((section, index) => {
            const Icon = icons[index]
            return (
              <button
                role="tab"
                tabIndex={section === tab ? 0 : -1}
                aria-selected={section === tab}
                key={section}
                onClick={() => setTab(section)}
              >
                <Icon />
                {t(section)}
              </button>
            )
          })}
        </div>
      </div>
      <div id="prefBody">
        <div id="prefBar" data-tauri-drag-region="deep">
          <h2>{t(tab)}</h2>
          <button id="prefClose" aria-label={t('Close settings')} onClick={dismiss}>
            <X />
          </button>
        </div>
        <div id="prefContent" role="tabpanel">
          {tab === 'General' && (
            <>
              <div className="prefRow">
                <div className="detail">
                  <b>{t('Language')}</b>
                  <p>
                    {t('System')} ·{' '}
                    <span lang={systemLanguage}>{languages[systemLanguage].nativeName}</span>
                  </p>
                </div>
                <Dropdown
                  aria-label={t('Language')}
                  value={settings.language}
                  onChange={(event) => general({ language: event.target.value })}
                >
                  <option value="system">{t('System')}</option>
                  {Object.entries(languages).map(([code, language]) => (
                    <option value={code} key={code} lang={code}>
                      {language.nativeName}
                    </option>
                  ))}
                </Dropdown>
              </div>
              <Updates />
            </>
          )}
          {tab === 'Libraries' && <Libraries roots={roots} root={root} />}
          {tab === 'Keyboard shortcuts' && <Keys />}
          {tab === 'AI integration' && <Integration />}
          {(scoped || tab === 'AI integration') && !roots.length && (
            <button className="primary" onClick={() => setTab('Libraries')}>
              {t('Add library')}
            </button>
          )}
          {scoped && scope && (
            <>
              <Dropdown
                aria-label={t('Library')}
                value={scope}
                onChange={(event) => setScope(event.target.value)}
              >
                {roots.map((path) => (
                  <option key={path} value={path}>
                    {name(path)}
                  </option>
                ))}
              </Dropdown>
              {tab === 'Themes' ? (
                <Themes root={scope} />
              ) : tab === 'MCP servers' ? (
                <Servers key={scope} root={scope} />
              ) : (
                <Fields key={scope + tab} root={scope} links={tab === 'Links'} />
              )}
            </>
          )}
        </div>
        <div id="prefFoot">{t('Settings are saved on this device.')}</div>
      </div>
    </>
  )
}
