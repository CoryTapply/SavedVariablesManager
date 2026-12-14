import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getValue, luaEqual, parseLuaDocument, stringKey, type LuaValue } from '../src/main/ellesmere/luaTable'
import { copyZerpyKeepingProfiles, copyZerpyProfiles, summarizeZerpyProfiles } from '../src/main/zerpy/profileCopy'
import { ZERPY_PROFILE_ADDONS } from '../src/shared/zerpyProfiles'

/** A SavedVariables file the way WoW writes it: no indentation, trailing commas, CRLF. */
function wowFile(global: string, body: string): string {
  return `\r\n${global} = {\r\n${body.trim().split('\n').join('\r\n')}\r\n}\r\n`
}

function rootOf(text: string, global: string): LuaValue {
  return parseLuaDocument(text).globals.get(global)!
}

function at(text: string, global: string, ...path: string[]): LuaValue | undefined {
  return getValue(rootOf(text, global), path.map(stringKey))
}

function raw(value: LuaValue | undefined): string | undefined {
  return value?.kind === 'atom' ? value.raw : undefined
}

const TM = 'ZerpyTrinketMenuDB'

const TM_A = wowFile(TM, `
["charProfile"] = {
["Ai-Realm"] = "Raid",
["Dog-Realm"] = "Default",
},
["general"] = {
["iconZoom"] = 30,
},
["window"] = {
["x"] = 1,
},
["profiles"] = {
["Default"] = {
["name"] = "Default",
["size"] = 40,
},
["Raid"] = {
["name"] = "Raid",
["size"] = 36,
},
},
["charQueueProfile"] = {
["Ai-Realm"] = "Pvp",
},
["queueProfiles"] = {
["Pvp"] = {
["name"] = "Pvp",
["mounted"] = {
["slot14"] = 11122,
},
},
},
["autoRestore"] = {
["Ai-Realm"] = {
["slot14"] = {
["itemID"] = 1,
},
},
},
["schema"] = 2,
["chars"] = {
["Ai-Realm"] = true,
["Dog-Realm"] = true,
},
`)

const TM_B = wowFile(TM, `
["charProfile"] = {
["Ai-Realm"] = "Default",
["Waylaid-Realm"] = "Default",
},
["general"] = {
["iconZoom"] = 10,
["minimap"] = false,
},
["profiles"] = {
["Default"] = {
["name"] = "Default",
["size"] = 20,
},
},
["queueProfiles"] = {
["Default"] = {
["name"] = "Default",
},
},
["schema"] = 2,
["chars"] = {
["Waylaid-Realm"] = true,
},
`)

describe('summarizeZerpyProfiles', () => {
  it('lists each profile set with how many characters use each profile', () => {
    const summary = summarizeZerpyProfiles(TM_A, 'zerpytrinketmenu')
    expect(summary.profileSets).toEqual([
      {
        key: 'profiles',
        label: 'Profiles',
        profiles: [
          { name: 'Default', characters: 1 },
          { name: 'Raid', characters: 1 }
        ]
      },
      { key: 'queueProfiles', label: 'Auto Queue profiles', profiles: [{ name: 'Pvp', characters: 1 }] }
    ])
    expect(summary.characterCount).toBe(2)
  })

  it('rejects a file for a different addon', () => {
    expect(() => summarizeZerpyProfiles(TM_A, 'zerpygrounded')).toThrow(/ZerpyGroundedDB/)
  })
})

