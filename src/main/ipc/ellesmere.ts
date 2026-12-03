import { readFileSync, statSync } from 'node:fs'
import { ipcMain } from 'electron'
import type {
  EllesmereCopySpecsRequest,
  EllesmereCopySpecsResponse,
  EllesmereFileSummary,
  EllesmereInspectResponse
} from '@shared/ipcContract'
import { copyEllesmereSpecs, summarizeEllesmere } from '../ellesmere/specCopy'
import { backupFile, writeFileAtomic } from './files'

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** latin1 maps bytes 1:1 to characters, so the splice and write-back are byte-exact - see
 * luaTable.ts. */
function readLatin1(path: string): string {
  return readFileSync(path, 'latin1')
}

// The files are ~2 MB; the picker inspects both accounts on every account switch.
const summaryCache = new Map<string, { mtimeMs: number; size: number; summary: EllesmereFileSummary }>()

export function registerEllesmereHandlers(): void {
  ipcMain.handle('ellesmere:inspect', async (_event, req: { path: string }): Promise<EllesmereInspectResponse> => {
    try {
      const stat = statSync(req.path)
      const cached = summaryCache.get(req.path)
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return { ok: true, summary: cached.summary }
      const summary = summarizeEllesmere(readLatin1(req.path))
      summaryCache.set(req.path, { mtimeMs: stat.mtimeMs, size: stat.size, summary })
      return { ok: true, summary }
    } catch (err) {
      return { ok: false, message: errorMessage(err) }
    }
  })

  ipcMain.handle(
    'ellesmere:copySpecs',
    async (_event, req: EllesmereCopySpecsRequest): Promise<EllesmereCopySpecsResponse> => {
      try {
        if (req.source === req.destination) throw new Error('Account A and account B are the same file')
        const destText = readLatin1(req.destination)
        const outcome = copyEllesmereSpecs(readLatin1(req.source), destText, req.specIds, req.parts)
        if (outcome.copied.length === 0) throw new Error('Account A has nothing to copy for the chosen specs')

        const backupPath = backupFile(req.destination, 'ellesmereui-specs', req.destinationAccountName)
        writeFileAtomic(req.destination, outcome.text)
        summaryCache.delete(req.destination)
        return { ok: true, backupPath, copied: outcome.copied, skipped: outcome.skipped }
      } catch (err) {
        return { ok: false, message: errorMessage(err) }
      }
    }
  )
}
