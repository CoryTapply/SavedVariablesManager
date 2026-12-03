import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseLuaDocument, getValue, stringKey, numberKey, luaEqual } from '../src/main/ellesmere/luaTable'
import { copyEllesmereKeepingSpecData, copyEllesmereSpecs, summarizeEllesmere } from '../src/main/ellesmere/specCopy'

/** Builds an EllesmereUI.lua-shaped file the way WoW writes it: no indentation, a trailing comma
 * after every entry, CRLF line endings. */
function wowFile(body: string): string {
  return `\r\nEllesmereUIDB = {\r\n${body.trim().split('\n').join('\r\n')}\r\n}\r\n`
}

const SOURCE = wowFile(`
["activeProfile"] = "Main",
["clickCast"] = {
["enabled"] = true,
["specs"] = {
[1487] = {
{
["key"] = "BUTTON1",
["spell"] = "Lesser Heal",
["hovercast"] = false,
},
},
[1491] = {
{
["key"] = "BUTTON1",
["spell"] = "Taunt",
},
},
},
},
["spellAssignments"] = {
["profiles"] = {
["Main"] = {
["specProfiles"] = {
[1487] = {
["barSpells"] = {
["custom_8_1"] = {
["assignedSpells"] = {
2050,
},
},
},
},
},
},
},
},
["profiles"] = {
["Main"] = {
["addons"] = {
["EllesmereUICooldownManager"] = {
["spec"] = {
[1487] = {
["selectedMapping"] = 1,
},
},
["cdmBars"] = {
["bars"] = {
{
["key"] = "custom_8_1",
},
},
},
},
},
},
},
["chars"] = {
["Player-1"] = {
["class"] = "PRIEST",
["lastSpec"] = 1487,
},
},
`)

const DEST = wowFile(`
["activeProfile"] = "Main",
["note"] = "keep \\"me\\"\\
too",
["clickCast"] = {
["enabled"] = false,
["specs"] = {
[1487] = {
{
["key"] = "BUTTON2",
["spell"] = "Renew",
},
},
[1486] = {
},
},
},
["profiles"] = {
["Main"] = {
["addons"] = {
["EllesmereUICooldownManager"] = {
["spec"] = {
[1487] = {
["selectedMapping"] = 2,
},
[1485] = {
["selectedMapping"] = 3,
},
},
},
},
},
},
`)

function root(text: string) {
  return parseLuaDocument(text).globals.get('EllesmereUIDB')
}

describe('parseLuaDocument', () => {
  it('reads keys, positional entries, escapes and comments', () => {
    const doc = parseLuaDocument('X = { -- note\n a = 1, ["b\\"c"] = "d\\065", [2.5] = true, "pos"; [[long]], {} }')
    const x = doc.globals.get('X')
    expect(getValue(x, [stringKey('a')])).toMatchObject({ raw: '1' })
    expect(getValue(x, [stringKey('b"c')])).toMatchObject({ raw: '"d\\065"' })
    expect(getValue(x, [numberKey(2.5)])).toMatchObject({ raw: 'true' })
    expect(getValue(x, [numberKey(1)])).toMatchObject({ raw: '"pos"' })
    expect(getValue(x, [numberKey(2)])).toMatchObject({ raw: '[[long]]' })
    expect(getValue(x, [numberKey(3)])?.kind).toBe('table')
  })

  it('rejects malformed input', () => {
    expect(() => parseLuaDocument('X = { ["a"] = }')).toThrow()
    expect(() => parseLuaDocument('X = { "unterminated }')).toThrow()
  })
})

describe('summarizeEllesmere', () => {
  it('lists specs with CDM and click cast data', () => {
    const summary = summarizeEllesmere(SOURCE)
    expect(summary.activeProfile).toBe('Main')
    expect(summary.specs).toEqual([
      { specId: 1487, cdmProfile: 'Main', hasCdm: true, clickCastBindings: 1, customBars: ['custom_8_1'], classToken: 'PRIEST' },
      { specId: 1491, cdmProfile: 'Main', hasCdm: false, clickCastBindings: 1, customBars: [], classToken: null }
    ])
    expect(summary.customBarsByProfile).toEqual({ Main: ['custom_8_1'] })
  })
})

