/**
 * A position-preserving parser for WoW SavedVariables files (`Name = { ... }` table literals).
 *
 * Unlike a plain Lua-to-JSON parser, every table and value keeps its character span in the
 * original text, so a caller can splice one subtree from another file in without re-serializing
 * (and so subtly reformatting) everything else - see specCopy.ts.
 *
 * Text is expected to be decoded as `latin1`, which maps every byte to exactly one character and
 * back, so splicing and writing out with `latin1` again is byte-exact even when the file holds
 * invalid UTF-8 or raw control characters (EllesmereUI's `specOverrides` keys do).
 */

export interface LuaAtom {
  kind: 'atom'
  /** The literal exactly as written - `"text"`, `12.5`, `true` - compared verbatim. */
  raw: string
  start: number
  end: number
}

export interface LuaTable {
  kind: 'table'
  /** Index of `{`. */
  start: number
  /** Index just past `}`. */
  end: number
  entries: LuaEntry[]
  byKey: Map<string, LuaEntry>
}

export type LuaValue = LuaAtom | LuaTable

export interface LuaEntry {
  /** Normalized key: `s:<string>` for string/identifier keys, `n:<number>` for numeric and
   * positional ones, `o:<raw>` for anything else (booleans). */
  key: string
  /** Whether the entry was written with an explicit key (`[k] = v` / `k = v`), as opposed to a
   * bare positional value. */
  explicitKey: boolean
  /** Start of the entry - the key's `[` (or identifier), or the value for positional entries. */
  start: number
  value: LuaValue
}

export interface LuaDocument {
  text: string
  /** Top-level `Name = value` assignments, keyed by variable name. */
  globals: Map<string, LuaValue>
}

export class LuaParseError extends Error {
  constructor(message: string, readonly position: number) {
    super(`${message} (at character ${position})`)
  }
}

export function stringKey(name: string): string {
  return `s:${name}`
}

export function numberKey(n: number): string {
  return `n:${n}`
}

function isSpace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v'
}

function isIdentStart(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_'
}

function isIdentChar(c: string): boolean {
  return isIdentStart(c) || (c >= '0' && c <= '9')
}

const SIMPLE_ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  a: '\x07',
  b: '\b',
  f: '\f',
  v: '\v',
  '\\': '\\',
  '"': '"',
  "'": "'",
  '\n': '\n',
  '\r': '\n'
}

class Parser {
  pos = 0
  constructor(readonly text: string) {}

  fail(message: string): never {
    throw new LuaParseError(message, this.pos)
  }

  skipTrivia(): void {
    const t = this.text
    for (;;) {
      while (this.pos < t.length && isSpace(t[this.pos]!)) this.pos++
      if (t.startsWith('--', this.pos)) {
        this.pos += 2
        const level = this.longBracketLevel(this.pos)
        if (level >= 0) {
          this.skipLongBracket(level)
        } else {
          while (this.pos < t.length && t[this.pos] !== '\n') this.pos++
        }
        continue
      }
      return
    }
  }

  /** `[[`, `[=[`, ... at `at` -> the number of `=`; otherwise -1. */
  longBracketLevel(at: number): number {
    const t = this.text
    if (t[at] !== '[') return -1
    let i = at + 1
    while (t[i] === '=') i++
    return t[i] === '[' ? i - at - 1 : -1
  }

  skipLongBracket(level: number): void {
    const close = `]${'='.repeat(level)}]`
    const endAt = this.text.indexOf(close, this.pos + level + 2)
    if (endAt < 0) this.fail('Unterminated long bracket')
    this.pos = endAt + close.length
  }

