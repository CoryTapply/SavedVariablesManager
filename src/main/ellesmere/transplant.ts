import {
  getEntry,
  getValue,
  keyLiteral,
  luaEqual,
  parseLuaDocument,
  type LuaEntry,
  type LuaTable,
  type LuaValue
} from './luaTable'

/**
 * Splices entries from a donor SavedVariables text into a base text without re-serializing
 * anything else, then re-parses the result and checks it before returning it.
 */

export interface TransplantOp {
  /** Path of the entry in the base document, ending in its normalized key. */
  path: string[]
  /** The donor's entry to put at `path` (replacing or adding it), or undefined to remove whatever
   * the base has there. */
  donor: LuaEntry | undefined
}

interface Edit {
  start: number
  end: number
  text: string
}

function eolOf(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

function entrySource(text: string, entry: LuaEntry, key: string): string {
  const valueText = text.slice(entry.value.start, entry.value.end)
  if (entry.explicitKey && entry.key === key) return text.slice(entry.start, entry.value.start) + valueText
  return `${keyLiteral(key)} = ${valueText}`
}

/** Text to put just before table `t`'s closing brace so that `entries` become its last entries. */
function insertionFor(text: string, t: LuaTable, entries: string[], eol: string): Edit {
  const close = t.end - 1
  let i = close - 1
  while (i > t.start && /\s/.test(text[i]!)) i--
  const needsComma = t.entries.length > 0 && text[i] !== ',' && text[i] !== ';'
  const atLineStart = text[close - 1] === '\n'
  const body = entries.map((e) => `${e},${eol}`).join('')
  return { start: close, end: close, text: `${needsComma ? ',' : ''}${atLineStart ? '' : eol}${body}` }
}

/** The whole entry - key, value, its separator and the line break after it. */
function removalFor(text: string, entry: LuaEntry): Edit {
  let end = entry.value.end
  while (text[end] === ' ' || text[end] === '\t') end++
  if (text[end] === ',' || text[end] === ';') end++
  if (text[end] === '\r' && text[end + 1] === '\n') end += 2
  else if (text[end] === '\n') end++
  return { start: entry.start, end, text: '' }
}

function describePath(path: string[]): string {
  return path.map((k) => k.slice(2)).join('.')
}

/** Every op's path must now hold exactly the donor's value (or nothing), and everything else must
 * still be exactly what the base had, apart from tables created to hold added entries. */
function verify(result: LuaTable, base: LuaTable, ops: TransplantOp[]): void {
  for (const op of ops) {
    const got = getEntry(result, op.path)
    if (op.donor ? !got || !luaEqual(got.value, op.donor.value) : got) {
      throw new Error(`Verification failed: ${describePath(op.path)} did not come out as expected`)
    }
  }
  const compare = (r: LuaValue, b: LuaValue | undefined, remaining: string[][], where: string[]): void => {
    if (remaining.length === 0) {
      if (!b || !luaEqual(r, b)) throw new Error(`Verification failed: ${describePath(where) || 'the file'} changed unexpectedly`)
      return
    }
    if (r.kind !== 'table') throw new Error(`Verification failed: ${describePath(where)} is not a table`)
    const bTable = b?.kind === 'table' ? b : undefined
    if (b && !bTable) throw new Error(`Verification failed: ${describePath(where)} changed type`)
    const keys = new Set([...r.byKey.keys(), ...(bTable?.byKey.keys() ?? [])])
    for (const key of keys) {
      const below = remaining.filter((p) => p[0] === key)
      if (below.some((p) => p.length === 1)) continue
      const rEntry = r.byKey.get(key)
      if (!rEntry) throw new Error(`Verification failed: ${describePath([...where, key])} went missing`)
      compare(rEntry.value, bTable?.byKey.get(key)?.value, below.map((p) => p.slice(1)), [...where, key])
    }
  }
  compare(result, base, ops.map((op) => op.path), [])
}

/**
 * Applies `ops` to `baseText` (whose root table is `baseRoot`, found under global `rootName`).
 * Paths must not nest inside one another. Returns the new text, already verified.
 */
export function transplant(
  baseText: string,
  baseRoot: LuaTable,
  donorText: string,
  ops: TransplantOp[],
  rootName: string
): string {
  const eol = eolOf(baseText)
  const donorEol = eolOf(donorText)
  const adapt = (s: string) => (donorEol === eol ? s : s.replace(/\r?\n/g, eol))
  const edits: Edit[] = []

  // Additions under the same parent are handled together so a missing parent is created once;
  // then grouped by the table they physically go into, so each insertion point gets one edit.
  const additionsByParent = new Map<string, { parent: string[]; entries: string[] }>()
  for (const op of ops) {
    const existing = getEntry(baseRoot, op.path)
    if (existing && !existing.explicitKey) {
      throw new Error(`Can't change ${describePath(op.path)}: it is a positional list entry`)
    }
    if (!op.donor) {
      if (existing) edits.push(removalFor(baseText, existing))
      continue
    }
    if (existing) {
      edits.push({
        start: existing.value.start,
        end: existing.value.end,
        text: adapt(donorText.slice(op.donor.value.start, op.donor.value.end))
      })
      continue
    }
    const parent = op.path.slice(0, -1)
    const id = JSON.stringify(parent)
    const group = additionsByParent.get(id) ?? { parent, entries: [] }
    group.entries.push(adapt(entrySource(donorText, op.donor, op.path[op.path.length - 1]!)))
    additionsByParent.set(id, group)
  }

  const insertsByTable = new Map<LuaTable, string[]>()
  for (const { parent, entries: added } of additionsByParent.values()) {
    // Deepest existing table along the path; any missing levels are created around the entries.
    let depth = 0
    let holder: LuaTable = baseRoot
    while (depth < parent.length) {
      const next = getValue(holder, [parent[depth]!])
      if (!next) break
      if (next.kind !== 'table') {
        throw new Error(`The file has a non-table value where ${describePath(parent)} should be`)
      }
      holder = next
      depth++
    }
    let entries = added
    for (let level = parent.length - 1; level >= depth; level--) {
      const inner = entries.map((e) => `${e},${eol}`).join('')
      entries = [`${keyLiteral(parent[level]!)} = {${eol}${inner}}`]
    }
    insertsByTable.set(holder, [...(insertsByTable.get(holder) ?? []), ...entries])
  }
  for (const [table, entries] of insertsByTable) edits.push(insertionFor(baseText, table, entries, eol))

  edits.sort((a, b) => b.start - a.start)
  let text = baseText
  for (const edit of edits) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end)

  const resultRoot = parseLuaDocument(text).globals.get(rootName)
  if (!resultRoot || resultRoot.kind !== 'table') throw new Error('Verification failed: the result has no root table')
  verify(resultRoot, baseRoot, ops)
  return text
}
