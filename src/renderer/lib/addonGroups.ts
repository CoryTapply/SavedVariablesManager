/** A pseudo-addon in the addon picker that bundles several SavedVariables files so they can be
 * copied A -> B in one press. Matched against discovered files' `addonId` (the
 * lowercased filename without `.lua`, see accountDiscovery.ts). */
export interface AddonGroup {
  id: string
  label: string
  matches: (addonId: string) => boolean
}

/** Group ids are prefixed so they can never collide with a real file-derived `addonId`. */
const GROUP_ID_PREFIX = 'group:'

/** Id of the ad-hoc group formed by the addons ticked in the addon dropdown's checkboxes. */
export const CHECKED_GROUP_ID = `${GROUP_ID_PREFIX}checked`

/** Prefix for user-saved groups (see SavedAddonGroup); the rest of the id is random. */
export const SAVED_GROUP_ID_PREFIX = `${GROUP_ID_PREFIX}saved:`

export const ADDON_GROUPS: AddonGroup[] = [
  {
    id: `${GROUP_ID_PREFIX}ellesmereui`,
    label: 'EllesmereUI (all but CDM)',
    // Cooldown Manager layouts are per-spec and usually differ between accounts on purpose.
    matches: (addonId) => addonId.startsWith('ellesmereui') && !addonId.includes('cooldownmanager')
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
    matches: (addonId) => addonIds.includes(addonId) || predefined.some((g) => g.matches(addonId))
  }
}
