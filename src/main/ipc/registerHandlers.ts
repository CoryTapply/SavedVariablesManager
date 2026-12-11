import { registerFileHandlers } from './files'
import { registerAccountHandlers } from './accounts'
import { registerSettingsHandlers } from './settings'
import { registerEllesmereHandlers } from './ellesmere'
import { registerZerpyHandlers } from './zerpy'

export function registerIpcHandlers(): void {
  registerFileHandlers()
  registerAccountHandlers()
  registerSettingsHandlers()
  registerEllesmereHandlers()
  registerZerpyHandlers()
}