describe('copyZerpyProfiles', () => {
  it('replaces and adds only the chosen profiles', () => {
    const out = copyZerpyProfiles(TM_A, TM_B, 'zerpytrinketmenu', {
      profiles: { profiles: ['Default', 'Raid'], queueProfiles: [] },
      characters: false
    })
    expect(out.copiedProfiles).toEqual({ profiles: ['Default', 'Raid'] })
    expect(raw(at(out.text, TM, 'profiles', 'Default', 'size'))).toBe('40')
    expect(raw(at(out.text, TM, 'profiles', 'Raid', 'size'))).toBe('36')
    // Untouched: B's queue profiles, character settings and addon settings.
    expect(luaEqual(at(out.text, TM, 'queueProfiles')!, at(TM_B, TM, 'queueProfiles')!)).toBe(true)
    expect(luaEqual(at(out.text, TM, 'charProfile')!, at(TM_B, TM, 'charProfile')!)).toBe(true)
    expect(raw(at(out.text, TM, 'general', 'iconZoom'))).toBe('10')
    expect(out.text).toContain('\r\n["Raid"] = {\r\n')
    expect(out.text.replace(/\r\n/g, '')).not.toContain('\n')
  })

  it('copies a queue profile on its own', () => {
    const out = copyZerpyProfiles(TM_A, TM_B, 'zerpytrinketmenu', {
      profiles: { queueProfiles: ['Pvp'] },
      characters: false
    })
    expect(raw(at(out.text, TM, 'queueProfiles', 'Pvp', 'mounted', 'slot14'))).toBe('11122')
    expect(at(out.text, TM, 'queueProfiles', 'Default')).toBeDefined()
    expect(raw(at(out.text, TM, 'profiles', 'Default', 'size'))).toBe('20')
  })

  it('merges character settings per character and keeps B-only characters', () => {
    const out = copyZerpyProfiles(TM_A, TM_B, 'zerpytrinketmenu', { profiles: {}, characters: true })
    expect(out.copiedCharacters).toBe(2)
    expect(atomOf(at(out.text, TM, 'charProfile', 'Ai-Realm'))).toBe('"Raid"')
    expect(atomOf(at(out.text, TM, 'charProfile', 'Dog-Realm'))).toBe('"Default"')
    expect(atomOf(at(out.text, TM, 'charProfile', 'Waylaid-Realm'))).toBe('"Default"')
    expect(atomOf(at(out.text, TM, 'charQueueProfile', 'Ai-Realm'))).toBe('"Pvp"')
    expect(raw(at(out.text, TM, 'autoRestore', 'Ai-Realm', 'slot14', 'itemID'))).toBe('1')
    expect(raw(at(out.text, TM, 'chars', 'Waylaid-Realm'))).toBe('true')
    expect(raw(at(out.text, TM, 'chars', 'Ai-Realm'))).toBe('true')
    // Profiles untouched.
    expect(at(out.text, TM, 'profiles', 'Raid')).toBeUndefined()
  })

  it('reports profiles A does not have', () => {
    const out = copyZerpyProfiles(TM_A, TM_B, 'zerpytrinketmenu', { profiles: { profiles: ['Nope'] }, characters: false })
    expect(out.skippedProfiles).toEqual({ profiles: ['Nope'] })
    expect(out.text).toBe(TM_B)
  })

  it('keeps names with non-ASCII characters intact', () => {
    const latin1 = (s: string) => Buffer.from(s, 'utf8').toString('latin1')
    const a = latin1(wowFile(TM, '["profiles"] = {\n["Zérpy"] = {\n["size"] = 1,\n},\n},'))
    const b = latin1(wowFile(TM, '["profiles"] = {\n},'))
    expect(summarizeZerpyProfiles(a, 'zerpytrinketmenu').profileSets[0]!.profiles[0]!.name).toBe('Zérpy')
    const out = copyZerpyProfiles(a, b, 'zerpytrinketmenu', { profiles: { profiles: ['Zérpy'] }, characters: false })
    expect(out.copiedProfiles).toEqual({ profiles: ['Zérpy'] })
  })
})

function atomOf(value: LuaValue | undefined): string | undefined {
  return raw(value)
}

