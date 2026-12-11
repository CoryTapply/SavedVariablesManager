import type {
  AccountMetaMap,
  AccountServerCharacters,
  DiscoveredAccounts,
  SavedAddonGroup,
  SelectionPreference
} from './addonTypes'
import type { ZerpyProfileSelection, ZerpyProfilesSummary } from './zerpyProfiles'

export interface CopyFileRequest {
  source: string
  destination: string
  overwrite: boolean
}

export type CopyFileResponse =
  | { ok: true }
  | { ok: false; reason: 'exists' }
  | { ok: false; reason: 'error'; message: string }

export interface CopyAddonFileRequest {
  /** Account A's file for the shared addon - copied as-is. */
  source: string
  /** Account B's file for the shared addon - overwritten. */
  destination: string
  /** Used to name the backup of `destination`'s prior contents, e.g. `weakauras`. */
  addonId: string
  /** Account B's account folder name, e.g. `1234567890#5` - the backup is named from its `#N` suffix. */
  destinationAccountName: string
  /** For EllesmereUI.lua: copy A's file but keep B's per-spec CDM and click cast bindings
   * (see copyEllesmereKeepingSpecData). */
  keepDestinationSpecData?: boolean
  /** For the Zerpy addons in ZERPY_PROFILE_ADDONS: copy A's addon settings but keep B's profiles
   * and character settings (see copyZerpyKeepingProfiles). */
  keepDestinationProfiles?: boolean
}

export type CopyAddonFileResponse =
  | { ok: true; backupPath: string | null }
  | { ok: false; reason: 'error'; message: string }

/** What can be copied per spec inside EllesmereUI.lua - see src/main/ellesmere/specCopy.ts. */
export type EllesmereSpecPart = 'cdm' | 'clickCast'

export interface EllesmereSpecSummary {
  specId: number
  /** Profile this spec's Cooldown Manager data lives in (usually the active profile). */
  cdmProfile: string | null
  hasCdm: boolean
  /** Number of click cast bindings for this spec, or null when it has none set up. */
  clickCastBindings: number | null
  /** Custom CDM bars (`custom_...`) this spec puts spells on - they must exist in the
   * destination's profile too, or those spells have nowhere to show. */
  customBars: string[]
  /** Class recorded by a character whose last spec was this one, when SPEC_INFO doesn't know it. */
  classToken: string | null
}

export interface EllesmereFileSummary {
  activeProfile: string | null
  specs: EllesmereSpecSummary[]
  /** Custom CDM bar keys defined in each profile any spec uses. */
  customBarsByProfile: Record<string, string[]>
}

export type EllesmereInspectResponse =
  | { ok: true; summary: EllesmereFileSummary }
  | { ok: false; message: string }

export interface EllesmereCopySpecsRequest {
  /** Account A's EllesmereUI.lua - only read. */
  source: string
  /** Account B's EllesmereUI.lua - backed up, then rewritten with the chosen specs replaced. */
  destination: string
  destinationAccountName: string
  specIds: number[]
  parts: EllesmereSpecPart[]
}

export type EllesmereCopySpecsResponse =
  | {
      ok: true
      backupPath: string
      copied: Array<{ specId: number; part: EllesmereSpecPart }>
      skipped: Array<{ specId: number; part: EllesmereSpecPart }>
    }
  | { ok: false; message: string }

export type ZerpyInspectResponse =
  | { ok: true; summary: ZerpyProfilesSummary }
  | { ok: false; message: string }

export interface ZerpyCopyProfilesRequest {
  /** Account A's file - only read. */
  source: string
  /** Account B's file - backed up, then rewritten with the chosen profiles/characters merged in. */
  destination: string
  destinationAccountName: string
  addonId: string
  profiles: ZerpyProfileSelection
  characters: boolean
}

export type ZerpyCopyProfilesResponse =
  | {
      ok: true
      backupPath: string
      copiedProfiles: Record<string, string[]>
      skippedProfiles: Record<string, string[]>
      copiedCharacters: number
    }
  | { ok: false; message: string }

export interface IpcContract {
  'app:getVersion': { request: void; response: string }
  'wow:getRoot': { request: void; response: string | null }
  'wow:chooseRoot': { request: void; response: string | null }
  'wow:discover': { request: void; response: DiscoveredAccounts | null }
  'wow:listAccountCharacters': { request: { accountDir: string }; response: AccountServerCharacters[] }
  'wow:getFlavorPreference': { request: void; response: string | null }
  'wow:setFlavorPreference': { request: string | null; response: void }
  'file:pickSaveDestination': { request: { defaultPath?: string }; response: string | null }
  'file:exists': { request: { path: string }; response: boolean }
  'file:copy': { request: CopyFileRequest; response: CopyFileResponse }
  'file:copyAddonFile': { request: CopyAddonFileRequest; response: CopyAddonFileResponse }
  'file:showInFolder': { request: { path: string }; response: void }
  'ellesmere:inspect': { request: { path: string }; response: EllesmereInspectResponse }
  'ellesmere:copySpecs': { request: EllesmereCopySpecsRequest; response: EllesmereCopySpecsResponse }
  'zerpy:inspect': { request: { path: string; addonId: string }; response: ZerpyInspectResponse }
  'zerpy:copyProfiles': { request: ZerpyCopyProfilesRequest; response: ZerpyCopyProfilesResponse }
  'settings:getBackupsDir': { request: void; response: string }
  'settings:chooseBackupsDir': { request: void; response: string | null }
  'settings:getAccountMeta': { request: void; response: AccountMetaMap }
  'settings:setAccountMeta': { request: AccountMetaMap; response: void }
  'selection:getPreference': { request: void; response: SelectionPreference | null }
  'selection:setPreference': { request: SelectionPreference; response: void }
  'groups:get': { request: void; response: SavedAddonGroup[] }
  'groups:set': { request: SavedAddonGroup[]; response: void }
}

export type IpcChannel = keyof IpcContract
