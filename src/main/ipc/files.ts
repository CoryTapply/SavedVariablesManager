import { existsSync, copyFileSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync, constants } from 'node:fs'
import { join, dirname } from 'node:path'
import { ipcMain, dialog, shell, BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type { CopyFileRequest, CopyFileResponse, CopyAddonFileRequest, CopyAddonFileResponse } from '@shared/ipcContract'
import { getBackupsDir } from './store'
import { copyEllesmereKeepingSpecData } from '../ellesmere/specCopy'
import { copyZerpyKeepingProfiles } from '../zerpy/profileCopy'

function windowFor(event: IpcMainInvokeEvent): BrowserWindow | undefined {
  return BrowserWindow.fromWebContents(event.sender) ?? undefined
}

/** Account folders under `WTF/Account` are named like `1234567890#5` for a numbered game
 * account - kept in full (not just the `#N` suffix) so backups from different accounts never
 * collide on the same short name. */
function accountBackupSuffix(accountName: string): string {
  return accountName.replace(/[^A-Za-z0-9_-]/g, '_') || 'account'
}

/** `2026-09-11_14-30-05` - readable, sorts correctly, and avoids `:` (invalid in Windows
 * filenames). Local time, since that's what the player backing up the file expects to see. */
function backupTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
}

/** Copies `destination` into the backups folder before it gets overwritten, named after the
 * addon, the account it belongs to and the time. */
export function backupFile(destination: string, addonId: string, accountName: string): string {
  const backupsDir = getBackupsDir()
  mkdirSync(backupsDir, { recursive: true })
  const backupPath = join(
    backupsDir,
    `${addonId}_${accountBackupSuffix(accountName)}_${backupTimestamp(new Date())}.lua`
  )
  copyFileSync(destination, backupPath)
  return backupPath
}

/** Writes beside the file and renames over it, so a failure part-way never leaves a truncated
 * file behind. `latin1` keeps SavedVariables bytes exact - see ellesmere/luaTable.ts. */
export function writeFileAtomic(path: string, text: string): void {
  const tempPath = `${path}.svm-tmp`
  try {
    writeFileSync(tempPath, text, 'latin1')
    renameSync(tempPath, path)
  } catch (err) {
    try {
      unlinkSync(tempPath)
    } catch {
      // nothing to clean up
    }
    throw err
  }
}

export function registerFileHandlers(): void {
  ipcMain.handle('file:pickSaveDestination', async (event, req: { defaultPath?: string }) => {
    const result = await dialog.showSaveDialog(windowFor(event) as BrowserWindow, {
      title: 'Choose destination',
      defaultPath: req.defaultPath,
      filters: [{ name: 'Lua SavedVariables', extensions: ['lua'] }]
    })
    if (result.canceled || !result.filePath) return null
    return result.filePath
  })

  ipcMain.handle('file:exists', async (_event, req: { path: string }) => {
    return existsSync(req.path)
  })

  ipcMain.handle('file:copy', async (_event, req: CopyFileRequest): Promise<CopyFileResponse> => {
    try {
      const flag = req.overwrite ? 0 : constants.COPYFILE_EXCL
      copyFileSync(req.source, req.destination, flag)
      return { ok: true }
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException
      if (nodeErr.code === 'EEXIST') return { ok: false, reason: 'exists' }
      return { ok: false, reason: 'error', message: nodeErr.message ?? String(err) }
    }
  })

  ipcMain.handle('file:copyAddonFile', async (_event, req: CopyAddonFileRequest): Promise<CopyAddonFileResponse> => {
    try {
      let backupPath: string | null = null
      if (req.keepDestinationSpecData || req.keepDestinationProfiles) {
        // Merge first: if either file can't be read or the result fails verification, nothing
        // is backed up or written.
        const destExists = existsSync(req.destination)
        const sourceText = readFileSync(req.source, 'latin1')
        const destText = destExists ? readFileSync(req.destination, 'latin1') : null
        const merged = req.keepDestinationSpecData
          ? copyEllesmereKeepingSpecData(sourceText, destText)
          : copyZerpyKeepingProfiles(sourceText, destText, req.addonId)
        if (destExists) backupPath = backupFile(req.destination, req.addonId, req.destinationAccountName)
        else mkdirSync(dirname(req.destination), { recursive: true })
        writeFileAtomic(req.destination, merged)
        return { ok: true, backupPath }
      }
      if (existsSync(req.destination)) {
        backupPath = backupFile(req.destination, req.addonId, req.destinationAccountName)
      } else {
        mkdirSync(dirname(req.destination), { recursive: true })
      }
      copyFileSync(req.source, req.destination)
      return { ok: true, backupPath }
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException
      return { ok: false, reason: 'error', message: nodeErr.message ?? String(err) }
    }
  })

  ipcMain.handle('file:showInFolder', async (_event, req: { path: string }) => {
    shell.showItemInFolder(req.path)
  })
}