const CM = 'ZerpyConsumeManagerDB'
const cmFile = (nextID: number, profile: string) =>
  wowFile(CM, `
["profiles"] = {
["${profile}"] = {
["bars"] = {
{
["id"] = "bar${nextID}",
},
},
},
},
["nextID"] = ${nextID},
["general"] = {
["lockBars"] = ${nextID > 100},
},
["setupOffered"] = {
["${profile}-Realm"] = true,
},
["checklistProfiles"] = {
["${profile}"] = {
["items"] = {
{
["itemID"] = ${nextID},
["wanted"] = 5,
},
},
},
},
["charChecklistProfile"] = {
["${profile}-Realm"] = "${profile}",
},
["charChecklist"] = {
["${profile}-Realm"] = {
["show"] = true,
},
},
`)

describe('ConsumeManager bar id counter', () => {
  it('raises B to A when copying a profile with higher ids', () => {
    const out = copyZerpyProfiles(cmFile(900, 'Main'), cmFile(50, 'Default'), 'zerpyconsumemanager', {
      profiles: { profiles: ['Main'] },
      characters: false
    })
    expect(raw(at(out.text, CM, 'nextID'))).toBe('900')
  })

  it("keeps B's counter when it is already higher", () => {
    const out = copyZerpyProfiles(cmFile(50, 'Main'), cmFile(900, 'Default'), 'zerpyconsumemanager', {
      profiles: { profiles: ['Main'] },
      characters: false
    })
    expect(raw(at(out.text, CM, 'nextID'))).toBe('900')
  })

  it('leaves the counter alone when only character settings are copied', () => {
    const out = copyZerpyProfiles(cmFile(900, 'Main'), cmFile(50, 'Default'), 'zerpyconsumemanager', {
      profiles: {},
      characters: true
    })
    expect(raw(at(out.text, CM, 'nextID'))).toBe('50')
    expect(raw(at(out.text, CM, 'setupOffered', 'Main-Realm'))).toBe('true')
  })

  it('whole-file copy keeps the larger counter too', () => {
    const merged = copyZerpyKeepingProfiles(cmFile(50, 'Main'), cmFile(900, 'Default'), 'zerpyconsumemanager')
    expect(raw(at(merged, CM, 'nextID'))).toBe('900')
    expect(raw(at(merged, CM, 'general', 'lockBars'))).toBe('false')
    expect(at(merged, CM, 'profiles', 'Default')).toBeDefined()
    expect(at(merged, CM, 'profiles', 'Main')).toBeUndefined()
  })
})

describe('ConsumeManager checklist profiles', () => {
  it('copies a checklist profile on its own, leaving bar profiles alone', () => {
    const out = copyZerpyProfiles(cmFile(900, 'Main'), cmFile(50, 'Default'), 'zerpyconsumemanager', {
      profiles: { checklistProfiles: ['Main'] },
      characters: false
    })
    expect(at(out.text, CM, 'checklistProfiles', 'Main', 'items')).toBeDefined()
    expect(at(out.text, CM, 'checklistProfiles', 'Default')).toBeDefined()
    expect(at(out.text, CM, 'profiles', 'Main')).toBeUndefined()
    expect(out.copiedProfiles).toEqual({ checklistProfiles: ['Main'] })
  })

  it('summarizes checklist profiles with their characters', () => {
    const summary = summarizeZerpyProfiles(cmFile(900, 'Main'), 'zerpyconsumemanager')
    expect(summary.profileSets.find((s) => s.key === 'checklistProfiles')?.profiles).toEqual([
      { name: 'Main', characters: 1 }
    ])
  })

  it('copies checklist character settings with the other character settings', () => {
    const out = copyZerpyProfiles(cmFile(900, 'Main'), cmFile(50, 'Default'), 'zerpyconsumemanager', {
      profiles: {},
      characters: true
    })
    expect(raw(at(out.text, CM, 'charChecklistProfile', 'Main-Realm'))).toBe('"Main"')
    expect(raw(at(out.text, CM, 'charChecklist', 'Main-Realm', 'show'))).toBe('true')
    expect(raw(at(out.text, CM, 'charChecklistProfile', 'Default-Realm'))).toBe('"Default"')
  })

  it("whole-file copy keeps B's checklist profiles and checklist character settings", () => {
    const merged = copyZerpyKeepingProfiles(cmFile(50, 'Main'), cmFile(900, 'Default'), 'zerpyconsumemanager')
    expect(at(merged, CM, 'checklistProfiles', 'Default')).toBeDefined()
    expect(at(merged, CM, 'checklistProfiles', 'Main')).toBeUndefined()
    expect(at(merged, CM, 'charChecklist', 'Main-Realm')).toBeUndefined()
    expect(at(merged, CM, 'charChecklist', 'Default-Realm')).toBeDefined()
  })
})

