import { withBody } from './noteText'
import { describe, it, expect } from 'vitest'
import {
  branchRenames,
  branches,
  canonicalTag,
  copyPaths,
  renamedPath,
  renamedTag,
  renameTags,
  tagChoices,
  tagMergeDestination,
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
import {
  anchorRange,
  attachmentLink,
  displayLabel,
  folderReferences,
  headings,
  linkLabel,
  links,
  references,
  resolve,
  retargetWikilink,
  rewrite,
  shortest,
  webLink,
} from './links'
import { scan, replace } from './matches'

describe('file path previews', () => {
  it('keeps the leading backslashes of a Windows network share', () => {
    expect(copyPaths(String.raw`\\?\UNC\server\My Notes`, 'Work/Plan.md', true)).toEqual({
      relative: 'Work\\Plan.md',
      absolute: String.raw`\\server\My Notes\Work\Plan.md`,
    })
  })

  it('uses a single separator for libraries at the filesystem root', () => {
    expect(copyPaths('\\\\?\\C:\\', 'Plan.md', true).absolute).toBe('C:\\Plan.md')
    expect(copyPaths('/', 'Work/Plan.md', false)).toEqual({
      relative: 'Work/Plan.md',
      absolute: '/Work/Plan.md',
    })
  })
})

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
    expect(searchNotes(notes, '#MyLibrary/Collections/', [])).toEqual([])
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
  it('preserves internal spaces and uses the casing of existing folders and tags', () => {
    expect(key('#Café')).toBe(key('cafe\u0301'))
    const note = parseNote(
      'Sales & Marketing/Plan.md',
      '---\ntags: [sales & marketing/Knowledge Base, Sales & Marketing]\n---\n',
    )
    const tree = branches([note], ['Sales & Marketing', 'Empty'])
    expect(note.tags).toEqual(['Sales & Marketing', 'sales & marketing/Knowledge Base'])
    expect(tree.get('sales & marketing')?.directNotes).toEqual([note.path])
    expect(tree.get('sales & marketing/knowledge base')?.path).toBe('Sales & Marketing/Knowledge Base')
    expect(tree.get('empty')?.notes).toEqual([])
    expect(canonicalTag(tree, ' #sales & MARKETING / knowledge base / Test  case ')).toBe(
      'Sales & Marketing/Knowledge Base/Test  case',
    )
    expect(canonicalTag(tree, 'Sales&Marketing/Some Tag')).toBe('Sales&Marketing/Some Tag')
    expect(canonicalTag(tree, 'My Topic')).toBe('My Topic')
    expect(canonicalTag(tree, '/Invalid')).toBe('/Invalid')
  })
  it('keeps compact names separate even without a matching folder', () => {
    const note = parseNote('Team Work/A.md', '---\ntags: [Team Work/KB, TeamWork/KB]\n---\n')
    for (const folders of [['Team Work'], ['TeamWork', 'Team Work']]) {
      const tree = branches([note], folders)
      expect(tree.get('team work/kb')?.directNotes).toEqual([note.path])
      expect(tree.get('teamwork/kb')?.directNotes).toEqual([note.path])
      expect(tree.get('teamwork')?.directNotes).toEqual([])
    }
    expect(renameTags(note, [{ from: 'Team Work', to: 'New Team' }])).toBe(
      '---\ntags: [New Team/KB, TeamWork/KB]\n---\n',
    )
    expect(renameTags(note, [{ from: 'TeamWork', to: 'New' }])).toBe(
      '---\ntags: [Team Work/KB, New/KB]\n---\n',
    )
  })
  it('offers assigned folders and tags as prefixes alongside unassigned choices', () => {
    const note = parseNote(
      'Team Work/Plan.md',
      '---\ntags: [Project Ideas, Project Ideas/Next Steps]\n---\n',
    )
    const tree = branches([note], ['Team Work', 'TeamWork'])
    const existing = ['#project ideas', 'New Topic']
    expect(tagChoices(tree, existing, note.folder, '')).toEqual([
      { value: 'Team Work/', folder: true },
      { value: 'TeamWork', folder: true },
      { value: 'Project Ideas/', folder: false },
      { value: 'Project Ideas/Next Steps', folder: false },
      { value: 'New Topic/', folder: false },
    ])
    expect(tagChoices(tree, existing, note.folder, 'project ideas/')).toEqual([
      { value: 'Project Ideas/Next Steps', folder: false },
    ])
  })
  it('uses the most specific changed branch for every affected path', () => {
    const renames = branchRenames('Work/Research/Docs/Guides', 'Work/R&D/Docs/KB')
    expect(renames).toEqual([
      { from: 'Work/Research/Docs/Guides', to: 'Work/R&D/Docs/KB' },
      { from: 'Work/Research', to: 'Work/R&D' },
    ])
    expect(renamedPath('Work/Research/Docs/Guides/Sub/A.md', renames)).toBe('Work/R&D/Docs/KB/Sub/A.md')
    expect(renamedPath('Work/Research/Plan.md', renames)).toBe('Work/R&D/Plan.md')
    expect(renamedPath('Work/Researcher/Plan.md', renames)).toBe('Work/Researcher/Plan.md')
    expect(renamedTag('#work/research/Docs/Guides/Test', renames)).toBe('#Work/R&D/Docs/KB/Test')
    expect(renamedTag('Work/Research/Archive', renames)).toBe('Work/R&D/Archive')
    expect(renamedTag('Work/Research', renames)).toBe('Work/R&D')
    expect(branchRenames('Work/Research', 'Team/Research')).toEqual([{ from: 'Work', to: 'Team' }])
  })
  it('moves just the selected branch when adding or removing levels', () => {
    expect(branchRenames('A/B', 'X/Y/Z')).toEqual([{ from: 'A/B', to: 'X/Y/Z' }])
    expect(branchRenames('A/B', 'X')).toEqual([{ from: 'A/B', to: 'X' }])
    const note = parseNote('Index.md', '---\ntags: [A, A/B/C, A/D]\n---\n')
    expect(renameTags(note, branchRenames('A/B', 'X/Y/Z'))).toContain('tags: [A, X/Y/Z/C, A/D]')
  })
  it('detects merges with siblings moving under a renamed parent and preserves existing names', () => {
    const note = parseNote('Index.md', '---\ntags: [A/Docs/Guides, A/Docs/KB, A/Lab, Team/Plans]\n---\n')
    const tree = branches([note], [])
    expect(tagMergeDestination(tree, 'A/Docs/Guides', 'X/Docs/kb')).toBe('X/Docs/KB')
    expect(tagMergeDestination(tree, 'a/Docs/Guides', 'a/Docs/kb')).toBe('a/Docs/KB')
    expect(tagMergeDestination(tree, 'A/Docs/Guides', 'X/lab/Notes')).toBe('X/Lab/Notes')
    expect(tagMergeDestination(tree, 'A/Docs/Guides', 'team/New/Notes')).toBe('Team/New/Notes')
    expect(tagMergeDestination(tree, 'A/Docs/Guides', 'A/DOCS/GUIDES')).toBeUndefined()
    expect(tagMergeDestination(tree, 'A/Docs/Guides', 'Team/New')).toBeUndefined()
    expect(tagMergeDestination(tree, 'A/Docs/Guides', 'team/plans')).toBe('Team/Plans')
  })
  it('renames the matching tag prefix and preserves suffixes, hashes, comments and body', () => {
    const folder = 'Sales & Marketing/Knowledge Base'
    const note = parseNote(
      'Index.md',
      [
        '\uFEFF---',
        'tags:',
        '  - "#Sales & Marketing/Knowledge Base/Test/Deeper" # retain',
        '  - Sales & Marketing/Knowledge Base',
        '  - Sales & Marketing/Knowledge Base2/Test',
        'aliases: [one, two]',
        '---',
        'Sales & Marketing/Knowledge Base/Test',
      ].join('\r\n'),
    )
    const text = renameTags(note, [{ from: folder, to: 'Sales & Marketing/KB' }])
    const updated = parseNote(note.path, text)
    expect(updated.manual).toEqual([
      '#Sales & Marketing/KB/Test/Deeper',
      'Sales & Marketing/KB',
      'Sales & Marketing/Knowledge Base2/Test',
    ])
    expect(text).toBe(note.text.replace(/Knowledge Base(?=\/Test\/Deeper|\r)/g, 'KB'))
    expect(updated.aliases).toEqual(note.aliases)
    expect(updated.body).toBe(note.body)
    expect(text).toContain('# retain\r\n')
    expect(text.startsWith('\uFEFF---\r\n')).toBe(true)
  })
  it('merges matching tags and children without touching unrelated values in a flow sequence', () => {
    const note = parseNote(
      'A.md',
      '---\ntags: [Old, New, "#New/Sub", Old/sub, Oldish, Keep, Keep, OLD] # list\n---\nOld',
    )
    expect(renameTags(note, [{ from: 'Old', to: 'New' }])).toBe(
      '---\ntags: [New, "#New/Sub", Oldish, Keep, Keep] # list\n---\nOld',
    )
  })
  it('merges a block sequence in place and preserves the rest of the front matter', () => {
    const note = parseNote(
      'A.md',
      '\uFEFF---\r\ntags:\r\n  - R&D # keep\r\n  - Research\r\n  - Research/KB\r\n  - R&D/KB\r\naliases: [Research]\r\n---\r\nResearch',
    )
    expect(renameTags(note, [{ from: 'Research', to: 'R&D' }])).toBe(
      '\uFEFF---\r\ntags:\r\n  - R&D # keep\r\n  - R&D/KB\r\naliases: [Research]\r\n---\r\nResearch',
    )
  })
  it('retains comments attached to a removed duplicate', () => {
    const note = parseNote(
      'A.md',
      '---\ntags:\n  - Old\n  # context\n  - New # reference\n  - Other\n---\nText',
    )
    const text = renameTags(note, [{ from: 'Old', to: 'New' }])
    expect(parseNote(note.path, text).manual).toEqual(['New', 'Other'])
    expect(text).toContain('# context')
    expect(text).toContain('# reference')
  })
  it('keeps a single YAML tag scalar and quotes ambiguous new names', () => {
    const note = parseNote('A.md', '---\ntags: Team Work # keep\n---\nText')
    expect(renameTags(note, [{ from: 'Team Work', to: 'true' }])).toBe(
      '---\ntags: "true" # keep\n---\nText',
    )
    expect(renameTags(note, [{ from: 'Team Work', to: 'Team Work' }])).toBe(note.text)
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
  it('uses short attachment names only when they point to the pasted file', () => {
    const path = 'Attachments/Photo.png'
    expect(attachmentLink(path, 'Notes/A.md', [path], '', true)).toBe('![[Photo.png]]')
    for (const other of ['Attachments/Old/photo.png', 'Photo.png.md', 'Notes/Photo.png.md'])
      expect(attachmentLink(path, 'Notes/A.md', [path, other], '', true)).toBe(
        '![[Attachments/Photo.png]]',
      )
  })
  it('links existing attachments with Wikilink delimiters in their names', () => {
    const source = 'Notes/A.md'
    for (const path of ['Attachments/Trip/Plan #1.pdf', 'Attachments/Map [2].png']) {
      const embed = path.endsWith('.png')
      const markup = attachmentLink(path, source, [path], 'Trip [1]', embed)
      const [link] = links(markup)
      expect(link.embed).toBe(embed)
      expect(displayLabel(link.label)).toBe('Trip [1]')
      expect(resolve(link, source, [path])).toBe(path)
    }
  })
  it('keeps selected text literal in pasted links, including numeric image descriptions', () => {
    const selected = 'Results [1] | `x`\n&#93;'
    const url = 'https://example.org/guide'
    expect(webLink(url, 'Help')).toBe('[Help](https://example.org/guide)')
    for (const markup of [webLink(url, selected), '[[Guide.pdf|' + linkLabel(selected) + ']]']) {
      const [link] = links(markup)
      expect(link.raw).toBe(markup)
      expect(displayLabel(link.label)).toBe(selected)
    }
    const numeric = linkLabel('300', true)
    expect(Number(numeric)).toBeNaN()
    expect(displayLabel(numeric)).toBe('300')
  })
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
  it('finds only references crossing into the selected physical folder and its descendants', () => {
    const sibling = parseNote('Work/Plans old/List.md', '[Map](../Plans/Archive/Site%20map.md)')
    const tagged = parseNote(
      'Index.md',
      '---\ntags: [Work/Plans]\n---\n![[Site map#Legend]] [[Work/Plans/Guide|Intro]]',
    )
    const notes = [
      parseNote('Work/Plans/Guide.md', '[[Site map]]'),
      parseNote('Work/Plans/Archive/Site map.md', '[[Work/Plans/Guide]]'),
      parseNote('Work/Plans old/Guide.md', ''),
      parseNote('Other.md', '[[Guide]] [[Work/Plans old/Guide]] `[[Site map]]`'),
      sibling,
      tagged,
    ]
    const files = notes.map((note) => note.path)
    expect(folderReferences('Work/Plans', notes, files)).toEqual([sibling, tagged])
  })
  it('finishes a typed Wikilink exactly once when accepting the suggested title', () => {
    const [link] = links('[[Workshop]]')
    const partial = { ...link, raw: '[[Workshop' }
    for (const closing of ['', ']]']) {
      const note = parseNote('Work/Plan.md', 'See [[Workshop' + closing + ' today.')
      expect(retargetWikilink(note, partial, 4, 'Work/Workshop.md', [note.path])).toBe(
        'See [[Workshop]] today.',
      )
    }
  })
  it('retargets a Wikilink in a preview block without changing front matter or line endings', () => {
    const prefix = '---\r\ntags: [Work]\r\n---\r\n'
    const block = 'See [[draft#^item|here]]'
    const note = parseNote('Work/Plan.md', prefix + '## Topic\r\n\r\n' + block)
    const offset = '## Topic\n\n'.length
    const [link] = links(block)
    expect(retargetWikilink(note, link, offset, 'Work/Draft.md', [note.path])).toBe(
      prefix + '## Topic\r\n\r\nSee [[Draft#^item|here]]',
    )
    expect(retargetWikilink(note, link, 0, 'Work/Draft.md', [note.path])).toBeUndefined()
  })
  it('keeps Markdown labels and Wikilink anchors across a rename', () => {
    const note = parseNote('Work/Plan.md', '[[Brief#Budget|agreed]] [See](Brief.md#details) `[[Brief]]`')
    const files = [note.path, 'Work/Brief.md', 'Other/New.md']
    expect(rewrite(note, files, new Map([['Work/Brief.md', 'Work/New.md']]))).toBe(
      '[[Work/New#Budget|agreed]] [See](New.md#details) `[[Brief]]`',
    )
    expect(shortest('Work/New.md', ['Work/New.md', 'Other/New.md'])).toBe('Work/New')
  })
  it('renames attachment targets without touching labels, sizes, anchors, code or front matter', () => {
    const original = 'attachments/Maps/Old map.pdf'
    const renamed = 'attachments/Maps/New (2).pdf'
    const prefix = '\uFEFF---\r\nsource: "[[Old map.pdf]]"\r\n---\r\n'
    const examples = '\r\n`[[Old map.pdf]]`\r\n```\r\n![[Old map.pdf]]\r\n```'
    const note = parseNote(
      'Work/Plan.md',
      prefix +
        '![[Old map.pdf|320]] [[Maps/Old map.pdf#page=3|Route]] [[attachments/Maps/Old map.pdf]]\r\n' +
        '[Guide](../attachments/Maps/Old%20map.pdf#page=2) ![Map](</attachments/Maps/Old map.pdf>)' +
        examples,
    )
    const text = rewrite(note, [note.path, original], new Map([[original, renamed]]))
    expect(text).toBe(
      prefix +
        '![[New (2).pdf|320]] [[Maps/New (2).pdf#page=3|Route]] [[attachments/Maps/New (2).pdf]]\r\n' +
        '[Guide](../attachments/Maps/New%20%282%29.pdf#page=2) ![Map](</attachments/Maps/New%20%282%29.pdf>)' +
        examples,
    )
    const body = parseNote(note.path, text).body
    expect(links(body).map((link) => resolve(link, note.path, [note.path, renamed]))).toEqual(
      Array(5).fill(renamed),
    )
  })
  it('qualifies both attachment names when a rename would make short links ambiguous', () => {
    const note = parseNote('Plan.md', '[[Old.md|Report]] [[New.md]]')
    const original = 'Attachments/Maps/Old.md'
    const other = 'Attachments/Archive/New.md'
    const renamed = 'Attachments/Maps/New.md'
    const text = rewrite(note, [note.path, original, other], new Map([[original, renamed]]))
    expect(text).toBe('[[Attachments/Maps/New.md|Report]] [[Attachments/Archive/New.md]]')
  })
  it('updates attachment spelling on a case-only rename and ignores ambiguous sources', () => {
    const note = parseNote('Plan.md', '[[Map.png]] [[Maps/map.png]] [Map](Attachments/Maps/map.png)')
    const original = 'Attachments/Maps/map.png'
    const files = [note.path, original, 'Attachments/Archive/Map.png']
    const text = rewrite(note, files, new Map([[original, 'Attachments/Maps/MAP.png']]))
    expect(text).toBe('[[Map.png]] [[Maps/MAP.png]] [Map](Attachments/Maps/MAP.png)')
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
