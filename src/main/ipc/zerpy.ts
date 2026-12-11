import { readFileSync, statSync } from 'node:fs'
import { ipcMain } from 'electron'
import type { ZerpyCopyProfilesRequest, ZerpyCopyProfilesResponse, ZerpyInspectResponse } from '@shared/ipcContract'
import type { ZerpyProfilesSummary } from '@shared/zerpyProfiles'
import { copyZerpyProfiles, summarizeZerpyProfiles } from '../zerpy/profileCopy'
import { backupFile, writeFileAtomic } from './files'

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** latin1 keeps the splice and write-back byte-exact - see ellesmere/luaTable.ts. */
function readLatin1(path: string): string {
  return readFileSync(path, 'latin1')
}

const summaryCache = new Map<string, { mtimeMs: number; size: number; summary: ZerpyProfilesSummary }>()

export function registerZerpyHandlers(): void {
  ipcMain.handle(
    'zerpy:inspect',
    async (_event, req: { path: string; addonId: string }): Promise<ZerpyInspectResponse> => {
      try {
        const stat = statSync(req.path)
        const cacheKey = `${req.addonId}\n${req.path}`
        const cached = summaryCache.get(cacheKey)
        if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return { ok: true, summary: cached.summary }
        const summary = summarizeZerpyProfiles(readLatin1(req.path), req.addonId)
        summaryCache.set(cacheKey, { mtimeMs: stat.mtimeMs, size: stat.size, summary })
        return { ok: true, summary }
      } catch (err) {
        return { ok: false, message: errorMessage(err) }
      }
    }
  )

  ipcMain.handle(
    'zerpy:copyProfiles',
    async (_event, req: ZerpyCopyProfilesRequest): Promise<ZerpyCopyProfilesResponse> => {
      try {
        if (req.source === req.destination) throw new Error('Account A and account B are the same file')
        const outcome = copyZerpyProfiles(readLatin1(req.source), readLatin1(req.destination), req.addonId, {
          profiles: req.profiles,
          characters: req.characters
        })
        const copiedAny = Object.keys(outcome.copiedProfiles).length > 0 || outcome.copiedCharacters > 0
        if (!copiedAny) throw new Error('Account A has nothing to copy for the chosen profiles')

        const backupPath = backupFile(req.destination, `${req.addonId}-profiles`, req.destinationAccountName)
        writeFileAtomic(req.destination, outcome.text)
        summaryCache.delete(`${req.addonId}\n${req.destination}`)
        return {
          ok: true,
          backupPath,
          copiedProfiles: outcome.copiedProfiles,
          skippedProfiles: outcome.skippedProfiles,
          copiedCharacters: outcome.copiedCharacters
        }
      } catch (err) {
        return { ok: false, message: errorMessage(err) }
      }
    }
  )
}
