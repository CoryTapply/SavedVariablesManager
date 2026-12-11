import React, { useMemo } from 'react'
import type { EllesmereSpecPart, EllesmereSpecSummary } from '@shared/ipcContract'
import { CLASS_COLORS, CLASS_LABELS, SPEC_INFO, isClassToken, type ClassToken } from '@shared/specNames'
import { Badge } from '../data/Badge'
import { Button } from '../buttons/Button'
import { CheckMark } from '../forms/CheckMark'
import { specHasPart, type EllesmereSpecsState } from '../../state/useEllesmereSpecs'

const PART_LABELS: Record<EllesmereSpecPart, string> = {
  cdm: 'Cooldown Manager',
  clickCast: 'Click cast'
}

const CLASS_ORDER = Object.keys(CLASS_LABELS) as ClassToken[]

export function specClass(spec: EllesmereSpecSummary): ClassToken | null {
  const known = SPEC_INFO[spec.specId]?.classToken
  if (known) return known
  return spec.classToken && isClassToken(spec.classToken) ? spec.classToken : null
}

/** "Holy Priest", "Priest" for Classic Era's single class-wide spec, or "Spec 1234". */
export function specLabel(spec: EllesmereSpecSummary): string {
  const info = SPEC_INFO[spec.specId]
  const cls = specClass(spec)
  if (!cls) return `Spec ${spec.specId}`
  const className = CLASS_LABELS[cls]
  return info?.name ? `${info.name} ${className}` : className
}

export const microLabel: React.CSSProperties = {
  font: '500 10px var(--zp-font-ui)',
  letterSpacing: 'var(--zp-tracking-micro)',
  textTransform: 'uppercase',
  color: 'var(--zp-text-3)'
}

export const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--zp-space-3)',
  padding: '6px var(--zp-space-4)',
  borderBottom: '1px solid var(--zp-line)',
  font: 'var(--zp-text-sm)'
}

/** Running text - a block, so inline elements flow instead of becoming flex columns. */
export const noteStyle: React.CSSProperties = {
  padding: '8px var(--zp-space-4)',
  borderBottom: '1px solid var(--zp-line)',
  font: 'var(--zp-text-sm)',
  color: 'var(--zp-text-3)'
}

export function CheckButton({
  checked,
  dim,
  label,
  onClick,
  children
}: {
  checked: boolean
  dim?: boolean
  label: string
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <button
      role="checkbox"
      aria-checked={dim ? 'mixed' : checked}
      aria-label={label}
      onClick={onClick}
      className="zp-choice"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: 0,
        border: 'none',
        background: 'none',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
        textAlign: 'left'
      }}
    >
      <CheckMark checked={checked || Boolean(dim)} dim={dim} mixed={dim} />
      {children}
    </button>
  )
}

interface EllesmereSpecPanelProps {
  state: EllesmereSpecsState
  accountLabelB: string
}

/** The copy screen's preview area in per-spec EllesmereUI mode: which parts to copy, and a
 * class-grouped list of account A's specs to tick, each showing what it would overwrite in B. */