describe('copyEllesmereSpecs', () => {
  it('replaces and inserts only the chosen specs, creating missing tables', () => {
    const out = copyEllesmereSpecs(SOURCE, DEST, [1487, 1491], ['cdm', 'clickCast'])
    expect(out.copied).toEqual([
      { specId: 1487, part: 'cdm' },
      { specId: 1487, part: 'clickCast' },
      { specId: 1491, part: 'clickCast' }
    ])
    expect(out.skipped).toEqual([{ specId: 1491, part: 'cdm' }])

    const r = root(out.text)
    const s = root(SOURCE)
    const d = root(DEST)
    for (const path of [
      ['clickCast', 'specs', 1487],
      ['clickCast', 'specs', 1491],
      ['spellAssignments', 'profiles', 'Main', 'specProfiles', 1487],
      ['profiles', 'Main', 'addons', 'EllesmereUICooldownManager', 'spec', 1487]
    ]) {
      const keys = path.map((p) => (typeof p === 'number' ? numberKey(p) : stringKey(p)))
      expect(luaEqual(getValue(r, keys)!, getValue(s, keys)!)).toBe(true)
    }
    // Untouched: other specs, other settings, B's click cast switch.
    for (const path of [
      [stringKey('clickCast'), stringKey('enabled')],
      [stringKey('clickCast'), stringKey('specs'), numberKey(1486)],
      [stringKey('profiles'), stringKey('Main'), stringKey('addons'), stringKey('EllesmereUICooldownManager'), stringKey('spec'), numberKey(1485)],
      [stringKey('note')]
    ]) {
      expect(luaEqual(getValue(r, path)!, getValue(d, path)!)).toBe(true)
    }
    expect(out.text.startsWith(DEST.slice(0, DEST.indexOf('["clickCast"]')))).toBe(true)
    expect(out.text).not.toMatch(/[^\r]\n/)
    expect(out.text).not.toMatch(/,\s*,/)
  })

  it('copies one part only when asked', () => {
    const out = copyEllesmereSpecs(SOURCE, DEST, [1487], ['clickCast'])
    expect(out.copied).toEqual([{ specId: 1487, part: 'clickCast' }])
    expect(out.text).not.toContain('spellAssignments')
    expect(out.text).toContain('["selectedMapping"] = 2')
  })

  it('creates the whole click cast table when B has none', () => {
    const bare = wowFile('["activeProfile"] = "Main",\n["x"] = 1,')
    const out = copyEllesmereSpecs(SOURCE, bare, [1491], ['clickCast', 'cdm'])
    expect(out.copied).toEqual([{ specId: 1491, part: 'clickCast' }])
    expect(getValue(root(out.text), [stringKey('clickCast'), stringKey('specs'), numberKey(1491)])?.kind).toBe('table')
    expect(getValue(root(out.text), [stringKey('x')])).toMatchObject({ raw: '1' })
  })

  it('handles a destination table without a trailing comma', () => {
    const tight = 'EllesmereUIDB = { ["activeProfile"] = "Main", ["clickCast"] = { ["specs"] = { [1] = 1 } } }'
    const out = copyEllesmereSpecs(SOURCE, tight, [1487], ['clickCast'])
    expect(getValue(root(out.text), [stringKey('clickCast'), stringKey('specs'), numberKey(1)])).toMatchObject({ raw: '1' })
    expect(getValue(root(out.text), [stringKey('clickCast'), stringKey('specs'), numberKey(1487)])?.kind).toBe('table')
  })

  it('refuses a file that is not EllesmereUI.lua', () => {
    expect(() => copyEllesmereSpecs(SOURCE, 'OtherDB = {}', [1487], ['clickCast'])).toThrow(/EllesmereUIDB/)
  })
})

