import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { AccountMetaMap, DiscoveredAccounts, SavedAddonGroup } from '@shared/addonTypes'
import { invoke } from '../lib/ipc'
import { ZERPY_PROFILE_ADDONS, ZERPY_PROFILE_ADDON_IDS, isZerpyProfileAddon } from '@shared/zerpyProfiles'
import {
  CHECKED_GROUP_ID,
  ELLESMERE_ADDON_ID,
  ELLESMERE_SPECS_ID,
  SAVED_GROUP_ID_PREFIX,
  ZERPY_PROFILES_ID,
  findAddonGroup,
  groupFromAddonIds,
  type AddonGroup
} from '../lib/addonGroups'

export interface WowFlavorOption {
  flavor: string
  label: string
}

/** One SavedVariables file that Copy A → B will write: account A's file and where it lands in
 * account B. */
export interface CopyItem {
  addonId: string
  source: string
  destination: string
  /** Account B already has this file, so copying overwrites it (after a backup). */
  overwrites: boolean
  /** EllesmereUI.lua copied by the "EllesmereUI" group: B's per-spec CDM and click cast setups stay. */
  keepDestinationSpecData: boolean
  /** A Zerpy addon with profiles: A's addon settings are copied, B's profiles and character
   * settings stay (they move only through the "Zerpy Profiles & Characters" entry). */
  keepDestinationProfiles: boolean
}

/** One Zerpy addon's file in each account, for the profile/character copy. */
export interface ZerpyProfileFiles {
  addonId: string
  label: string
  source: string | null
  destination: string | null
}

export interface AccountLabel {
  label: string
  sub?: string
}

interface CopyContextValue {
  wowRoot: string | null
  accounts: DiscoveredAccounts | null
  loadingAccounts: boolean
  chooseWowRoot: () => Promise<void>
  refreshAccounts: () => Promise<void>
  flavorOptions: WowFlavorOption[]
  selectedFlavor: string | null
  setSelectedFlavor: (flavor: string) => void
  selectedAddonId: string
  setSelectedAddonId: (addonId: string) => void
  /** Addons ticked in the addon dropdown's checkboxes. When non-empty they form an ad-hoc
   * group that takes precedence over `selectedAddonId`. */
  checkedAddonIds: string[]
  toggleCheckedAddon: (addonId: string) => void
  clearCheckedAddons: () => void
  /** User-named addon sets, shown at the top of the addon dropdown. A saved group is selected
   * like any addon, via `setSelectedAddonId(group.id)`. */
  savedGroups: SavedAddonGroup[]
  /** Saves the currently ticked addons as a named group and selects it. */
  saveCheckedAsGroup: (name: string) => Promise<void>
  deleteSavedGroup: (id: string) => Promise<void>
  /** Set when the selection covers several files - a predefined group from ADDON_GROUPS, a
   * saved group, or the ad-hoc group of `checkedAddonIds` - rather than a single addon. */
  selectedGroup: AddonGroup | null
  /** Whether a discovered file belongs to the current selection (single addon or group). */
  matchesSelection: (addonId: string) => boolean
  accountNameA: string
  setAccountNameA: (name: string) => void
  accountNameB: string
  setAccountNameB: (name: string) => void
  swapAccounts: () => void
  /** Account A's files in the current selection, each paired with where it lands in account B.
   * Empty when either account is unset or account A has none of the selected files. */
  copyItems: CopyItem[]
  /** Set when the picker is on "EllesmereUI CDM & Click Cast (per spec)": the two accounts'
   * EllesmereUI.lua paths (null when that account has none). copyItems is empty then. */
  ellesmereSpecFiles: { source: string | null; destination: string | null } | null
  /** Set when the picker is on "Zerpy Profiles & Characters": each such addon account A or B has
   * a file for. copyItems is empty then. */
  zerpyProfileFiles: ZerpyProfileFiles[] | null
  settingsOpen: boolean
  openSettings: () => void
  closeSettings: () => void
  accountMeta: AccountMetaMap
  saveAccountMeta: (next: AccountMetaMap) => Promise<void>
  labelForAccount: (accountName: string) => AccountLabel
  sortedAccounts: (accounts: DiscoveredAccounts['accounts']) => DiscoveredAccounts['accounts']
}

const CopyContext = createContext<CopyContextValue | null>(null)

/** Best-effort default when the user has never picked a flavor before: prefer whichever
 * discovered flavor folder is the Anniversary/Classic Era one, since that's what this app's
 * primary user actually plays - falls back to the first discovered flavor otherwise. Only
 * used once; any real choice (including this default, once shown) is persisted afterwards. */