  /** Reads a quoted string starting at `pos` and returns its decoded contents. */
  readQuoted(): string {
    const t = this.text
    const quote = t[this.pos]
    this.pos++
    let out = ''
    while (this.pos < t.length) {
      const c = t[this.pos]!
      if (c === quote) {
        this.pos++
        return out
      }
      if (c === '\\') {
        const n = t[this.pos + 1]
        if (n === undefined) break
        if (n in SIMPLE_ESCAPES) {
          out += SIMPLE_ESCAPES[n]
          this.pos += n === '\r' && t[this.pos + 2] === '\n' ? 3 : 2
        } else if (n >= '0' && n <= '9') {
          let digits = ''
          let i = this.pos + 1
          while (digits.length < 3 && t[i]! >= '0' && t[i]! <= '9') digits += t[i++]
          out += String.fromCharCode(Number(digits) & 0xff)
          this.pos = i
        } else if (n === 'x') {
          out += String.fromCharCode(parseInt(t.slice(this.pos + 2, this.pos + 4), 16))
          this.pos += 4
        } else if (n === 'z') {
          this.pos += 2
          while (this.pos < t.length && isSpace(t[this.pos]!)) this.pos++
        } else if (n === 'u' && t[this.pos + 2] === '{') {
          const close = t.indexOf('}', this.pos)
          out += String.fromCodePoint(parseInt(t.slice(this.pos + 3, close), 16))
          this.pos = close + 1
        } else {
          out += n
          this.pos += 2
        }
        continue
      }
      if (c === '\n') this.fail('Newline inside a quoted string')
      out += c
      this.pos++
    }
    this.fail('Unterminated string')
  }

  readLongString(): string {
    const level = this.longBracketLevel(this.pos)
    const bodyStart = this.pos + level + 2
    this.skipLongBracket(level)
    return this.text.slice(bodyStart, this.pos - level - 2)
  }

  readName(): string {
    const start = this.pos
    while (this.pos < this.text.length && isIdentChar(this.text[this.pos]!)) this.pos++
    return this.text.slice(start, this.pos)
  }

  /** Numbers, including negative, hex, exponent forms and the `inf`/`nan` spellings some
   * serializers emit. */
  readNumberLike(): void {
    const t = this.text
    if (t[this.pos] === '-' || t[this.pos] === '+') this.pos++
    while (this.pos < t.length) {
      const c = t[this.pos]!
      if (isIdentChar(c) || c === '.' || c === '#') {
        this.pos++
      } else if ((c === '-' || c === '+') && /[eEpP]/.test(t[this.pos - 1]!)) {
        this.pos++
      } else {
        break
      }
    }
  }

  parseValue(): LuaValue {
    this.skipTrivia()
    const t = this.text
    const start = this.pos
    const c = t[start]
    if (c === undefined) this.fail('Unexpected end of file')
    if (c === '{') return this.parseTable()
    if (c === '"' || c === "'") {
      this.readQuoted()
    } else if (c === '[' && this.longBracketLevel(start) >= 0) {
      this.readLongString()
    } else if (isIdentStart(c)) {
      this.readName()
    } else if (c === '-' || c === '+' || c === '.' || (c >= '0' && c <= '9')) {
      this.readNumberLike()
    } else {
      this.fail(`Unexpected character ${JSON.stringify(c)}`)
    }
    return { kind: 'atom', raw: t.slice(start, this.pos), start, end: this.pos }
  }

  parseTable(): LuaTable {
    const t = this.text
    const start = this.pos
    this.pos++ // {
    const entries: LuaEntry[] = []
    const byKey = new Map<string, LuaEntry>()
    let nextIndex = 1
    for (;;) {
      this.skipTrivia()
      const c = t[this.pos]
      if (c === undefined) this.fail('Unterminated table')
      if (c === '}') {
        this.pos++
        return { kind: 'table', start, end: this.pos, entries, byKey }
      }
      const entryStart = this.pos
      let key: string
      let explicitKey = true
      if (c === '[' && this.longBracketLevel(this.pos) < 0) {
        this.pos++
        const keyValue = this.parseValue()
        key = this.normalizeKey(keyValue)
        this.skipTrivia()
        if (t[this.pos] !== ']') this.fail('Expected ]')
        this.pos++
        this.expectEquals()
      } else if (isIdentStart(c) && this.isNameAssignment()) {
        key = stringKey(this.readName())
        this.expectEquals()
      } else {
        explicitKey = false
        key = numberKey(nextIndex++)
      }
      const value = this.parseValue()
      const entry: LuaEntry = { key, explicitKey, start: entryStart, value }
      entries.push(entry)
      byKey.set(key, entry)
      this.skipTrivia()
      if (t[this.pos] === ',' || t[this.pos] === ';') this.pos++
      else if (t[this.pos] !== '}') this.fail('Expected , or }')
    }
  }

