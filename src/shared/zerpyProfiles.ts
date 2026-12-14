/**
 * The Zerpy addons that keep account-wide named profiles plus per-character choices in their one
 * SavedVariables global (see each addon's Core/DB.lua). Their profiles and character settings are
 * copied separately from the rest of the file (the addon settings), like EllesmereUI's per-spec
 * data - see src/main/zerpy/profileCopy.ts.
 */
export interface ZerpyProfileAddon {
  label: string
  /** The SavedVariables global, e.g. `ZerpyTrinketMenuDB`. */
  global: string
  /** Root tables of named profiles (`profiles[<name>]`), each with the character map
   * (`charProfile[<char>] = <name>`) that picks one of them per character. */
  profileSets: Array<{ key: string; label: string; charMap: string }>
  /** Root tables keyed by character key (`"Name-Realm"`) - merged per character when copied. */
  charFields: string[]
  /** Root counter for ids stored inside profiles; a copy always keeps the larger of A's and B's. */
  idCounter?: string
}

/** Keyed by addonId: the lowercased SavedVariables filename (see accountDiscovery.ts). */
export const ZERPY_PROFILE_ADDONS: Record<string, ZerpyProfileAddon> = {
  zerpytrinketmenu: {
    label: 'ZerpyTrinketMenu',
    global: 'ZerpyTrinketMenuDB',
    profileSets: [
      { key: 'profiles', label: 'Profiles', charMap: 'charProfile' },
      { key: 'queueProfiles', label: 'Auto Queue profiles', charMap: 'charQueueProfile' }
    ],
    charFields: ['chars', 'charProfile', 'charQueueProfile', 'autoRestore']
  },
  zerpygrounded: {
    label: 'ZerpyGrounded',
    global: 'ZerpyGroundedDB',
    profileSets: [{ key: 'profiles', label: 'Profiles', charMap: 'charProfile' }],
    charFields: ['chars', 'charProfile']
  },
  zerpyconsumemanager: {
    label: 'ZerpyConsumeManager',
    global: 'ZerpyConsumeManagerDB',
    profileSets: [
      { key: 'profiles', label: 'Profiles', charMap: 'charProfile' },
      { key: 'checklistProfiles', label: 'Checklist profiles', charMap: 'charChecklistProfile' }
    ],
    charFields: ['chars', 'charProfile', 'setupOffered', 'charChecklistProfile', 'charChecklist'],
    idCounter: 'nextID'
  }
}

export const ZERPY_PROFILE_ADDON_IDS = Object.keys(ZERPY_PROFILE_ADDONS)

export function isZerpyProfileAddon(addonId: string): boolean {
  return Object.hasOwn(ZERPY_PROFILE_ADDONS, addonId)
}

export interface ZerpyProfileSummary {
  /** Profile name, decoded for display. */
  name: string
  /** Characters assigned to this profile in the set's character map. */
  characters: number
}

export interface ZerpyProfilesSummary {
  profileSets: Array<{ key: string; label: string; profiles: ZerpyProfileSummary[] }>
  /** Characters this file has any character settings for. */
  characterCount: number
}

/** Profile names to copy, per profile set key. Names are as displayed (UTF-8). */
export type ZerpyProfileSelection = Record<string, string[]>
