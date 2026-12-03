import React, { useMemo } from 'react'
import type { SavedAddonGroup } from '@shared/addonTypes'
import { sortedAddonEntries, type AddonOptions } from '../../lib/addonPriority'
import { useDropdown } from '../../lib/useDropdown'
import { findAddonGroup } from '../../lib/addonGroups'

interface AddonSelectProps {
  options: AddonOptions
  value: string
  onChange: (addonId: string) => void
  /** Addons ticked for a multi-addon Copy A → B. Non-empty overrides `value`. */
  checkedIds: string[]
  onToggleChecked: (addonId: string) => void
  onClearChecked: () => void
  /** User-saved addon sets, listed above the individual addons. */
  savedGroups: SavedAddonGroup[]
  onDeleteSavedGroup: (id: string) => void
}

/** `dim` marks an addon ticked because it's in the selected saved group, as opposed to one
 * ticked on its own - a softer tint instead of the solid fill. */
function CheckMark({ checked, dim = false }: { checked: boolean; dim?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        flex: '0 0 auto',
        width: 16,
        height: 16,
        boxSizing: 'border-box',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 'var(--zp-radius-xs)',
        border: `1px solid ${checked ? (dim ? 'var(--zp-line-accent)' : 'var(--zp-accent-400)') : 'var(--zp-line-strong)'}`,
        background: checked ? (dim ? 'var(--zp-accent-tint)' : 'var(--zp-accent-400)') : 'var(--zp-surface-field)',
        color: dim ? 'var(--zp-accent-300)' : 'var(--zp-ground)',
        fontSize: 11,
        lineHeight: 1,
        transition: 'background var(--zp-dur) var(--zp-ease), border-color var(--zp-dur) var(--zp-ease)'
      }}
    >
      {checked ? '✓' : null}
    </span>
  )
}

/** The command bar's addon control: a plain "WeakAuras ▾" pill-select (README §1.2 #1), not
 * the priority-cards-plus-segmented-track look of the old AddonPicker it replaces. Addon is
 * chosen once and shared by both accounts. Clicking a row's name picks that one
 * addon; ticking rows' checkboxes builds a set to Copy A → B together, like a group. */
