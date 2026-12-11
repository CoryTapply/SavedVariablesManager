import React from 'react'
import { Badge } from '../data/Badge'
import { Button } from '../buttons/Button'
import { CheckButton, microLabel, noteStyle, rowStyle } from './EllesmereSpecPanel'
import type { ZerpyAddonState, ZerpyProfilesState } from '../../state/useZerpyProfiles'

interface ZerpyProfilePanelProps {
  state: ZerpyProfilesState
  accountLabelA: string
  accountLabelB: string
}

const emptyStyle: React.CSSProperties = { ...noteStyle, color: 'var(--zp-text-4)' }

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function AddonSection({
  addon,
  state,
  accountLabelA,
  accountLabelB
}: {
  addon: ZerpyAddonState
} & ZerpyProfilePanelProps) {
  const { setProfilesSelected, toggleCharacters } = state
  const header = (
    <div style={{ ...rowStyle, background: 'var(--zp-surface-2)' }}>
      <span style={{ font: '600 12px var(--zp-font-ui)', color: 'var(--zp-text)' }}>{addon.label}</span>
    </div>
  )

  const problem = addon.error
    ? `Couldn't read ${addon.label}.lua: ${addon.error}`
    : !addon.source
      ? `${accountLabelA} has no ${addon.label}.lua to copy from.`
      : !addon.destination
        ? `${capitalize(accountLabelB)} has no ${addon.label}.lua yet. Log in with ${addon.label} enabled once (or copy the addon itself), then copy profiles into it.`
        : !addon.summaryA
          ? `Reading ${addon.label}.lua…`
          : null
  if (problem) {
    return (
      <>
        {header}
        <div style={emptyStyle}>{problem}</div>
      </>
    )
  }

  const summaryA = addon.summaryA!
  const characterCount = summaryA.characterCount
  return (
    <>
      {header}
      {summaryA.profileSets.map((set) => {
        const names = set.profiles.map((p) => p.name)
        const ticked = addon.selectedProfiles[set.key] ?? []
        const namesB = addon.summaryB?.profileSets.find((s) => s.key === set.key)?.profiles.map((p) => p.name) ?? []
        return (
          <React.Fragment key={set.key}>
            <div style={{ ...rowStyle, paddingLeft: 'calc(var(--zp-space-4) + 12px)' }}>
              <CheckButton
                checked={names.length > 0 && ticked.length === names.length}
                dim={ticked.length > 0 && ticked.length < names.length}
                label={`Select every ${addon.label} ${set.label.toLowerCase()}`}
                onClick={() => setProfilesSelected(addon.addonId, set.key, names, ticked.length < names.length)}
              >
                <span style={microLabel}>{set.label}</span>
              </CheckButton>
            </div>
            {set.profiles.length === 0 ? (
              <div style={{ ...emptyStyle, paddingLeft: 'calc(var(--zp-space-4) + 36px)' }}>None in account A.</div>
            ) : (
              set.profiles.map((profile) => {
                const on = ticked.includes(profile.name)
                const inB = namesB.includes(profile.name)
                return (
                  <div key={profile.name} style={{ ...rowStyle, paddingLeft: 'calc(var(--zp-space-4) + 36px)' }}>
                    <CheckButton
                      checked={on}
                      label={`Copy ${addon.label} ${set.label.toLowerCase()} ${profile.name}`}
                      onClick={() => setProfilesSelected(addon.addonId, set.key, [profile.name], !on)}
                    >
                      <span>{profile.name}</span>
                      <span style={{ color: 'var(--zp-text-4)' }}>
                        {profile.characters > 0 ? `used by ${plural(profile.characters, 'character')}` : 'no characters'}
                      </span>
                    </CheckButton>
                    <div style={{ flex: 1 }} />
                    <Badge tone={inB ? 'warning' : 'info'}>{inB ? "Replaces B's" : 'New'}</Badge>
                  </div>
                )
              })
            )}
          </React.Fragment>
        )
      })}
      <div style={{ ...rowStyle, paddingLeft: 'calc(var(--zp-space-4) + 12px)' }}>
        <CheckButton
          checked={addon.characters}
          label={`Copy ${addon.label} character settings`}
          onClick={() => toggleCharacters(addon.addonId)}
        >
          <span>Character settings</span>
          <span style={{ color: 'var(--zp-text-4)' }}>
            {characterCount > 0 ? `${plural(characterCount, 'character')} · merged into B's` : 'none in account A'}
          </span>
        </CheckButton>
      </div>
    </>
  )
}

/** The copy screen's preview area for "Zerpy Profiles & Characters": per addon, account A's
 * profiles to tick (each showing whether it replaces one of B's) and a character settings toggle. */
export function ZerpyProfilePanel(props: ZerpyProfilePanelProps) {
  const { state } = props
  const pickedProfiles = state.addons.reduce(
    (n, a) => n + Object.values(a.selectedProfiles).reduce((m, names) => m + names.length, 0),
    0
  )
  const pickedChars = state.addons.filter((a) => a.characters).length
  const anything = pickedProfiles > 0 || pickedChars > 0

  return (
    <>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--zp-space-4)',
          flexWrap: 'wrap',
          minHeight: 40,
          boxSizing: 'border-box',
          padding: '4px var(--zp-space-2) 4px var(--zp-space-4)',
          borderBottom: '1px solid var(--zp-line)'
        }}
      >
        <span style={microLabel}>
          {plural(pickedProfiles, 'profile')} · character settings for {plural(pickedChars, 'addon')}
        </span>
        <div style={{ display: 'flex', gap: 'var(--zp-space-2)' }}>
          <Button intent="ghost" size="sm" onClick={() => state.setAllSelected(true)}>
            Select all
          </Button>
          <Button intent="ghost" size="sm" onClick={() => state.setAllSelected(false)} disabled={!anything}>
            Clear
          </Button>
        </div>
      </div>

      <div style={noteStyle}>
        Copies the ticked profiles into {props.accountLabelB}, replacing any of B&apos;s with the same name. Character
        settings (which profile each character uses, and the like) are merged per character, so B&apos;s other
        characters keep theirs. Addon settings come from the addon&apos;s own copy, not this one. Log out of WoW on
        account B before copying, or the game will overwrite the files.
      </div>

      {state.addons.length === 0 ? (
        <div style={{ padding: 'var(--zp-space-8)', textAlign: 'center', font: 'var(--zp-text-sm)', color: 'var(--zp-text-4)' }}>
          Neither account has ZerpyTrinketMenu, ZerpyGrounded or ZerpyConsumeManager files.
        </div>
      ) : (
        state.addons.map((addon) => <AddonSection key={addon.addonId} addon={addon} {...props} />)
      )}
    </>
  )
}