  /** At an identifier: is it `name =` (a keyed entry) rather than a bare value like `true`? */
  isNameAssignment(): boolean {
    const save = this.pos
    this.readName()
    this.skipTrivia()
    const result = this.text[this.pos] === '=' && this.text[this.pos + 1] !== '='
    this.pos = save
    return result
  }

  expectEquals(): void {
    this.skipTrivia()
    if (this.text[this.pos] !== '=') this.fail('Expected =')
    this.pos++
  }

  normalizeKey(keyValue: LuaValue): string {
    if (keyValue.kind === 'table') this.fail('Table used as a key')
    const raw = keyValue.raw
    if (raw.startsWith('"') || raw.startsWith("'")) {
      const sub = new Parser(raw)
      return stringKey(sub.readQuoted())
    }
    if (raw.startsWith('[')) {
      const sub = new Parser(raw)
      return stringKey(sub.readLongString())
    }
    const n = Number(raw)
    if (raw !== '' && Number.isFinite(n)) return numberKey(n)
    return `o:${raw}`
  }

  parseDocument(): LuaDocument {
    const globals = new Map<string, LuaValue>()
    for (;;) {
      this.skipTrivia()
      if (this.pos >= this.text.length) return { text: this.text, globals }
      if (!isIdentStart(this.text[this.pos]!)) this.fail('Expected a variable name')
      const name = this.readName()
      this.expectEquals()
      globals.set(name, this.parseValue())
      this.skipTrivia()
      if (this.text[this.pos] === ';') this.pos++
    }
  }
}

export function parseLuaDocument(text: string): LuaDocument {
  return new Parser(text).parseDocument()
}

/** Follows `path` (normalized keys) down from `root`; undefined as soon as a step is missing or
 * runs into a non-table. */
export function getEntry(root: LuaValue | undefined, path: string[]): LuaEntry | undefined {
  let current = root
  let entry: LuaEntry | undefined
  for (const key of path) {
    if (!current || current.kind !== 'table') return undefined
    entry = current.byKey.get(key)
    if (!entry) return undefined
    current = entry.value
  }
  return entry
}

export function getValue(root: LuaValue | undefined, path: string[]): LuaValue | undefined {
  if (path.length === 0) return root
  return getEntry(root, path)?.value
}

/** Structural equality, ignoring positions and formatting; atoms compare by their literal text. */
export function luaEqual(a: LuaValue, b: LuaValue): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'atom') return a.raw === (b as LuaAtom).raw
  const bt = b as LuaTable
  if (a.byKey.size !== bt.byKey.size) return false
  for (const [key, entry] of a.byKey) {
    const other = bt.byKey.get(key)
    if (!other || !luaEqual(entry.value, other.value)) return false
  }
  return true
}

/** Lua source for a normalized key, for writing an entry that never had an explicit key. */
export function keyLiteral(key: string): string {
  const body = key.slice(2)
  if (key.startsWith('n:') || key.startsWith('o:')) return `[${body}]`
  const escaped = body.replace(/[\\"]/g, (c) => `\\${c}`).replace(/\n/g, '\\n').replace(/\r/g, '\\r')
  return `["${escaped}"]`
}

/** Plain decoded form of a string atom (`"abc"` -> `abc`), or null for any other value. */
export function atomString(value: LuaValue | undefined): string | null {
  if (!value || value.kind !== 'atom') return null
  if (!value.raw.startsWith('"') && !value.raw.startsWith("'")) return null
  return new Parser(value.raw).readQuoted()
}
