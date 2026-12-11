import {
  ZERPY_PROFILE_ADDONS,
  type ZerpyProfileAddon,
  type ZerpyProfileSelection,
  type ZerpyProfilesSummary
} from '@shared/zerpyProfiles'
import {
  atomString,
  getEntry,
  getValue,
  parseLuaDocument,
  stringKey,
  type LuaEntry,
  type LuaTable,
  type LuaValue
} from '../ellesmere/luaTable'
import { transplant, type TransplantOp } from '../ellesmere/transplant'

/**
 * Profile and character copying for the Zerpy addons in ZERPY_PROFILE_ADDONS. Each file is one
 * global holding three kinds of data:
 * - profiles: named profile tables (`profiles[<name>]`, TrinketMenu also `queueProfiles[<name>]`),
 * - character settings: tables keyed by character (`chars`, `charProfile`, ...),
 * - addon settings: everything else (`general`, `window`, `learned`, ...).
 *
 * copyZerpyProfiles moves chosen profiles and/or the character settings into B's file;
 * copyZerpyKeepingProfiles is the whole-file copy, which takes A's addon settings and keeps B's
 * profiles and character settings. Like the EllesmereUI copies, the destination text is spliced
 * rather than re-serialized, and checked by `transplant` before anything is written.
 */

/** Strings are read as latin1 (see luaTable.ts); names shown in the UI are UTF-8. */
function displayString(latin1: string): string {
  return Buffer.from(latin1, 'latin1').toString('utf8')
}

function fileString(display: string): string {
  return Buffer.from(display, 'utf8').toString('latin1')
}

function addonFor(addonId: string): ZerpyProfileAddon {
  const addon = ZERPY_PROFILE_ADDONS[addonId]
  if (!addon) throw new Error(`${addonId} has no profiles to copy`)
  return addon
}

function rootOf(text: string, addon: ZerpyProfileAddon): LuaTable {
  const root = parseLuaDocument(text).globals.get(addon.global)
  if (!root || root.kind !== 'table') throw new Error(`This file has no ${addon.global} table - is it ${addon.label}.lua?`)
  return root
}

function tableEntries(value: LuaValue | undefined): LuaEntry[] {
  return value?.kind === 'table' ? value.entries.filter((e) => e.explicitKey && e.key.startsWith('s:')) : []
}

function counterValue(root: LuaTable, key: string): number | null {
  const value = getValue(root, [stringKey(key)])
  if (value?.kind !== 'atom') return null
  const n = Number(value.raw)
  return Number.isFinite(n) ? n : null
}

/** The op that leaves the base's id counter at the larger of the two files' values, if the
 * donor's is the larger one. */
function counterOp(addon: ZerpyProfileAddon, base: LuaTable, donor: LuaTable): TransplantOp[] {
  if (!addon.idCounter) return []
  const path = [stringKey(addon.idCounter)]
  const donorValue = counterValue(donor, addon.idCounter)
  if (donorValue === null) return []
  const baseValue = counterValue(base, addon.idCounter)
  if (baseValue !== null && baseValue >= donorValue) return []
  if (getEntry(base, path) && !getEntry(base, path)!.explicitKey) return []
  return [{ path, donor: getEntry(donor, path) }]
}

export function summarizeZerpyProfiles(text: string, addonId: string): ZerpyProfilesSummary {
  const addon = addonFor(addonId)
  const root = rootOf(text, addon)

  const profileSets = addon.profileSets.map((set) => {
    const assigned = tableEntries(getValue(root, [stringKey(set.charMap)])).map((e) => atomString(e.value))
    return {
      key: set.key,
      label: set.label,
      profiles: tableEntries(getValue(root, [stringKey(set.key)]))
        .filter((e) => e.value.kind === 'table')
        .map((e) => {
          const name = e.key.slice(2)
          return { name: displayString(name), characters: assigned.filter((a) => a === name).length }
        })
        .sort((a, b) => a.name.localeCompare(b.name))
    }
  })

  const characters = new Set<string>()
  for (const field of addon.charFields) {
    for (const e of tableEntries(getValue(root, [stringKey(field)]))) characters.add(e.key)
  }
  return { profileSets, characterCount: characters.size }
}

export interface ZerpyProfileCopyOutcome {
  text: string
  /** Copied profile names (as displayed) per profile set key. */
  copiedProfiles: Record<string, string[]>
  /** Profiles asked for that A doesn't have. */
  skippedProfiles: Record<string, string[]>
  /** Characters whose settings were copied (0 when character settings weren't asked for). */
  copiedCharacters: number
}

/** Puts A's chosen profiles into B's file (replacing B's profile of the same name, or adding
 * it) and, with `characters`, merges A's character settings in per character - B's characters
 * that A has no entry for keep theirs. */
export function copyZerpyProfiles(
  sourceText: string,
  destText: string,
  addonId: string,
  selection: { profiles: ZerpyProfileSelection; characters: boolean }
): ZerpyProfileCopyOutcome {
  const addon = addonFor(addonId)
  const sourceRoot = rootOf(sourceText, addon)
  const destRoot = rootOf(destText, addon)

  const ops: TransplantOp[] = []
  const copiedProfiles: Record<string, string[]> = {}
  const skippedProfiles: Record<string, string[]> = {}
  for (const set of addon.profileSets) {
    for (const name of selection.profiles[set.key] ?? []) {
      const path = [stringKey(set.key), stringKey(fileString(name))]
      const entry = getEntry(sourceRoot, path)
      if (!entry || entry.value.kind !== 'table') {
        ;(skippedProfiles[set.key] ??= []).push(name)
        continue
      }
      ops.push({ path, donor: entry })
      ;(copiedProfiles[set.key] ??= []).push(name)
    }
  }
  if (ops.length > 0) ops.push(...counterOp(addon, destRoot, sourceRoot))

  const characters = new Set<string>()
  if (selection.characters) {
    for (const field of addon.charFields) {
      for (const entry of tableEntries(getValue(sourceRoot, [stringKey(field)]))) {
        ops.push({ path: [stringKey(field), entry.key], donor: entry })
        characters.add(entry.key)
      }
    }
  }

  if (ops.length === 0) return { text: destText, copiedProfiles, skippedProfiles, copiedCharacters: 0 }
  return {
    text: transplant(destText, destRoot, sourceText, ops, addon.global),
    copiedProfiles,
    skippedProfiles,
    copiedCharacters: characters.size
  }
}

/** The whole-file copy: A's file, except that every profile set and character field is B's
 * (or absent where B has none). `destText` null means B has no file yet, so the result carries
 * addon settings only and the addon starts B on its default profile. */
export function copyZerpyKeepingProfiles(sourceText: string, destText: string | null, addonId: string): string {
  const addon = addonFor(addonId)
  const sourceRoot = rootOf(sourceText, addon)
  const donorText = destText ?? `${addon.global} = {\n}\n`
  const destRoot = rootOf(donorText, addon)

  const ops: TransplantOp[] = []
  for (const key of [...addon.profileSets.map((s) => s.key), ...addon.charFields]) {
    const path = [stringKey(key)]
    ops.push({ path, donor: getEntry(destRoot, path) })
  }
  ops.push(...counterOp(addon, sourceRoot, destRoot))

  return transplant(sourceText, sourceRoot, donorText, ops, addon.global)
}