function guessDefaultFlavor(options: WowFlavorOption[]): string | null {
  if (options.length === 0) return null
  const era = options.find((o) => o.flavor.toLowerCase().includes('classic_era'))
  return (era ?? options[0])!.flavor
}

function basename(path: string): string {
  return path.split(/[/\\]/).pop() ?? path
}

/** `dir` comes from the main process (an OS-native absolute path), so join using whichever
 * separator it already uses rather than assuming the renderer's own platform. */
function joinPath(dir: string, fileName: string): string {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/'
  return dir.endsWith(sep) ? `${dir}${fileName}` : `${dir}${sep}${fileName}`
}

export function CopyProvider({ children }: { children: React.ReactNode }) {
  const [wowRoot, setWowRoot] = useState<string | null>(null)
  const [accounts, setAccounts] = useState<DiscoveredAccounts | null>(null)
  const [loadingAccounts, setLoadingAccounts] = useState(false)
  const [flavorPreference, setFlavorPreference] = useState<string | null>(null)
  const [selectedFlavor, setSelectedFlavorState] = useState<string | null>(null)
  const [selectedAddonId, setSelectedAddonIdState] = useState<string>('')
  const [checkedAddonIds, setCheckedAddonIds] = useState<string[]>([])
  const [savedGroups, setSavedGroups] = useState<SavedAddonGroup[]>([])
  const [accountNameA, setAccountNameAState] = useState<string>('')
  const [accountNameB, setAccountNameBState] = useState<string>('')
  const [accountMeta, setAccountMetaState] = useState<AccountMetaMap>({})
  const [settingsOpen, setSettingsOpen] = useState(false)

  const flavorOptions = useMemo<WowFlavorOption[]>(() => {
    if (!accounts) return []
    const byFlavor = new Map<string, string>()
    for (const account of accounts.accounts) byFlavor.set(account.flavor, account.flavorLabel)
    return Array.from(byFlavor, ([flavor, label]) => ({ flavor, label }))
  }, [accounts])

  const setSelectedFlavor = useCallback((flavor: string) => {
    setSelectedFlavorState(flavor)
    void invoke('wow:setFlavorPreference', flavor)
  }, [])

  useEffect(() => {
    if (flavorOptions.length === 0) return
    if (flavorPreference && flavorOptions.some((o) => o.flavor === flavorPreference)) {
      setSelectedFlavorState(flavorPreference)
      return
    }
    if (selectedFlavor && flavorOptions.some((o) => o.flavor === selectedFlavor)) return
    setSelectedFlavorState(guessDefaultFlavor(flavorOptions))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flavorOptions, flavorPreference])

  const refreshAccounts = useCallback(async () => {
    setLoadingAccounts(true)
    try {
      const discovered = await invoke('wow:discover', undefined)
      setAccounts(discovered)
    } finally {
      setLoadingAccounts(false)
    }
  }, [])

  // Persist addon/account-A/account-B selection as one object - fire-and-forget, same pattern
  // as setSelectedFlavor, so re-launching the app lands back on the same pair.
  const persistSelection = useCallback((addonId: string, a: string, b: string) => {
    if (!addonId && !a && !b) return
    void invoke('selection:setPreference', { addonId, accountA: a, accountB: b })
  }, [])

  const setSelectedAddonId = useCallback(
    (addonId: string) => {
      setSelectedAddonIdState(addonId)
      persistSelection(addonId, accountNameA, accountNameB)
    },
    [accountNameA, accountNameB, persistSelection]
  )
  const setAccountNameA = useCallback(
    (name: string) => {
      setAccountNameAState(name)
      persistSelection(selectedAddonId, name, accountNameB)
    },
    [selectedAddonId, accountNameB, persistSelection]
  )
  const setAccountNameB = useCallback(
    (name: string) => {
      setAccountNameBState(name)
      persistSelection(selectedAddonId, accountNameA, name)
    },
    [selectedAddonId, accountNameA, persistSelection]
  )
  const swapAccounts = useCallback(() => {
    setAccountNameAState(accountNameB)
    setAccountNameBState(accountNameA)
    persistSelection(selectedAddonId, accountNameB, accountNameA)
  }, [accountNameA, accountNameB, selectedAddonId, persistSelection])

  useEffect(() => {
    void (async () => {
      const [root, savedFlavor, savedSelection, savedAccountMeta, storedGroups] = await Promise.all([
        invoke('wow:getRoot', undefined),
        invoke('wow:getFlavorPreference', undefined),
        invoke('selection:getPreference', undefined),
        invoke('settings:getAccountMeta', undefined),
        invoke('groups:get', undefined)
      ])
      setWowRoot(root)
      setSavedGroups(storedGroups)
      setFlavorPreference(savedFlavor)
      setAccountMetaState(savedAccountMeta)
      if (savedSelection) {
        setSelectedAddonIdState(savedSelection.addonId)
        setAccountNameAState(savedSelection.accountA)
        setAccountNameBState(savedSelection.accountB)
      }
      if (root) await refreshAccounts()
    })()
  }, [refreshAccounts])

  const chooseWowRoot = useCallback(async () => {
    const chosen = await invoke('wow:chooseRoot', undefined)
    if (chosen) {
      setWowRoot(chosen)
      await refreshAccounts()
    }
  }, [refreshAccounts])

  // The first tick starts from whatever the dropdown already shows as ticked - the selected saved
  // group's addons, a predefined group, or the single selected addon - rather than from nothing.
  // A predefined group stays a group (not its member files), so its copy rules, like EllesmereUI
  // keeping B's per-spec setups, still apply. No group itself is ever changed by this.
  const toggleCheckedAddon = useCallback(
    (addonId: string) => {
      setCheckedAddonIds((prev) => {
        let base = prev
        if (base.length === 0) {
          const saved = savedGroups.find((g) => g.id === selectedAddonId)
          if (saved) base = saved.addonIds
          else if (selectedAddonId && selectedAddonId !== ELLESMERE_SPECS_ID && selectedAddonId !== ZERPY_PROFILES_ID) {
            base = [selectedAddonId]
          }
        }
        return base.includes(addonId) ? base.filter((id) => id !== addonId) : [...base, addonId]
      })
    },
    [savedGroups, selectedAddonId]
  )
  const clearCheckedAddons = useCallback(() => setCheckedAddonIds([]), [])

  const saveCheckedAsGroup = useCallback(
    async (name: string) => {
      const group: SavedAddonGroup = { id: `${SAVED_GROUP_ID_PREFIX}${crypto.randomUUID()}`, name, addonIds: checkedAddonIds }
      const next = [...savedGroups, group]
      setSavedGroups(next)
      setCheckedAddonIds([])
      setSelectedAddonId(group.id)
      await invoke('groups:set', next)
    },
    [checkedAddonIds, savedGroups, setSelectedAddonId]
  )

  const deleteSavedGroup = useCallback(
    async (id: string) => {
      const next = savedGroups.filter((g) => g.id !== id)
      setSavedGroups(next)
      // Clearing the selection lets CopyScreen fall back to the default addon.
      if (selectedAddonId === id) setSelectedAddonId('')
      await invoke('groups:set', next)
    },
    [savedGroups, selectedAddonId, setSelectedAddonId]
  )

  const selectedGroup = useMemo<AddonGroup | null>(() => {
    if (checkedAddonIds.length > 0) {
      const label = `${checkedAddonIds.length} ${checkedAddonIds.length === 1 ? 'addon' : 'addons'}`
      return groupFromAddonIds(CHECKED_GROUP_ID, label, checkedAddonIds)
    }
    const saved = savedGroups.find((g) => g.id === selectedAddonId)
    if (saved) return groupFromAddonIds(saved.id, saved.name, saved.addonIds)
    return findAddonGroup(selectedAddonId) ?? null
  }, [checkedAddonIds, selectedAddonId, savedGroups])

  const specMode = checkedAddonIds.length === 0 && selectedAddonId === ELLESMERE_SPECS_ID
  const zerpyMode = checkedAddonIds.length === 0 && selectedAddonId === ZERPY_PROFILES_ID

  const matchesSelection = useCallback(
    (addonId: string) =>
      selectedGroup
        ? selectedGroup.matches(addonId)
        : specMode
          ? addonId === ELLESMERE_ADDON_ID
          : zerpyMode
            ? isZerpyProfileAddon(addonId)
            : addonId === selectedAddonId,
    [selectedGroup, selectedAddonId, specMode, zerpyMode]
  )

  const ellesmereSpecFiles = useMemo(() => {
    if (!specMode) return null
    const fileFor = (accountName: string) =>
      accounts?.accounts
        .find((a) => a.flavor === selectedFlavor && a.accountName === accountName)
        ?.files.find((f) => f.addonId === ELLESMERE_ADDON_ID)?.filePath ?? null
    return { source: accountNameA ? fileFor(accountNameA) : null, destination: accountNameB ? fileFor(accountNameB) : null }
  }, [specMode, accounts, selectedFlavor, accountNameA, accountNameB])

  const zerpyProfileFiles = useMemo<ZerpyProfileFiles[] | null>(() => {
    if (!zerpyMode) return null
    const accountFiles = (accountName: string) =>
      accountName
        ? (accounts?.accounts.find((a) => a.flavor === selectedFlavor && a.accountName === accountName)?.files ?? [])
        : []
    const filesA = accountFiles(accountNameA)
    const filesB = accountFiles(accountNameB)
    return ZERPY_PROFILE_ADDON_IDS.map((addonId) => ({
      addonId,
      label: ZERPY_PROFILE_ADDONS[addonId]!.label,
      source: filesA.find((f) => f.addonId === addonId)?.filePath ?? null,
      destination: filesB.find((f) => f.addonId === addonId)?.filePath ?? null
    })).filter((f) => f.source || f.destination)
  }, [zerpyMode, accounts, selectedFlavor, accountNameA, accountNameB])

  const copyItems = useMemo<CopyItem[]>(() => {
    if (specMode || zerpyMode || !accountNameA || !accountNameB) return []
    const accountA = accounts?.accounts.find((a) => a.flavor === selectedFlavor && a.accountName === accountNameA)
    const accountB = accounts?.accounts.find((a) => a.flavor === selectedFlavor && a.accountName === accountNameB)
    if (!accountA || !accountB?.savedVariablesDir) return []
    return accountA.files
      .filter((f) => matchesSelection(f.addonId))
      .map((f) => {
        // Reuse account B's real path when it already has the file, so a filename that differs
        // only in case still overwrites it rather than landing beside it.
        const existing = accountB.files.find((b) => b.addonId === f.addonId)
        return {
          addonId: f.addonId,
          source: f.filePath,
          destination: existing?.filePath ?? joinPath(accountB.savedVariablesDir, basename(f.filePath)),
          overwrites: Boolean(existing),
          keepDestinationSpecData: Boolean(selectedGroup?.keepsEllesmereSpecData) && f.addonId === ELLESMERE_ADDON_ID,
          keepDestinationProfiles: isZerpyProfileAddon(f.addonId)
        }
      })
      .sort((x, y) => basename(x.source).localeCompare(basename(y.source)))
  }, [specMode, zerpyMode, matchesSelection, selectedGroup, accountNameA, accountNameB, accounts, selectedFlavor])

  const openSettings = useCallback(() => setSettingsOpen(true), [])
  const closeSettings = useCallback(() => setSettingsOpen(false), [])

  const saveAccountMeta = useCallback(async (next: AccountMetaMap) => {
    setAccountMetaState(next)
    await invoke('settings:setAccountMeta', next)
  }, [])

  const labelForAccount = useCallback(
    (accountName: string): AccountLabel => {
      const meta = accountMeta[accountName]
      if (meta?.name) return { label: meta.name, sub: accountName }
      return { label: accountName }
    },
    [accountMeta]
  )

  const sortedAccounts = useCallback(
    (list: DiscoveredAccounts['accounts']): DiscoveredAccounts['accounts'] => {
      return list
        .map((account, index) => ({ account, index }))
        .sort((x, y) => {
          const favX = accountMeta[x.account.accountName]?.favorite ? 0 : 1
          const favY = accountMeta[y.account.accountName]?.favorite ? 0 : 1
          if (favX !== favY) return favX - favY
          return x.index - y.index
        })
        .map((x) => x.account)
    },
    [accountMeta]
  )

  return (
    <CopyContext.Provider
      value={{
        wowRoot,
        accounts,
        loadingAccounts,
        chooseWowRoot,
        refreshAccounts,
        flavorOptions,
        selectedFlavor,
        setSelectedFlavor,
        selectedAddonId,
        setSelectedAddonId,
        checkedAddonIds,
        toggleCheckedAddon,
        clearCheckedAddons,
        savedGroups,
        saveCheckedAsGroup,
        deleteSavedGroup,
        selectedGroup,
        matchesSelection,
        accountNameA,
        setAccountNameA,
        accountNameB,
        setAccountNameB,
        swapAccounts,
        copyItems,
        ellesmereSpecFiles,
        zerpyProfileFiles,
        settingsOpen,
        openSettings,
        closeSettings,
        accountMeta,
        saveAccountMeta,
        labelForAccount,
        sortedAccounts
      }}
    >
      {children}
    </CopyContext.Provider>
  )
}

export function useCopy(): CopyContextValue {
  const ctx = useContext(CopyContext)
  if (!ctx) throw new Error('useCopy must be used within a CopyProvider')
  return ctx
}
