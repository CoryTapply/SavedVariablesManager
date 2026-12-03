import { registerFileHandlers } from './files'
import { registerAccountHandlers } from './accounts'
import { registerSettingsHandlers } from './settings'

export function registerIpcHandlers(): void {
  registerFileHandlers()
  registerAccountHandlers()
  registerSettingsHandlers()
}
