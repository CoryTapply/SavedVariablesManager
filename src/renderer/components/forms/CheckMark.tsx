import React from 'react'

/** `dim` marks a box ticked indirectly (an addon in the selected saved group, a class with only
 * some of its specs picked), as opposed to one ticked on its own - a softer tint instead of the solid fill. */
export function CheckMark({ checked, dim = false, mixed = false }: { checked: boolean; dim?: boolean; mixed?: boolean }) {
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
      {checked ? (mixed ? '–' : '✓') : null}
    </span>
  )
}
