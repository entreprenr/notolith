import { withBody } from './noteText'
import { describe, it, expect } from 'vitest'
import {
  branches,
  folderTag,
  key,
  metadata,
  orderedProperties,
  parseNote,
  searchNotes,
  recent,
  serverAddress,
  validPath,
  webAddress,
} from './model'
import { anchorRange, headings, links, references, resolve, rewrite, shortest } from './links'
import { scan, replace } from './matches'

describe('discovery and metadata', () => {
  it('orders configured and pending properties ahead of unlisted fields without changing the note', () => {
    const note = parseNote('A.md', '---\nExtra: [one, two]\nSource: Book\nDate: 2025\n---\n')
    const order = ['Author', 'Source', 'Publisher']
    expect(orderedProperties(note, order)).toEqual(['Source', 'Extra', 'Date'])
    expect(orderedProperties(note, order, 'Author')).toEqual(['Author', 'Source', 'Extra', 'Date'])
    expect(orderedProperties(note, order, 'Source')).toEqual(['Source', 'Extra', 'Date'])
    expect(Object.keys(note.properties)).toEqual(['Extra', 'Source', 'Date'])
  })
  it('puts folder and tag matches after titles and content, even for indexed YAML tags', () => {
    const folder = parseNote('Collections/Books/A.md', 'Reading')
    const tagged = parseNote('B.md', '---\ntags: [Collections, Collections/Art]\n---\nMuseums')
    const content = parseNote('C.md', 'Browse collections')
    const title = parseNote('Collections/Collections.md', 'All collections')
    const notes = [folder, tagged, content, title]
    for (const query of ['Collect', 'collections']) {
      expect(searchNotes(notes, query, [tagged.path])).toEqual([title, content, folder, tagged])
    }
    expect(searchNotes(notes, 'Collect', [], 'filenames')).toEqual([title])
    expect(searchNotes(notes, 'Collect', [], 'contents')).toEqual([tagged, content, title])
  })
  it('prioritizes a slash-terminated branch, including its descendants and direct notes', () => {
    const reference = parseNote('A.md', 'See Collections/Books')
    const direct = parseNote('Collections/B.md', '')
    const nested = parseNote('My Library/Collections/Books/C.md', '')
    const tagged = parseNote('D.md', '---\ntags: [Work/Collections/Art]\n---\n')
    const other = parseNote('OtherCollections/E.md', '')
    const notes = [reference, direct, nested, tagged, other]
    expect(searchNotes(notes, 'Collections/', [reference.path])).toEqual([
      direct,
      nested,
      tagged,
      reference,
    ])
    expect(searchNotes(notes, 'my library/collections/', [])).toEqual([nested])
    expect(searchNotes(notes, '#MyLibrary/Collections/', [])).toEqual([nested])
    expect(searchNotes(notes, '#work/collections/', [])).toEqual([tagged])
  })
  it('ranks exact titles, title prefixes, other title matches and content in that order', () => {
    const agenda = parseNote('Agenda.md', 'Review the plan')
    const businessPlan = parseNote('Business Plan.md', 'Our plan')
    const plan = parseNote('Work/Plan.md', 'Next steps')
    const planning = parseNote('Work/Planning.md', 'Schedule')
    const matches = [agenda, businessPlan, planning, plan]
    const indexed = [agenda.path, businessPlan.path]
    expect(searchNotes(matches, 'plan', indexed)).toEqual([plan, planning, businessPlan, agenda])
  })
  it('keeps title matches ahead of content matches when the search index responds', () => {
    const recipe = parseNote('Recipes/Roasted potatoes.md', 'Ingredients')
    const menu = parseNote('Menu.md', 'Serve roasted potatoes')
    const matches = [menu, recipe]
    expect(searchNotes(matches, 'roasted', [])).toEqual([recipe, menu])
    expect(searchNotes(matches, 'roasted', [menu.path])).toEqual([recipe, menu])
  })
  it('derives a full path without changing folder spelling', () => {
    expect(folderTag('Product   Design/Q2 reviews/client')).toBe('ProductDesign/Q2reviews/client')
    expect(key('#Café')).toBe(key('cafe\u0301'))
    const note = parseNote(
      'Team Work/Plan.md',
      '---\ntags: [Extra, TeamWork, TeamWork/Alpha]\n---\nplain',
    )
    const tree = branches([note], ['Team Work', 'Empty'])
    expect(tree.tagsFor(note)).toEqual(['Team Work', 'Extra', 'TeamWork/Alpha'])
    expect(note.manual).toEqual(['Extra', 'TeamWork', 'TeamWork/Alpha'])
    expect(tree.get('team work')?.directNotes).toEqual([note.path])
    expect(tree.get('team work/alpha')?.tag).toBe('TeamWork/Alpha')
    expect(tree.get('empty')?.notes).toEqual([])
  })
  it('resolves compact tags to exact siblings at each depth, independently of scan order', () => {
    const spaced = parseNote('Sales & Marketing/Plan.md', '---\ntags: [Sales&Marketing/KB]\n---\n')
    const compact = parseNote('Sales&Marketing/Other.md', '')
    const folders = ['Sales & Marketing', 'Sales&Marketing', 'Sales & Marketing/KB']
    for (const order of [folders, [...folders].reverse()]) {
      const tree = branches([spaced, compact], order)
      expect(tree.get('sales & marketing')?.directNotes).toEqual([spaced.path])
      expect(tree.get('sales & marketing/kb')?.notes).toEqual([])
      expect(tree.get('sales&marketing')?.directNotes).toEqual([compact.path])
      expect(tree.get('sales&marketing/kb')?.directNotes).toEqual([spaced.path])
      expect(tree.renameTags(spaced, 'Sales & Marketing', 'New')).toBe(spaced.text)
      expect(tree.renameTags(spaced, 'Sales&Marketing', 'New')).toContain('New/KB')
    }
    const nested = branches([], ['X', 'X/Team Work', 'X/TeamWork'])
    expect(nested.pathForTag('X/TeamWork/KB')).toBe('X/TeamWork/KB')
  })
  it('keeps existing literal tags separate when both folder spellings exist', () => {
    const note = parseNote('A.md', '---\ntags: [Team Work/KB, TeamWork/KB]\n---\n')
    const tree = branches([note], ['Team Work', 'TeamWork'])
    expect(tree.get('team work/kb')?.tag).toBe('Team Work/KB')
    expect(tree.renameTags(note, 'Team Work/KB', 'New')).toBe('---\ntags: [New, TeamWork/KB]\n---\n')
  })
  it('compacts newly entered tags under a folder and keeps standalone tags literal', () => {
    const tree = branches([], ['Sales & Marketing', 'Sales & Marketing/Knowledge Base'])
    expect(tree.canonicalTag(' #sales & marketing / Knowledge Base / Test case ')).toBe(
      'Sales&Marketing/KnowledgeBase/Testcase',
    )
    expect(tree.canonicalTag('Sales&Marketing/knowledgebase/Some Tag')).toBe(
      'Sales&Marketing/KnowledgeBase/SomeTag',
    )
    expect(tree.canonicalTag('My Topic')).toBe('My Topic')
    expect(tree.canonicalTag('/Invalid')).toBe('/Invalid')
  })
  it('renames the matching tag prefix and preserves suffixes, hashes, comments and body', () => {
    const folder = 'Sales & Marketing/Knowledge Base'
    const note = parseNote(
      'Index.md',
      [
        '\uFEFF---',
        'tags:',
        '  - "#Sales&Marketing/KnowledgeBase/Test/Deeper" # retain',
        '  - Sales&Marketing/KnowledgeBase',
        '  - Sales&Marketing/KnowledgeBase2/Test',
        'aliases: [one, two]',
        '---',
        'Sales&Marketing/KnowledgeBase/Test',
      ].join('\r\n'),
    )
    const tree = branches([note], ['Sales & Marketing', folder])
    const text = tree.renameTags(note, folder, 'Sales&Marketing/KB')
    const updated = parseNote(note.path, text)
    expect(updated.manual).toEqual([
      '#Sales&Marketing/KB/Test/Deeper',
      'Sales&Marketing/KB',
      'Sales&Marketing/KnowledgeBase2/Test',
    ])
    expect(text).toBe(note.text.replace(/KnowledgeBase(?=\/Test\/Deeper|\r)/g, 'KB'))
    expect(updated.aliases).toEqual(note.aliases)
    expect(updated.body).toBe(note.body)
    expect(text).toContain('# retain\r\n')
    expect(text.startsWith('\uFEFF---\r\n')).toBe(true)
  })
  it('keeps a single YAML tag scalar and quotes ambiguous new names', () => {
    const note = parseNote('A.md', '---\ntags: TeamWork # keep\n---\nText')
    const tree = branches([note], ['Team Work'])
    expect(tree.renameTags(note, 'Team Work', 'true')).toBe('---\ntags: "true" # keep\n---\nText')
    expect(tree.renameTags(note, 'Team Work', 'TeamWork')).toBe(note.text)
  })
  it('lists exact folder and tag matches while counting each descendant note once', () => {
    const nested = parseNote('Projects/Alpha/Plan.md', '---\ntags: [Projects/Beta]\n---\n')
    const tagged = parseNote('Index.md', '---\ntags: [projects/Alpha, Projects]\n---\n')
    const tree = branches([nested, tagged], ['Projects', 'Projects/Alpha'])
    expect(tree.get('projects')?.notes).toEqual([nested.path, tagged.path])
    expect(tree.get('projects')?.directNotes).toEqual([tagged.path])
    expect(tree.get('projects/alpha')?.directNotes).toEqual([nested.path, tagged.path])
    expect(tree.get('projects/beta')?.directNotes).toEqual([nested.path])
  })
  it('preserves the BOM, comments, typed lists, spelling, manual order and Markdown', () => {
    const text =
      '\uFEFF---\r\n# retain me\r\ntags: [Test, TeamWork]\r\nList: [true, 3]\r\n---\r\n# Heading\r\n\tExample\r\n'
    const changed = metadata(text, 'Author', '2026-12-01')
    expect(changed).toContain('---\r\n\r\n# Heading')
    expect(changed).toContain('# retain me\r\n')
    expect(changed).toContain('Author: "2026-12-01"')
    expect(parseNote('Team Work/A.md', changed).manual).toEqual(['Test', 'TeamWork'])
    expect(parseNote('Team Work/A.md', changed).body).toBe('# Heading\r\n\tExample\r\n')
    expect(changed).toContain('List: [ true, 3 ]')
    expect(changed.startsWith('\uFEFF---\r\n')).toBe(true)
  })
  it.each(['\n', '\r\n'])(
    'hides one separator and preserves the rest of the body with %j',
    (newline) => {
      const header = ['---', 'Author: Maya', '...', ''].join(newline)
      for (const separator of ['', newline, '  ' + newline, newline + newline]) {
        const text = header + separator + 'First line'
        const note = parseNote('A.md', text)
        expect(note.prefix + note.body).toBe(text)
        expect(note.body).toBe((separator === newline + newline ? newline : '') + 'First line')
        const saved = metadata(text, 'Author', 'Lee')
        expect(saved).toBe(['---', 'Author: "Lee"', '---', '', note.body].join(newline))
        expect(metadata(saved, 'Author', 'Lee')).toBe(saved)
        expect(metadata(saved, 'Author', null)).toBe(note.body)
      }
    },
  )
  it('keeps leading blank lines typed into legacy notes and separates an empty header from new text', () => {
    const header = '---\nAuthor: Maya\n---'
    for (const ending of ['', '\n', '\n\n']) {
      for (const body of ['First', '\nFirst', '\n\nFirst']) {
        expect(parseNote('A.md', withBody(header + ending, body)).body).toBe(body)
      }
    }
    expect(metadata('', 'tags', ['New'])).toMatch(/---\n\n$/)
    expect(metadata(metadata('\nFirst', 'Author', 'Lee'), 'Author', null)).toBe('\nFirst')
  })
  it('adds and removes the final field without serializing the folder', () => {
    const changed = metadata('Discuss the launch.', 'Author', 'true')
    expect(changed).toBe('---\nAuthor: "true"\n---\n\nDiscuss the launch.')
    expect(metadata(changed, 'Author', null)).toBe('Discuss the launch.')
    expect(() => metadata('---\ntags: [bad\n---\ntext', 'Source', 'a')).toThrow()
  })
  it('deduplicates and discards missing entries before limiting history', () => {
    const paths = Array.from({ length: 12 }, (_, i) => String(i))
    expect(recent(['missing', '2', '2', ...paths], paths)).toEqual([
      '2',
      '0',
      '1',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ])
  })
  it('rejects notes inside dot folders and allows dot-prefixed filenames', () => {
    expect(validPath('.obsidian/A.md')).toBe(false)
    expect(validPath('Work/.cache/Sub/A.md')).toBe(false)
    expect(validPath('Work.v2/.draft.md')).toBe(true)
  })
  it('rejects unsafe paths and credentials', () => {
    for (const path of ['..', '/Test', 'Attachments/x.md', 'C:\\data', 'a/./b', '../bad', 'a//b'])
      expect(validPath(path)).toBe(false)
    expect(webAddress('https://intranet/x?y=1#anchor')).toBe(true)
    for (const url of ['javascript:alert(1)', 'https://', 'http://user@host', '//example.org'])
      expect(webAddress(url)).toBe(false)
  })
  it('normalizes MCP addresses and limits local transports', () => {
    expect(serverAddress('https://EXAMPLE.org')).toBe('https://example.org/')
    expect(serverAddress('http://localhost:5000/mcp')).toBe('http://localhost:5000/mcp')
    expect(serverAddress('stdio:rates-local')).toBe('stdio:rates-local')
    for (const address of [
      'http://localhost.example',
      'https://example.org/#tool',
      'stdio:../file',
      'stdio:',
      'https://user@example.org',
    ])
      expect(serverAddress(address)).toBeUndefined()
  })
})
describe('links', () => {
  it('skips examples and ambiguous references, resolves attachments and deduplicates sources', () => {
    const source =
      '`[[Example]]`\n```md\n![[Map.png]]\n```\n![[Map.png|300]] [Plan](Attachments/Work/Map.png) [[Attachments/Work/Map.png]]'
    const files = ['Attachments/Work/Map.png', 'Attachments/Map/Map.png']
    expect(links(source).map((link) => resolve(link, 'A.md', files))).toEqual([
      undefined,
      files[0],
      files[0],
    ])
    expect(references(files[0], [parseNote('A.md', source)], files)).toHaveLength(1)
  })
  it('keeps Markdown labels and Wikilink anchors across a rename', () => {
    const note = parseNote('Work/Plan.md', '[[Brief#Budget|agreed]] [See](Brief.md#details) `[[Brief]]`')
    const files = [note.path, 'Work/Brief.md', 'Other/New.md']
    expect(rewrite(note, files, new Map([['Work/Brief.md', 'Work/New.md']]))).toBe(
      '[[Work/New#Budget|agreed]] [See](New.md#details) `[[Brief]]`',
    )
    expect(shortest('Work/New.md', ['Work/New.md', 'Other/New.md'])).toBe('Work/New')
  })
  it('identifies repeated headings by offset, nested anchors and blocks', () => {
    const body = '## First\n\n#### Second\n\nTask ^id\n\n## First\n\n```\n## Skip\n```'
    expect(headings(body).map((item) => item.text)).toEqual(['First', 'Second', 'First'])
    expect(anchorRange(body, ['First', 'Second'])?.from).toBe(body.indexOf('####'))
    expect(anchorRange(body, ['^id'])?.from).toBe(body.indexOf('Task'))
  })
})
describe('replacement snapshots', () => {
  const prefix = '---\ntags: [a]\n---\n'
  const notes = [{ path: 'A.md', prefix, body: 'A.a\naaa', before: prefix + 'A.a\naaa' }]
  it('treats regular search and replacement literally', () => {
    const [row] = scan({ query: 'a.', regex: false, notes })
    expect(replace(row, '$&', false).after).toBe(prefix + '$&a\naaa')
  })
  it('expands regex groups once, with Unicode and multiline anchors', () => {
    const [row] = scan({ query: '^(?<first>a)(a)', regex: true, notes })
    expect(replace(row, '$<first>-$2-$$-$&', true).after).toBe(prefix + 'A.a\na-a-$-aaa')
    expect(() => scan({ query: '(', regex: true, notes })).toThrow()
  })
  it('enumerates zero-width occurrences once', () => {
    const [row] = scan({ query: '(?=a)', regex: true, notes })
    expect(row.matches).toHaveLength(4)
    expect(replace(row, 'a', true).after).toBe(prefix + 'A.aa\naaaaaa')
  })
})