export function AddonSelect({
  options,
  value,
  onChange,
  checkedIds,
  onToggleChecked,
  onClearChecked,
  savedGroups,
  onDeleteSavedGroup
}: AddonSelectProps) {
  const { open, setOpen, ref } = useDropdown()
  const all = useMemo(() => sortedAddonEntries(options), [options])
  const current = all.find((a) => a.addonId === value) ?? savedGroups.map((g) => ({ addonId: g.id, label: g.name })).find((g) => g.addonId === value)
  // With nothing ticked, the current selection shows as ticked: a saved group's addons, a
  // predefined group's row plus its member addons, or the single selected addon. Toggling any
  // row turns that into an ad-hoc set (see CopyContext). Group members get a dimmer tick.
  const selectedSavedGroup = savedGroups.find((g) => g.id === value)
  const selectedPredefinedGroup = findAddonGroup(value)
  const groupMemberIds = selectedSavedGroup
    ? selectedSavedGroup.addonIds
    : selectedPredefinedGroup
      ? all.filter((a) => !findAddonGroup(a.addonId) && selectedPredefinedGroup.matches(a.addonId)).map((a) => a.addonId)
      : []
  const shownCheckedIds =
    checkedIds.length > 0
      ? checkedIds
      : selectedSavedGroup
        ? groupMemberIds
        : value
          ? [value, ...groupMemberIds]
          : []
  const checkedLabels = all.filter((a) => checkedIds.includes(a.addonId)).map((a) => a.label)
  const triggerLabel =
    checkedIds.length === 0
      ? current
        ? current.label
        : 'No addons found'
      : checkedIds.length <= 2 && checkedLabels.length === checkedIds.length
        ? checkedLabels.join(' + ')
        : `${checkedIds.length} addons`

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={all.length === 0}
        style={{
          width: 190,
          height: 'var(--zp-control-h)',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--zp-space-2)',
          padding: '0 var(--zp-space-4)',
          borderRadius: 'var(--zp-radius)',
          border: '1px solid var(--zp-line)',
          background: 'var(--zp-surface-field)',
          color: 'var(--zp-text)',
          font: 'var(--zp-text-md)',
          cursor: all.length === 0 ? 'default' : 'pointer'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {triggerLabel}
        </span>
        <span style={{ color: 'var(--zp-text-4)' }}>▾</span>
      </button>
      {open ? (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            left: 0,
            minWidth: 240,
            maxHeight: 280,
            overflowY: 'auto',
            padding: 6,
            borderRadius: 'var(--zp-radius-md)',
            border: '1px solid var(--zp-line-strong)',
            background: 'var(--zp-surface-overlay)',
            backdropFilter: 'blur(var(--zp-blur-lg))',
            boxShadow: 'var(--zp-elev-overlay)',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            zIndex: 5,
            animation: 'zp-slide-in var(--zp-dur) var(--zp-ease)'
          }}
        >
          {savedGroups.length > 0 ? (
            <>
              <span
                style={{
                  padding: '4px 10px 2px',
                  font: '500 10px var(--zp-font-ui)',
                  letterSpacing: 'var(--zp-tracking-micro)',
                  textTransform: 'uppercase',
                  color: 'var(--zp-text-4)'
                }}
              >
                Saved groups
              </span>
              {savedGroups.map((g) => {
                const selected = checkedIds.length === 0 && g.id === value
                return (
                  <div
                    key={g.id}
                    className={selected ? 'zp-opt zp-opt-selected' : 'zp-opt'}
                    style={{ display: 'flex', alignItems: 'center', borderRadius: 'var(--zp-radius)' }}
                  >
                    <button
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onClearChecked()
                        onChange(g.id)
                        setOpen(false)
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 8,
                        textAlign: 'left',
                        padding: '7px 4px 7px 10px',
                        border: 'none',
                        background: 'none',
                        color: 'inherit',
                        font: 'var(--zp-text-sm)',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span>
                      <span style={{ flex: '0 0 auto', color: 'var(--zp-text-4)' }}>
                        {g.addonIds.length} {g.addonIds.length === 1 ? 'addon' : 'addons'}
                      </span>
                    </button>
                    <button
                      onClick={() => onDeleteSavedGroup(g.id)}
                      aria-label={`Delete saved group ${g.name}`}
                      title="Delete group"
                      className="zp-disclosure"
                      style={{
                        flex: '0 0 auto',
                        margin: '0 6px',
                        width: 20,
                        height: 20,
                        padding: 0,
                        borderRadius: 'var(--zp-radius-xs)',
                        background: 'none',
                        font: 'var(--zp-text-sm)',
                        cursor: 'pointer'
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )
              })}
              <div role="separator" style={{ height: 1, margin: '4px 4px', background: 'var(--zp-line)', flex: '0 0 auto' }} />
            </>
          ) : null}
          {all.map((a) => {
            const checked = shownCheckedIds.includes(a.addonId)
            const fromGroup = checked && groupMemberIds.includes(a.addonId)
            const selected = checkedIds.length === 0 && a.addonId === value
            return (
              <div
                key={a.addonId}
                className={selected || (checked && !fromGroup) ? 'zp-opt zp-opt-selected' : 'zp-opt'}
                style={{ display: 'flex', alignItems: 'center', borderRadius: 'var(--zp-radius)' }}
              >
                <button
                  role="checkbox"
                  aria-checked={checked}
                  aria-label={`Include ${a.label} in a multi-addon copy`}
                  onClick={() => onToggleChecked(a.addonId)}
                  className="zp-choice"
                  style={{ padding: '7px 4px 7px 10px', alignSelf: 'stretch' }}
                >
                  <CheckMark checked={checked} dim={fromGroup} />
                </button>
                <button
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onClearChecked()
                    onChange(a.addonId)
                    setOpen(false)
                  }}
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    padding: '7px 10px 7px 6px',
                    border: 'none',
                    background: 'none',
                    color: 'inherit',
                    font: 'var(--zp-text-sm)',
                    cursor: 'pointer'
                  }}
                >
                  {a.label}
                </button>
              </div>
            )
          })}
          {checkedIds.length > 0 ? (
            <div
              style={{
                position: 'sticky',
                bottom: -6,
                margin: '4px -6px -6px',
                padding: '8px 10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--zp-space-2)',
                borderTop: '1px solid var(--zp-line)',
                background: 'var(--zp-surface-overlay)',
                font: 'var(--zp-text-sm)',
                color: 'var(--zp-text-3)'
              }}
            >
              <span>{checkedIds.length} selected</span>
              <button
                onClick={onClearChecked}
                className="zp-btn zp-ghost zp-sm"
                style={{ height: 22, padding: '0 8px' }}
              >
                Clear
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
