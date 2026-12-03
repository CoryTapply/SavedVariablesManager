import { app } from 'electron'
import { join } from 'node:path'
import Store from 'electron-store'
import type { AccountMetaMap, SavedAddonGroup, SelectionPreference } from '@shared/addonTypes'

interface StoreSchema {
  wowRoot: string | null
  flavorPreference: string | null
  backupsDir: string | null
  accountMeta: AccountMetaMap
  selectionPreference: SelectionPreference | null
  addonGroups: SavedAddonGroup[]
}

export const appStore = new Store<StoreSchema>({
  defaults: {
    wowRoot: null,
    flavorPreference: null,
    backupsDir: null,
    accountMeta: {},
    selectionPreference: null,
    addonGroups: []
  }
})

export function getWowRoot(): string | null {
  return appStore.get('wowRoot')
}

export function setWowRoot(path: string | null): void {
  appStore.set('wowRoot', path)
}

export function getFlavorPreference(): string | null {
  return appStore.get('flavorPreference')
}

export function setFlavorPreference(flavor: string | null): void {
  appStore.set('flavorPreference', flavor)
}

/** Falls back to `userData/backups` until the user picks a location of their own. */
export function getDefaultBackupsDir(): string {
  return join(app.getPath('userData'), 'backups')
}

export function getBackupsDir(): string {
  return appStore.get('backupsDir') ?? getDefaultBackupsDir()
}

export function setBackupsDir(path: string | null): void {
  appStore.set('backupsDir', path)
}

export function getAccountMeta(): AccountMetaMap {
  return appStore.get('accountMeta')
}

export function setAccountMeta(next: AccountMetaMap): void {
  appStore.set('accountMeta', next)
}

export function getSelectionPreference(): SelectionPreference | null {
  return appStore.get('selectionPreference')
}

export function setSelectionPreference(next: SelectionPreference): void {
  appStore.set('selectionPreference', next)
}

export function getAddonGroups(): SavedAddonGroup[] {
  return appStore.get('addonGroups')
}

export function setAddonGroups(next: SavedAddonGroup[]): void {
  appStore.set('addonGroups', next)
}
