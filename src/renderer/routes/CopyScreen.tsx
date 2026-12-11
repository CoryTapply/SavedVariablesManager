import React, { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/buttons/Button'
import { EmptyState } from '../components/feedback/EmptyState'
import { Toast, ToastStack } from '../components/feedback/Toast'
import { IconButton } from '../components/buttons/IconButton'
import { CogIcon } from '../components/icons/Cog'
import { Badge } from '../components/data/Badge'
import { CommandBar } from '../components/app/CommandBar'
import { FlavorSelect } from '../components/app/FlavorSelect'
import { SaveGroupDialog } from '../components/app/SaveGroupDialog'
import { EllesmereSpecPanel, specLabel } from '../components/app/EllesmereSpecPanel'
import { useEllesmereSpecs } from '../state/useEllesmereSpecs'
import { ZerpyProfilePanel } from '../components/app/ZerpyProfilePanel'
import { useZerpyProfiles } from '../state/useZerpyProfiles'
import { useCopy } from '../state/CopyContext'
import { computeAddonOptions } from '../lib/addonPriority'
import { accountSuffix } from '../lib/format'
import { invoke } from '../lib/ipc'
import type { DiscoveredAccounts } from '@shared/addonTypes'

const COPY_TOAST_DURATION_MS = 8000

interface CopyToast {
  tone: 'success' | 'danger'
  title: string
  body: React.ReactNode
  /** File to reveal in Finder/Explorer when the toast is clicked - the backup file when one was
   * made, otherwise the freshly-copied destination file. Null when the copy failed. */
  revealPath: string | null
}

function basename(path: string): string {
  return path.split(/[/\\]/).pop() ?? path
}

/** The app's single screen: pick an addon (or several) and two accounts, see which files will
 * be written, then Copy A → B. Every overwritten file is backed up first by the main process. */
export function CopyScreen() {
  const {
    wowRoot,
    accounts,
    flavorOptions,
    selectedFlavor,
    setSelectedFlavor,
    accountNameA,
    setAccountNameA,
    accountNameB,
    setAccountNameB,
    swapAccounts,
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
    copyItems,
    ellesmereSpecFiles,
    zerpyProfileFiles,
    openSettings,
    labelForAccount,
    sortedAccounts,
    refreshAccounts
  } = useCopy()

  const [copying, setCopying] = useState(false)
  const [copyToast, setCopyToast] = useState<CopyToast | null>(null)
  const [savingGroup, setSavingGroup] = useState(false)

  const visibleAccounts = useMemo<DiscoveredAccounts | null>(() => {
    if (!accounts) return null
    const filtered = selectedFlavor ? accounts.accounts.filter((a) => a.flavor === selectedFlavor) : accounts.accounts
    return { ...accounts, accounts: sortedAccounts(filtered) }
  }, [accounts, selectedFlavor, sortedAccounts])

  const addonOptions = useMemo(() => computeAddonOptions(visibleAccounts), [visibleAccounts])
  const selectedAddonLabel = useMemo(
    () =>
      (checkedAddonIds.length > 0 ? selectedGroup?.label : undefined) ??
      savedGroups.find((g) => g.id === selectedAddonId)?.name ??
      addonOptions.cards.find((c) => c.addonId === selectedAddonId)?.label ??
      addonOptions.rest.find((a) => a.addonId === selectedAddonId)?.displayName ??
      'addon',
    [addonOptions, selectedAddonId, checkedAddonIds, selectedGroup, savedGroups]
  )

  // Default to the first (highest-priority) addon card once accounts finish loading, so the
  // common case (WeakAuras) needs no extra click - unless a prior session already picked one
  // (restored via selection:getPreference).
  useEffect(() => {
    if (selectedAddonId) return
    if (addonOptions.cards.length > 0) setSelectedAddonId(addonOptions.cards[0]!.addonId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addonOptions, selectedAddonId])

  const specs = useEllesmereSpecs(ellesmereSpecFiles)
  const specMode = ellesmereSpecFiles !== null
  const zerpy = useZerpyProfiles(zerpyProfileFiles)
  const zerpyMode = zerpyProfileFiles !== null

  const sameAccount = Boolean(accountNameA) && accountNameA === accountNameB
  const canCopy =
    !sameAccount &&
    !copying &&
    (specMode
      ? Boolean(ellesmereSpecFiles?.source && ellesmereSpecFiles.destination) &&
        !specs.loading &&
        !specs.error &&
        specs.parts.length > 0 &&
        specs.selectedSpecIds.length > 0
      : zerpyMode
        ? !zerpy.loading && zerpy.copyable.length > 0
        : copyItems.length > 0)

  const accountHasSelectedFile = (accountName: string) =>
    Boolean(visibleAccounts?.accounts.find((a) => a.accountName === accountName)?.files.some((f) => matchesSelection(f.addonId)))
  const hasFileA = accountHasSelectedFile(accountNameA)
  const hasFileB = accountHasSelectedFile(accountNameB)

  useEffect(() => {
    if (!copyToast) return
    const timer = setTimeout(() => setCopyToast(null), COPY_TOAST_DURATION_MS)
    return () => clearTimeout(timer)
  }, [copyToast])

  /** One `file:copyAddonFile` call per file so every overwritten file gets its own backup.
   * Keeps going past a failure and reports them all. */
  const handleCopy = async () => {
    if (!canCopy || !accountNameB) return
    if (specMode) {
      await handleSpecCopy()
      return
    }
    if (zerpyMode) {
      await handleZerpyCopy()
      return
    }
    setCopying(true)
    const items = copyItems
    const labelB = labelForAccount(accountNameB)
    const suffixB = labelB.sub ? labelB.label : accountSuffix(labelB.label)
    const failures: string[] = []
    const backupPaths: string[] = []
    for (const item of items) {
      try {
        const result = await invoke('file:copyAddonFile', {
          source: item.source,
          destination: item.destination,
          addonId: item.addonId,
          destinationAccountName: accountNameB,
          keepDestinationSpecData: item.keepDestinationSpecData,
          keepDestinationProfiles: item.keepDestinationProfiles
        })
        if (result.ok) {
          if (result.backupPath) backupPaths.push(result.backupPath)
        } else {
          failures.push(`${basename(item.source)}: ${result.message}`)
        }
      } catch (err) {
        failures.push(`${basename(item.source)}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    const copied = items.length - failures.length
    const backups = backupPaths.length
    if (failures.length === 0) {
      setCopyToast({
        tone: 'success',
        title:
          items.length === 1
            ? `Copied ${basename(items[0]!.source)} to account ${suffixB}`
            : `Copied ${selectedAddonLabel} (${copied} files) to account ${suffixB}`,
        body: (
          <>
            {backups > 0
              ? `${backups} existing ${backups === 1 ? 'file' : 'files'} backed up. `
              : `No prior ${items.length === 1 ? 'file' : 'files'} to back up. `}
            <span style={{ color: 'var(--zp-accent-300)' }}>Click to open the folder in File Explorer</span>
          </>
        ),
        revealPath: items.length === 1 ? (backupPaths[0] ?? items[0]!.destination) : items[0]!.destination
      })
    } else {
      setCopyToast({
        tone: 'danger',
        title:
          items.length === 1
            ? `Copy to account ${suffixB} failed`
            : `Copied ${copied} of ${items.length} files to account ${suffixB}`,
        body: failures.join('; '),
        revealPath: null
      })
    }
    await refreshAccounts()
    setCopying(false)
  }

  /** Copies the ticked specs' CDM / click cast settings from A's EllesmereUI.lua into B's. The
   * main process backs B's file up, splices, verifies, then replaces it. */
  const handleSpecCopy = async () => {
    const files = ellesmereSpecFiles
    if (!files?.source || !files.destination) return
    setCopying(true)
    const labelB = labelForAccount(accountNameB)
    const suffixB = labelB.sub ? labelB.label : accountSuffix(labelB.label)
    const nameOf = (specId: number) => {
      const spec = specs.summaryA?.specs.find((s) => s.specId === specId)
      return spec ? specLabel(spec) : `Spec ${specId}`
    }
    try {
      const result = await invoke('ellesmere:copySpecs', {
        source: files.source,
        destination: files.destination,
        destinationAccountName: accountNameB,
        specIds: specs.selectedSpecIds,
        parts: specs.parts
      })
      if (result.ok) {
        const specCount = new Set(result.copied.map((c) => c.specId)).size
        const listFor = (part: 'cdm' | 'clickCast') =>
          result.copied.filter((c) => c.part === part).map((c) => nameOf(c.specId))
        const cdm = listFor('cdm')
        const clickCast = listFor('clickCast')
        setCopyToast({
          tone: 'success',
          title: `Copied ${specCount} ${specCount === 1 ? 'spec' : 'specs'} to account ${suffixB}`,
          body: (
            <>
              {cdm.length > 0 ? `Cooldown Manager: ${cdm.join(', ')}. ` : ''}
              {clickCast.length > 0 ? `Click cast: ${clickCast.join(', ')}. ` : ''}
              EllesmereUI.lua backed up first.{' '}
              <span style={{ color: 'var(--zp-accent-300)' }}>Click to open the backup folder</span>
            </>
          ),
          revealPath: result.backupPath
        })
      } else {
        setCopyToast({ tone: 'danger', title: `Copy to account ${suffixB} failed`, body: result.message, revealPath: null })
      }
    } catch (err) {
      setCopyToast({
        tone: 'danger',
        title: `Copy to account ${suffixB} failed`,
        body: err instanceof Error ? err.message : String(err),
        revealPath: null
      })
    }
    await refreshAccounts()
    setCopying(false)
  }

  /** Copies the ticked Zerpy profiles / character settings from A's files into B's, one addon
   * at a time so each file gets its own backup. Keeps going past a failure and reports them all. */
  const handleZerpyCopy = async () => {
    const addons = zerpy.copyable
    if (addons.length === 0) return
    setCopying(true)
    const labelB = labelForAccount(accountNameB)
    const suffixB = labelB.sub ? labelB.label : accountSuffix(labelB.label)
    const done: string[] = []
    const failures: string[] = []
    let backupPath: string | null = null
    for (const addon of addons) {
      try {
        const result = await invoke('zerpy:copyProfiles', {
          source: addon.source!,
          destination: addon.destination!,
          destinationAccountName: accountNameB,
          addonId: addon.addonId,
          profiles: addon.selectedProfiles,
          characters: addon.characters
        })
        if (result.ok) {
          backupPath ??= result.backupPath
          const names = Object.values(result.copiedProfiles).flat()
          const parts = [
            names.length > 0 ? names.join(', ') : null,
            result.copiedCharacters > 0
              ? `${result.copiedCharacters} ${result.copiedCharacters === 1 ? "character's" : "characters'"} settings`
              : null
          ].filter(Boolean)
          done.push(`${addon.label}: ${parts.join(' + ')}`)
        } else {
          failures.push(`${addon.label}: ${result.message}`)
        }
      } catch (err) {
        failures.push(`${addon.label}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (failures.length === 0) {
      setCopyToast({
        tone: 'success',
        title: `Copied profiles to account ${suffixB}`,
        body: (
          <>
            {done.join('. ')}. Each file backed up first.{' '}
            <span style={{ color: 'var(--zp-accent-300)' }}>Click to open the backup folder</span>
          </>
        ),
        revealPath: backupPath
      })
    } else {
      setCopyToast({
        tone: 'danger',
        title:
          done.length > 0
            ? `Copied ${done.length} of ${addons.length} addons to account ${suffixB}`
            : `Copy to account ${suffixB} failed`,
        body: [...done, ...failures].join('; '),
        revealPath: backupPath
      })
    }
    await refreshAccounts()
    setCopying(false)
  }

  const specPreviewMessage = !specMode
    ? null
    : !ellesmereSpecFiles?.source
      ? `Account ${accountSuffix(labelForAccount(accountNameA).label)} has no EllesmereUI.lua to copy from.`
      : !ellesmereSpecFiles.destination
        ? `Account ${accountSuffix(labelForAccount(accountNameB).label)} has no EllesmereUI.lua yet. Log in with EllesmereUI enabled once, then copy specs into it.`
        : specs.error
          ? `Couldn't read EllesmereUI.lua: ${specs.error}`
          : !specs.summaryA
            ? 'Reading EllesmereUI.lua…'
            : null

  const previewMessage = !accountNameA || !accountNameB
    ? 'Pick account A and account B.'
    : sameAccount
      ? 'Account A and account B are the same account — pick a different one.'
      : specMode
        ? specPreviewMessage
        : zerpyMode
          ? null
          : copyItems.length === 0
          ? `Account ${accountSuffix(labelForAccount(accountNameA).label)} has no ${selectedAddonLabel} files to copy.`
          : null

  return (
    <div
      style={{
        position: 'relative',
        boxSizing: 'border-box',
        height: '100%',
        color: 'var(--zp-text)',
        fontFamily: 'var(--zp-font-body)',
        background: 'var(--zp-ground)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      <div
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 'var(--zp-starfield-opacity)', backgroundImage: 'var(--zp-starfield)' }}
      />

      <div
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--zp-space-6)',
          padding: 'var(--zp-space-7) var(--zp-space-7) var(--zp-space-8)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--zp-space-5)' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ font: 'var(--zp-text-h1)', color: 'var(--zp-text)' }}>Copy SavedVariables files</span>
            <span style={{ font: 'var(--zp-text-sm)', color: 'var(--zp-text-3)', margin: '6px 0 0' }}>
              Copy addon settings from account A to account B. Any file that gets overwritten is backed up first.
            </span>
          </div>
          <div style={{ display: 'flex', gap: 'var(--zp-space-3)' }}>
            {flavorOptions.length > 1 ? (
              <FlavorSelect options={flavorOptions} value={selectedFlavor} onChange={setSelectedFlavor} />
            ) : null}
            <IconButton label="Settings" size="sm" onClick={openSettings}>
              <CogIcon size={14} />
            </IconButton>
          </div>
        </div>

        {!wowRoot ? (
          <EmptyState
            glyph="WoW"
            title="No WoW folder set"
            body="Point this app at your World of Warcraft install folder in Settings to auto-detect accounts."
            action={
              <Button intent="primary" onClick={openSettings}>
                Open Settings…
              </Button>
            }
          />
        ) : (
          <>
            <CommandBar
              addonOptions={addonOptions}
              selectedAddonId={selectedAddonId}
              onAddonChange={setSelectedAddonId}
              checkedAddonIds={checkedAddonIds}
              onToggleCheckedAddon={toggleCheckedAddon}
              onClearCheckedAddons={clearCheckedAddons}
              savedGroups={savedGroups}
              onDeleteSavedGroup={(id) => void deleteSavedGroup(id)}
              accounts={visibleAccounts?.accounts ?? []}
              accountNameA={accountNameA}
              accountNameB={accountNameB}
              onAccountAChange={setAccountNameA}
              onAccountBChange={setAccountNameB}
              onSwap={swapAccounts}
              labelForAccount={labelForAccount}
              hasFileA={hasFileA}
              hasFileB={hasFileB}
              addonLabel={selectedAddonLabel}
              canCopy={canCopy}
              copying={copying}
              onCopy={() => void handleCopy()}
            />

            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                borderRadius: 'var(--zp-radius)',
                border: '1px solid var(--zp-line)',
                background: 'var(--zp-surface-1)',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {previewMessage ? (
                <div
                  style={{
                    flex: 1,
                    padding: 'var(--zp-space-8)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    font: 'var(--zp-text-sm)',
                    color: 'var(--zp-text-4)'
                  }}
                >
                  {previewMessage}
                </div>
              ) : zerpyMode ? (
                <ZerpyProfilePanel
                  state={zerpy}
                  accountLabelA={`Account ${accountSuffix(labelForAccount(accountNameA).label)}`}
                  accountLabelB={`account ${accountSuffix(labelForAccount(accountNameB).label)}`}
                />
              ) : specMode ? (
                <EllesmereSpecPanel state={specs} accountLabelB={`account ${accountSuffix(labelForAccount(accountNameB).label)}`} />
              ) : (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 'var(--zp-space-3)',
                      minHeight: 40,
                      boxSizing: 'border-box',
                      padding: '4px var(--zp-space-2) 4px var(--zp-space-4)',
                      borderBottom: '1px solid var(--zp-line)'
                    }}
                  >
                    <span
                      style={{
                        font: '500 10px var(--zp-font-ui)',
                        letterSpacing: 'var(--zp-tracking-micro)',
                        textTransform: 'uppercase',
                        color: 'var(--zp-text-3)'
                      }}
                    >
                      {copyItems.length} {copyItems.length === 1 ? 'file' : 'files'} will be copied
                    </span>
                    {checkedAddonIds.length > 1 ? (
                      <Button intent="ghost" size="sm" onClick={() => setSavingGroup(true)}>
                        Save Addon Group
                      </Button>
                    ) : null}
                  </div>
                  {copyItems.map((item) => (
                    <div
                      key={item.source}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 'var(--zp-space-3)',
                        padding: '8px var(--zp-space-4)',
                        borderBottom: '1px solid var(--zp-line)',
                        font: 'var(--zp-text-sm)'
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {basename(item.source)}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--zp-space-3)', flex: '0 0 auto' }}>
                        {item.keepDestinationProfiles ? (
                          <span style={{ color: 'var(--zp-text-3)' }}>
                            {item.overwrites ? "Keeps B's profiles & characters" : 'Without profiles & characters'}
                          </span>
                        ) : null}
                        {item.keepDestinationSpecData ? (
                          <span style={{ color: 'var(--zp-text-3)' }}>
                            {item.overwrites ? "Keeps B's spec CDM & click cast" : 'Without spec CDM & click cast'}
                          </span>
                        ) : null}
                        {item.overwrites ? (
                          <Badge tone="warning">Overwrites · backed up</Badge>
                        ) : (
                          <Badge tone="info">New file</Badge>
                        )}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </>
        )}
      </div>

      {savingGroup ? (
        <SaveGroupDialog
          addonLabels={checkedAddonIds.map(
            (id) =>
              addonOptions.cards.find((c) => c.addonId === id)?.label ??
              addonOptions.rest.find((a) => a.addonId === id)?.displayName ??
              id
          )}
          existingNames={savedGroups.map((g) => g.name)}
          onSave={saveCheckedAsGroup}
          onClose={() => setSavingGroup(false)}
        />
      ) : null}

      {copyToast ? (
        <ToastStack>
          <Toast
            tone={copyToast.tone}
            title={copyToast.title}
            body={copyToast.body}
            onDismiss={() => setCopyToast(null)}
            onClick={
              copyToast.revealPath ? () => void invoke('file:showInFolder', { path: copyToast.revealPath! }) : undefined
            }
          />
        </ToastStack>
      ) : null}
    </div>
  )
}
