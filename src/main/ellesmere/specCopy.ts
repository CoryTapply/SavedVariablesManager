import type { EllesmereFileSummary, EllesmereSpecPart, EllesmereSpecSummary } from '@shared/ipcContract'
import {
  atomString,
  getEntry,
  getValue,
  numberKey,
  parseLuaDocument,
  stringKey,
  type LuaDocument,
  type LuaEntry,
  type LuaTable,
  type LuaValue
} from './luaTable'
import { transplant, type TransplantOp } from './transplant'

/**
 * Per-spec copying inside EllesmereUI's single SavedVariables file (`EllesmereUI.lua`, global
 * `EllesmereUIDB` - every module's data lives there; the per-module files are empty stubs).
 *
 * Per spec ID `S`, in the profile that spec uses (`P`):
 * - Cooldown Manager: `spellAssignments.profiles[P].specProfiles[S]` (bar spells, per-spell
 *   settings, glows, tracked buff bars) and `profiles[P].addons.EllesmereUICooldownManager.spec[S]`
 *   (buff-to-action-button glow mappings). Bar styling shared by every spec is left alone.
 * - Click cast: `clickCast.specs[S]` - click cast is account-wide, not per profile.
 *
 * Only those subtrees change: the destination text is spliced, never re-serialized, and the
 * result is re-parsed and checked against the inputs before anyone writes it.
 */

const ROOT_GLOBAL = 'EllesmereUIDB'
const CDM_ADDON = 'EllesmereUICooldownManager'

/** Strings read as latin1 (see luaTable.ts); names shown in the UI are re-decoded as UTF-8. */
function displayString(latin1: string): string {
  return Buffer.from(latin1, 'latin1').toString('utf8')
}

function rootOf(doc: LuaDocument): LuaTable {
  const root = doc.globals.get(ROOT_GLOBAL)
  if (!root || root.kind !== 'table') throw new Error(`This file has no ${ROOT_GLOBAL} table - is it EllesmereUI.lua?`)
  return root
}

function activeProfile(root: LuaTable): string | null {
  return atomString(getValue(root, [stringKey('activeProfile')]))
}

/** The profile a spec's data lives in: the spec's own profile when one is assigned in the
 * root `specProfiles` map, otherwise the active profile. */
function profileForSpec(root: LuaTable, specId: number): string | null {
  const assigned =
    atomString(getValue(root, [stringKey('specProfiles'), numberKey(specId)])) ??
    atomString(getValue(root, [stringKey('specProfiles'), stringKey(String(specId))]))
  return assigned ?? activeProfile(root)
}

/** Where each part's per-spec entries live (the parent table of `[S]`) for a given profile. */
function partParents(part: EllesmereSpecPart, profile: string | null): string[][] {
  if (part === 'clickCast') return [[stringKey('clickCast'), stringKey('specs')]]
  if (profile === null) return []
  const p = stringKey(profile)
  return [
    [stringKey('spellAssignments'), stringKey('profiles'), p, stringKey('specProfiles')],
    [stringKey('profiles'), p, stringKey('addons'), stringKey(CDM_ADDON), stringKey('spec')]
  ]
}

/** A spec's entry under `parent`, whether its key was written as `[1487]` or `["1487"]`. */
function specEntry(root: LuaTable, parent: string[], specId: number): LuaEntry | undefined {
  return getEntry(root, [...parent, numberKey(specId)]) ?? getEntry(root, [...parent, stringKey(String(specId))])
}

function tableKeys(value: LuaValue | undefined): string[] {
  return value?.kind === 'table' ? Array.from(value.byKey.keys()) : []
}

function specIdsUnder(root: LuaTable, parent: string[]): number[] {
  return tableKeys(getValue(root, parent))
    .map((k) => Number(k.slice(2)))
    .filter((n) => Number.isInteger(n) && n > 0)
}

function customBarKeys(root: LuaTable, profile: string): string[] {
  const bars = getValue(root, [
    stringKey('profiles'),
    stringKey(profile),
    stringKey('addons'),
    stringKey(CDM_ADDON),
    stringKey('cdmBars'),
    stringKey('bars')
  ])
  if (bars?.kind !== 'table') return []
  return bars.entries
    .map((e) => atomString(getValue(e.value, [stringKey('key')])))
    .filter((k): k is string => k !== null && k.startsWith('custom_'))
}