describe('copyEllesmereKeepingSpecData', () => {
  const A = wowFile(`
["activeProfile"] = "Main",
["fontSize"] = 14,
["cdmButtonTipSeen"] = true,
["clickCast"] = {
["enabled"] = true,
["globals"] = {
{
["type"] = "target",
},
},
["specs"] = {
[1487] = {
{
["spell"] = "Heal from A",
},
},
},
},
["spellAssignments"] = {
["profiles"] = {
["Main"] = {
["tbbSmooth"] = "A",
["specProfiles"] = {
[71] = {
["fromA"] = true,
},
},
},
["OnlyA"] = {
["specProfiles"] = {
[71] = {
["fromA"] = true,
},
},
},
},
},
["unlockAnchors"] = {
["CDM_buffs"] = {
["x"] = 1,
},
},
["_migrations"] = {
["cdm_v1"] = true,
},
["chars"] = {
["Player-1"] = {
["cdmBarSizes"] = {
[1487] = 1,
},
},
},
["profiles"] = {
["Main"] = {
["addons"] = {
["EllesmereUICooldownManager"] = {
["cdmBars"] = "A bars",
["cdmBarPositions"] = "A positions",
["spec"] = {
[71] = {
["selectedMapping"] = 1,
},
},
},
},
["unlockLayout"] = {
["cdmPos"] = 1,
["anchors"] = {
["CDM_utility"] = 1,
},
},
},
["OnlyA"] = {
["addons"] = {
["EllesmereUICooldownManager"] = {
["spec"] = {
[71] = {
["selectedMapping"] = 1,
},
},
},
},
},
},
`)
  const B = wowFile(`
["activeProfile"] = "Main",
["fontSize"] = 12,
["clickCast"] = {
["enabled"] = false,
["specs"] = {
[1491] = {
{
["spell"] = "Taunt from B",
},
},
},
},
["spellAssignments"] = {
["profiles"] = {
["Main"] = {
["tbbSmooth"] = "B",
["specProfiles"] = {
[72] = {
["fromB"] = true,
},
},
},
},
},
["unlockAnchors"] = {
["CDM_cooldowns"] = {
["x"] = 9,
},
},
["profiles"] = {
["Main"] = {
["addons"] = {
["EllesmereUICooldownManager"] = {
["cdmBars"] = "B bars",
["spec"] = {
[72] = {
["selectedMapping"] = 2,
},
},
},
},
},
},
`)
  const at = (text: string, ...path: Array<string | number>) =>
    getValue(root(text), path.map((p) => (typeof p === 'number' ? numberKey(p) : stringKey(p))))
  const same = (path: Array<string | number>, text: string, other: string) => luaEqual(at(text, ...path)!, at(other, ...path)!)

  it("takes everything shared from A and keeps B's per-spec CDM and click cast", () => {
    const out = copyEllesmereKeepingSpecData(A, B)
    // Shared settings - bars, positions, anchors, click cast globals, flags, chars - come from A.
    for (const path of [
      ['fontSize'],
      ['cdmButtonTipSeen'],
      ['clickCast', 'enabled'],
      ['clickCast', 'globals'],
      ['unlockAnchors'],
      ['_migrations'],
      ['chars'],
      ['spellAssignments', 'profiles', 'Main', 'tbbSmooth'],
      ['profiles', 'Main', 'addons', 'EllesmereUICooldownManager', 'cdmBars'],
      ['profiles', 'Main', 'addons', 'EllesmereUICooldownManager', 'cdmBarPositions'],
      ['profiles', 'Main', 'unlockLayout'],
      ['profiles', 'OnlyA', 'addons', 'EllesmereUICooldownManager', 'spec']
    ]) {
      expect(same(path, out, A), path.join('.')).toBe(true)
    }
    // Per-spec data is B's.
    for (const path of [
      ['clickCast', 'specs'],
      ['spellAssignments', 'profiles', 'Main', 'specProfiles'],
      ['profiles', 'Main', 'addons', 'EllesmereUICooldownManager', 'spec']
    ]) {
      expect(same(path, out, B), path.join('.')).toBe(true)
    }
    // A spellAssignments profile B lacks: A's per-spec spells are dropped, not carried over.
    expect(at(out, 'spellAssignments', 'profiles', 'OnlyA', 'specProfiles')).toBeUndefined()
    expect(at(out, 'spellAssignments', 'profiles', 'Main', 'specProfiles', 71)).toBeUndefined()
    expect(out).not.toMatch(/[^\r]\n/)
    expect(out).not.toMatch(/,\s*,/)
  })

  it('drops per-spec setups but keeps click cast globals when B has no EllesmereUI.lua yet', () => {
    const out = copyEllesmereKeepingSpecData(A, null)
    expect(at(out, 'clickCast', 'specs')).toBeUndefined()
    expect(at(out, 'spellAssignments', 'profiles', 'Main', 'specProfiles')).toBeUndefined()
    expect(same(['clickCast', 'globals'], out, A)).toBe(true)
    expect(same(['profiles'], out, A)).toBe(true)
  })
})

// Opt-in: ELLESMERE_SAMPLES="a.lua,b.lua,..." runs every pair of real files through a full copy
// of every spec (in memory only - nothing is written).
const samples = (process.env['ELLESMERE_SAMPLES'] ?? '').split(',').filter((p) => p && existsSync(p))
describe.skipIf(samples.length < 2)('real EllesmereUI.lua files', () => {
  it('copies every spec, and everything but CDM, between every pair and verifies', () => {
    const texts = samples.map((p) => readFileSync(p, 'latin1'))
    for (const [i, source] of texts.entries()) {
      const specIds = summarizeEllesmere(source).specs.map((s) => s.specId)
      for (const [j, dest] of texts.entries()) {
        if (i === j) continue
        const out = copyEllesmereSpecs(source, dest, specIds, ['cdm', 'clickCast'])
        expect(out.copied.length).toBeGreaterThan(0)
        copyEllesmereKeepingSpecData(source, dest)
      }
    }
  }, 120_000)
})
