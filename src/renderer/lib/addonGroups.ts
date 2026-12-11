/** A pseudo-addon in the addon picker that bundles several SavedVariables files so they can be
 * copied A -> B in one press. Matched against discovered files' `addonId` (the
 * lowercased filename without `.lua`, see accountDiscovery.ts). */
export interface AddonGroup {
  id: string
  label: string
  matches: (addonId: string) => boolean
  /** Copy EllesmereUI.lua but keep account B's per-spec CDM and click cast setups. */
  keepsEllesmereSpecData?: boolean
}

/** Group ids are prefixed so they can never collide with a real file-derived `addonId`. */
const GROUP_ID_PREFIX = 'group:'

/** Id of the ad-hoc group formed by the addons ticked in the addon dropdown's checkboxes. */
export const CHECKED_GROUP_ID = `${GROUP_ID_PREFIX}checked`

/** Prefix for user-saved groups (see SavedAddonGroup); the rest of the id is random. */
export const SAVED_GROUP_ID_PREFIX = `${GROUP_ID_PREFIX}saved:`

/** Picker entry for copying chosen specs' Cooldown Manager and click cast settings inside
 * EllesmereUI.lua, rather than whole files. Not a group: it never matches files for copyItems. */
export const ELLESMERE_SPECS_ID = 'special:ellesmere-specs'

/** Picker entry for copying chosen profiles and character settings of the Zerpy addons in
 * ZERPY_PROFILE_ADDONS, rather than whole files. Not a group: it never matches files for copyItems. */
export const ZERPY_PROFILES_ID = 'special:zerpy-profiles'

/** The one file that holds all of EllesmereUI's settings - see [[ellesmereui-savedvariables-layout]]. */
export const ELLESMERE_ADDON_ID = 'ellesmereui'

/** EllesmereUI's own files (EllesmereUI.lua and the per-module ones). They're offered only through
 * the "EllesmereUI" group and the per-spec entry, never one by one: copying EllesmereUI.lua whole
 * would overwrite B's per-spec CDM and click cast setups. */
export function isEllesmereFile(addonId: string): boolean {
  return addonId.startsWith(ELLESMERE_ADDON_ID)
}

export const ADDON_GROUPS: AddonGroup[] = [
  {
    id: `${GROUP_ID_PREFIX}ellesmereui`,
    label: 'EllesmereUI',
    // Everything shared - bars, bar styling, positions, anchors, click cast's global bindings - is
    // copied. Per-spec CDM abilities/settings and class click cast bindings are moved separately
    // (the "EllesmereUI CDM & Click Cast" entry), so B's are kept: all of it lives inside
    // EllesmereUI.lua, which is merged - see copyEllesmereKeepingSpecData. (The CooldownManager
    // module file is an empty stub, skipped as before.)
    matches: (addonId) => addonId.startsWith('ellesmereui') && !addonId.includes('cooldownmanager'),
    keepsEllesmereSpecData: true
  }
]

export function findAddonGroup(addonId: string): AddonGroup | undefined {
  if (!addonId.startsWith(GROUP_ID_PREFIX)) return undefined
  return ADDON_GROUPS.find((g) => g.id === addonId)
}

/** A group made of a list of addon ids - the dropdown's ticked set or a user-saved group. An id
 * in the list may itself be a predefined group (e.g. EllesmereUI), which is expanded. */
export function groupFromAddonIds(id: string, label: string, addonIds: string[]): AddonGroup {
  const predefined = addonIds.map(findAddonGroup).filter((g): g is AddonGroup => Boolean(g))
  return {
    id,
    label,
    matches: (addonId) => addonIds.includes(addonId) || predefined.some((g) => g.matches(addonId)),
    keepsEllesmereSpecData: predefined.some((g) => g.keepsEllesmereSpecData)
  }
}
