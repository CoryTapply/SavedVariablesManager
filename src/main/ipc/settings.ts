import { app, ipcMain, dialog, BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type { AccountMetaMap, SavedAddonGroup, SelectionPreference } from '@shared/addonTypes'
import {
  getBackupsDir,
  setBackupsDir,
  getAccountMeta,
  setAccountMeta,
  getSelectionPreference,
  setSelectionPreference,
  getAddonGroups,
  setAddonGroups
} from './store'

function windowFor(event: IpcMainInvokeEvent): BrowserWindow | undefined {
  return BrowserWindow.fromWebContents(event.sender) ?? undefined
}

export function registerSettingsHandlers(): void {
  ipcMain.handle('app:getVersion', async () => app.getVersion())

  ipcMain.handle('settings:getBackupsDir', async () => getBackupsDir())

  ipcMain.handle('settings:chooseBackupsDir', async (event) => {
    const result = await dialog.showOpenDialog(windowFor(event) as BrowserWindow, {
      title: 'Choose a folder for backups',
      defaultPath: getBackupsDir(),
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const chosen = result.filePaths[0] ?? null
    if (chosen) setBackupsDir(chosen)
    return chosen
  })

  ipcMain.handle('settings:getAccountMeta', async () => getAccountMeta())

  ipcMain.handle('settings:setAccountMeta', async (_event, next: AccountMetaMap) => {
    setAccountMeta(next)
  })

  ipcMain.handle('selection:getPreference', async () => getSelectionPreference())

  ipcMain.handle('selection:setPreference', async (_event, next: SelectionPreference) => {
    setSelectionPreference(next)
  })

  ipcMain.handle('groups:get', async () => getAddonGroups())

  ipcMain.handle('groups:set', async (_event, next: SavedAddonGroup[]) => {
    setAddonGroups(next)
  })
}