export function summarizeEllesmere(text: string): EllesmereFileSummary {
  const root = rootOf(parseLuaDocument(text))
  const active = activeProfile(root)

  const specIds = new Set<number>(specIdsUnder(root, partParents('clickCast', null)[0]!))
  const profiles = new Set<string>()
  if (active) profiles.add(active)
  for (const key of tableKeys(getValue(root, [stringKey('specProfiles')]))) {
    const assigned = atomString(getValue(root, [stringKey('specProfiles'), key]))
    if (assigned) profiles.add(assigned)
  }
  for (const profile of profiles) {
    for (const parent of partParents('cdm', profile)) for (const id of specIdsUnder(root, parent)) specIds.add(id)
  }

  // Characters record their class and last spec - names spec IDs SPEC_INFO doesn't know.
  const classBySpec: Record<number, string> = {}
  const chars = getValue(root, [stringKey('chars')])
  if (chars?.kind === 'table') {
    for (const c of chars.entries) {
      const cls = atomString(getValue(c.value, [stringKey('class')]))
      const lastSpec = getValue(c.value, [stringKey('lastSpec')])
      if (cls && lastSpec?.kind === 'atom') classBySpec[Number(lastSpec.raw)] = cls
    }
  }

  const specs: EllesmereSpecSummary[] = Array.from(specIds)
    .sort((a, b) => a - b)
    .map((specId) => {
      const profile = profileForSpec(root, specId)
      const cdmParents = partParents('cdm', profile)
      const hasCdm = cdmParents.some((parent) => specEntry(root, parent, specId) !== undefined)
      const clickCast = specEntry(root, partParents('clickCast', null)[0]!, specId)
      const barSpells = cdmParents[0] ? getValue(specEntry(root, cdmParents[0], specId)?.value, [stringKey('barSpells')]) : undefined
      return {
        specId,
        cdmProfile: profile === null ? null : displayString(profile),
        hasCdm,
        clickCastBindings: clickCast?.value.kind === 'table' ? clickCast.value.entries.length : null,
        customBars: tableKeys(barSpells)
          .map((k) => k.slice(2))
          .filter((k) => k.startsWith('custom_')),
        classToken: classBySpec[specId] ?? null
      }
    })

  const customBarsByProfile: Record<string, string[]> = {}
  for (const profile of profiles) customBarsByProfile[displayString(profile)] = customBarKeys(root, profile)

  return { activeProfile: active === null ? null : displayString(active), specs, customBarsByProfile }
}

export interface SpecCopyOutcome {
  text: string
  copied: Array<{ specId: number; part: EllesmereSpecPart }>
  /** Spec/part pairs that were asked for but that the source has nothing for. */
  skipped: Array<{ specId: number; part: EllesmereSpecPart }>
}

export function copyEllesmereSpecs(
  sourceText: string,
  destText: string,
  specIds: number[],
  parts: EllesmereSpecPart[]
): SpecCopyOutcome {
  const sourceRoot = rootOf(parseLuaDocument(sourceText))
  const destRoot = rootOf(parseLuaDocument(destText))

  const ops: TransplantOp[] = []
  const copied: SpecCopyOutcome['copied'] = []
  const skipped: SpecCopyOutcome['skipped'] = []
  for (const specId of specIds) {
    for (const part of parts) {
      const sourceParents = partParents(part, profileForSpec(sourceRoot, specId))
      const destParents = partParents(part, profileForSpec(destRoot, specId))
      let found = false
      sourceParents.forEach((parent, i) => {
        const entry = specEntry(sourceRoot, parent, specId)
        const destParent = destParents[i]
        if (!entry || !destParent) return
        found = true
        // A `["1487"]` key in the destination keeps its spelling.
        const destKey = specEntry(destRoot, destParent, specId)?.key ?? entry.key
        ops.push({ path: [...destParent, destKey], donor: entry })
      })
      if (found) copied.push({ specId, part })
      else skipped.push({ specId, part })
    }
  }

  return { text: transplant(destText, destRoot, sourceText, ops, ROOT_GLOBAL), copied, skipped }
}

/**
 * The "EllesmereUI" group's copy of EllesmereUI.lua: the result is A's whole file - bars, bar styling,
 * positions, anchors, click cast's global bindings and switches all included - except the data
 * EllesmereUI keys by spec, which stays B's (or is absent where B has none):
 * - `clickCast.specs` (class/spec click cast bindings),
 * - `spellAssignments.profiles[P].specProfiles` (per-spec CDM spells, per-spell settings, glows and
 *   tracked buff bars - their positions included, since EllesmereUI stores those per spec),
 * - `profiles[P].addons.EllesmereUICooldownManager.spec` (per-spec buff-to-button glow mappings),
 *   for profiles both files have. A profile only A has keeps A's - B has none to keep.
 * Exactly what copyEllesmereSpecs moves, so the two copies never overlap. `destText` null means B
 * has no EllesmereUI.lua yet, so the copy carries no per-spec setups at all.
 */
export function copyEllesmereKeepingSpecData(sourceText: string, destText: string | null): string {
  const sourceRoot = rootOf(parseLuaDocument(sourceText))
  const donorText = destText ?? `${ROOT_GLOBAL} = {\n}\n`
  const destRoot = rootOf(parseLuaDocument(donorText))

  const ops: TransplantOp[] = []
  const keep = (path: string[]) => ops.push({ path, donor: getEntry(destRoot, path) })

  keep(partParents('clickCast', null)[0]!)

  const assignments = [stringKey('spellAssignments'), stringKey('profiles')]
  const assignmentProfiles = new Set([
    ...tableKeys(getValue(sourceRoot, assignments)),
    ...tableKeys(getValue(destRoot, assignments))
  ])
  for (const profile of assignmentProfiles) keep([...assignments, profile, stringKey('specProfiles')])

  const profiles = [stringKey('profiles')]
  for (const profile of tableKeys(getValue(sourceRoot, profiles))) {
    if (getValue(destRoot, [...profiles, profile])?.kind !== 'table') continue
    keep([...profiles, profile, stringKey('addons'), stringKey(CDM_ADDON), stringKey('spec')])
  }

  return transplant(sourceText, sourceRoot, donorText, ops, ROOT_GLOBAL)
}