describe('copyZerpyKeepingProfiles', () => {
  it("takes A's addon settings and keeps B's profiles and character settings", () => {
    const merged = copyZerpyKeepingProfiles(TM_A, TM_B, 'zerpytrinketmenu')
    expect(raw(at(merged, TM, 'general', 'iconZoom'))).toBe('30')
    expect(at(merged, TM, 'general', 'minimap')).toBeUndefined()
    expect(raw(at(merged, TM, 'window', 'x'))).toBe('1')
    for (const key of ['profiles', 'queueProfiles', 'charProfile', 'chars']) {
      expect(luaEqual(at(merged, TM, key)!, at(TM_B, TM, key)!)).toBe(true)
    }
    // B has none of these, so A's are dropped rather than carried over.
    expect(at(merged, TM, 'charQueueProfile')).toBeUndefined()
    expect(at(merged, TM, 'autoRestore')).toBeUndefined()
  })

  it('drops profiles and character settings when B has no file yet', () => {
    const merged = copyZerpyKeepingProfiles(TM_A, null, 'zerpytrinketmenu')
    for (const key of ZERPY_PROFILE_ADDONS.zerpytrinketmenu!.charFields) expect(at(merged, TM, key)).toBeUndefined()
    expect(at(merged, TM, 'profiles')).toBeUndefined()
    expect(raw(at(merged, TM, 'general', 'iconZoom'))).toBe('30')
    expect(raw(at(merged, TM, 'schema'))).toBe('2')
  })
})

// Smoke test against the real account files, when present on this machine.
const ACCOUNTS = '/Applications/World of Warcraft/_forever_/WTF/Account'
const realFile = (account: string, name: string) => `${ACCOUNTS}/${account}/SavedVariables/${name}.lua`

describe.each(Object.entries(ZERPY_PROFILE_ADDONS))('real %s files', (addonId, addon) => {
  const a = realFile('75417044#1', addon.label)
  const b = realFile('75417044#6', addon.label)
  it.skipIf(!existsSync(a) || !existsSync(b))('copies every profile and character, and the whole file', () => {
    const textA = readFileSync(a, 'latin1')
    const textB = readFileSync(b, 'latin1')
    const summary = summarizeZerpyProfiles(textA, addonId)
    const profiles = Object.fromEntries(summary.profileSets.map((s) => [s.key, s.profiles.map((p) => p.name)]))
    const out = copyZerpyProfiles(textA, textB, addonId, { profiles, characters: true })
    expect(out.skippedProfiles).toEqual({})
    for (const set of summary.profileSets) {
      for (const p of set.profiles) {
        expect(luaEqual(at(out.text, addon.global, set.key, p.name)!, at(textA, addon.global, set.key, p.name)!)).toBe(true)
      }
    }
    const merged = copyZerpyKeepingProfiles(textA, textB, addonId)
    for (const key of [...addon.profileSets.map((s) => s.key), ...addon.charFields]) {
      const fromB = at(textB, addon.global, key)
      const got = at(merged, addon.global, key)
      expect(fromB ? Boolean(got) && luaEqual(got!, fromB) : got === undefined).toBe(true)
    }
  })
})