export function EllesmereSpecPanel({ state, accountLabelB }: EllesmereSpecPanelProps) {
  const { summaryA, summaryB, parts, togglePart, copyableSpecs, selectedSpecIds, setSpecsSelected } = state

  const groups = useMemo(() => {
    const byClass = new Map<ClassToken | null, EllesmereSpecSummary[]>()
    for (const spec of copyableSpecs) {
      const cls = specClass(spec)
      byClass.set(cls, [...(byClass.get(cls) ?? []), spec])
    }
    return [...CLASS_ORDER, null]
      .filter((cls) => byClass.has(cls))
      .map((cls) => ({ cls, specs: byClass.get(cls)! }))
  }, [copyableSpecs])

  const specB = (specId: number) => summaryB?.specs.find((s) => s.specId === specId)

  const missingBars = (spec: EllesmereSpecSummary): string[] => {
    if (!parts.includes('cdm') || !spec.hasCdm || !summaryB) return []
    const profileB = specB(spec.specId)?.cdmProfile ?? summaryB.activeProfile
    const barsB = profileB ? (summaryB.customBarsByProfile[profileB] ?? []) : []
    return spec.customBars.filter((bar) => !barsB.includes(bar))
  }

  const profileA = summaryA?.activeProfile
  const profileB = summaryB?.activeProfile
  const allIds = copyableSpecs.map((s) => s.specId)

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
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--zp-space-5)', flexWrap: 'wrap' }}>
          <span style={microLabel}>
            {selectedSpecIds.length} of {copyableSpecs.length} specs selected
          </span>
          {(['cdm', 'clickCast'] as const).map((part) => (
            <CheckButton
              key={part}
              checked={parts.includes(part)}
              label={`Copy ${PART_LABELS[part]}`}
              onClick={() => togglePart(part)}
            >
              <span style={{ font: 'var(--zp-text-sm)' }}>{PART_LABELS[part]}</span>
            </CheckButton>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 'var(--zp-space-2)' }}>
          <Button intent="ghost" size="sm" onClick={() => setSpecsSelected(allIds, true)} disabled={allIds.length === 0}>
            Select all
          </Button>
          <Button intent="ghost" size="sm" onClick={() => setSpecsSelected(allIds, false)} disabled={selectedSpecIds.length === 0}>
            Clear
          </Button>
        </div>
      </div>

      {parts.includes('cdm') && profileA ? (
        <div style={noteStyle}>
          Copies each spec&apos;s CDM abilities, per-spell settings, glows and tracked buff bars from A&apos;s profile{' '}
          <strong style={{ color: 'var(--zp-text)' }}>{profileA}</strong> into {accountLabelB}&apos;s profile{' '}
          <strong style={{ color: 'var(--zp-text)' }}>{profileB ?? '(none)'}</strong>. Bars, positions and click cast&apos;s
          global bindings come from the EllesmereUI copy, not this one. Log out of WoW on account B before copying, or the
          game will overwrite the file.
        </div>
      ) : (
        <div style={noteStyle}>
          Log out of WoW on account B before copying, or the game will overwrite the file.
        </div>
      )}

      {parts.length === 0 ? (
        <div style={{ padding: 'var(--zp-space-8)', textAlign: 'center', font: 'var(--zp-text-sm)', color: 'var(--zp-text-4)' }}>
          Tick Cooldown Manager, Click cast, or both.
        </div>
      ) : copyableSpecs.length === 0 ? (
        <div style={{ padding: 'var(--zp-space-8)', textAlign: 'center', font: 'var(--zp-text-sm)', color: 'var(--zp-text-4)' }}>
          Account A has no {parts.map((p) => PART_LABELS[p]).join(' or ')} settings for any spec.
        </div>
      ) : (
        groups.map(({ cls, specs }) => {
          const ids = specs.map((s) => s.specId)
          const picked = ids.filter((id) => selectedSpecIds.includes(id)).length
          return (
            <React.Fragment key={cls ?? 'other'}>
              <div style={{ ...rowStyle, background: 'var(--zp-surface-2)' }}>
                <CheckButton
                  checked={picked === ids.length}
                  dim={picked > 0 && picked < ids.length}
                  label={`Select every ${cls ? CLASS_LABELS[cls] : 'other'} spec`}
                  onClick={() => setSpecsSelected(ids, picked < ids.length)}
                >
                  <span style={{ font: '600 12px var(--zp-font-ui)', color: cls ? CLASS_COLORS[cls] : 'var(--zp-text-2)' }}>
                    {cls ? CLASS_LABELS[cls] : 'Other'}
                  </span>
                </CheckButton>
              </div>
              {specs.map((spec) => {
                const on = selectedSpecIds.includes(spec.specId)
                const inB = specB(spec.specId)
                const missing = missingBars(spec)
                return (
                  <div key={spec.specId} style={{ ...rowStyle, paddingLeft: 'calc(var(--zp-space-4) + 24px)' }}>
                    <CheckButton
                      checked={on}
                      label={`Copy ${specLabel(spec)}`}
                      onClick={() => setSpecsSelected([spec.specId], !on)}
                    >
                      <span>{specLabel(spec)}</span>
                      <span style={{ color: 'var(--zp-text-4)' }}>spec {spec.specId}</span>
                    </CheckButton>
                    <div style={{ flex: 1 }} />
                    {missing.length > 0 ? (
                      <span
                        title={`B's profile has no ${missing.join(', ')} bar - spells assigned to it won't show until that bar exists there.`}
                        style={{ font: 'var(--zp-text-sm)', color: 'var(--zp-warning)' }}
                      >
                        {missing.length === 1 ? '1 custom bar' : `${missing.length} custom bars`} missing in B
                      </span>
                    ) : null}
                    {parts.map((part) =>
                      specHasPart(spec, part) ? (
                        <Badge key={part} tone={inB && specHasPart(inB, part) ? 'warning' : 'info'}>
                          {part === 'cdm' ? 'CDM' : `Click cast · ${spec.clickCastBindings}`}
                          {' · '}
                          {inB && specHasPart(inB, part) ? 'overwrites' : 'new'}
                        </Badge>
                      ) : null
                    )}
                  </div>
                )
              })}
            </React.Fragment>
          )
        })
      )}
    </>
  )
}
