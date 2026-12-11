import type { DiscoveredAccounts } from '@shared/addonTypes'
import { isZerpyProfileAddon } from '@shared/zerpyProfiles'
import {
  ADDON_GROUPS,
  ELLESMERE_ADDON_ID,
  ELLESMERE_SPECS_ID,
  ZERPY_PROFILES_ID,
  findAddonGroup,
  isEllesmereFile
} from './addonGroups'

export interface AddonOption {
  addonId: string
  displayName: string
}

export interface AddonCard {
  addonId: string
  label: string
}

/** Card order for the addon picker. Matched against a discovered file's `addonId` (the
 * lowercased SavedVariables filename, see accountDiscovery.ts) via `aliases`, since some
 * addons are better known by a shorthand (e.g. MSBT) than their actual filename. */
const PRIORITY_ADDONS: Array<{ label: string; aliases: string[] }> = [
  { label: 'WeakAuras', aliases: ['weakauras'] },
  { label: 'Plater', aliases: ['plater'] },
  { label: 'MSBT', aliases: ['msbt', 'mikscrollingbattletext'] },
  { label: 'ZerpyUI', aliases: ['zerpyui'] },
  { label: 'Dominos', aliases: ['dominos'] }
]

export interface AddonOptions {
  cards: AddonCard[]
  rest: AddonOption[]
}

/** Every addon discovered across all (visible) accounts, deduped by `addonId`, split into the
 * priority cards (in PRIORITY_ADDONS order, only when actually present, followed by any
 * ADDON_GROUPS with at least one member present) and everything else. */
export function computeAddonOptions(accounts: DiscoveredAccounts | null): AddonOptions {
  const byId = new Map<string, AddonOption>()
  for (const account of accounts?.accounts ?? []) {
    for (const file of account.files) {
      if (!byId.has(file.addonId)) byId.set(file.addonId, { addonId: file.addonId, displayName: file.displayName })
    }
  }

  const cards: AddonCard[] = []
  const cardIds = new Set<string>()
  for (const priority of PRIORITY_ADDONS) {
    const match = priority.aliases.map((alias) => byId.get(alias)).find((found): found is AddonOption => Boolean(found))
    if (match) {
      cards.push({ addonId: match.addonId, label: priority.label })
      cardIds.add(match.addonId)
    }
  }
  for (const group of ADDON_GROUPS) {
    if (Array.from(byId.keys()).some(group.matches)) cards.push({ addonId: group.id, label: group.label })
  }
  if (byId.has(ELLESMERE_ADDON_ID)) cards.push({ addonId: ELLESMERE_SPECS_ID, label: 'EllesmereUI CDM & Click Cast' })
  if (Array.from(byId.keys()).some(isZerpyProfileAddon)) {
    cards.push({ addonId: ZERPY_PROFILES_ID, label: 'Zerpy Profiles & Characters' })
  }

  const rest = Array.from(byId.values())
    .filter((a) => !cardIds.has(a.addonId) && !isEllesmereFile(a.addonId))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))

  return { cards, rest }
}

/** Sort bucket for the addon dropdown: Zerpy* first, then predefined groups (e.g. EllesmereUI),
 * then everything else, with Blizzard_* last. */
function sortBucket(entry: { addonId: string; label: string }): number {
  const lower = entry.label.toLowerCase()
  if (lower.startsWith('zerpy')) return 0
  if (findAddonGroup(entry.addonId) || entry.addonId === ELLESMERE_SPECS_ID) return 1
  if (lower.startsWith('blizzard_')) return 3
  return 2
}

/** Every addon option (priority cards, groups and the rest) as one flat list for the addon
 * dropdown, ordered by `sortBucket` and alphabetical within each bucket. */
export function sortedAddonEntries(options: AddonOptions): Array<{ addonId: string; label: string }> {
  return [
    ...options.cards.map((c) => ({ addonId: c.addonId, label: c.label })),
    ...options.rest.map((a) => ({ addonId: a.addonId, label: a.displayName }))
  ].sort(
    (x, y) =>
      sortBucket(x) - sortBucket(y) || x.label.localeCompare(y.label, undefined, { sensitivity: 'base' })
  )
}
