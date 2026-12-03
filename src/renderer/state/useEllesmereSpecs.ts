import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EllesmereFileSummary, EllesmereSpecPart, EllesmereSpecSummary } from '@shared/ipcContract'
import { invoke } from '../lib/ipc'

export interface EllesmereSpecsState {
  summaryA: EllesmereFileSummary | null
  summaryB: EllesmereFileSummary | null
  loading: boolean
  /** Why a summary couldn't be read (an unparseable file, say). */
  error: string | null
  parts: EllesmereSpecPart[]
  togglePart: (part: EllesmereSpecPart) => void
  /** Account A's specs with something to copy for the enabled parts. */
  copyableSpecs: EllesmereSpecSummary[]
  selectedSpecIds: number[]
  setSpecsSelected: (specIds: number[], selected: boolean) => void
  reload: () => Promise<void>
}

export function specHasPart(spec: EllesmereSpecSummary, part: EllesmereSpecPart): boolean {
  return part === 'cdm' ? spec.hasCdm : spec.clickCastBindings !== null
}

async function inspect(path: string | null): Promise<EllesmereFileSummary | null> {
  if (!path) return null
  const result = await invoke('ellesmere:inspect', { path })
  if (!result.ok) throw new Error(result.message)
  return result.summary
}

/** Reads both accounts' EllesmereUI.lua summaries for the per-spec copy, and holds which specs
 * and parts are picked. The spec choice survives account switches; specs account A lacks are
 * just left out of what gets copied. */
export function useEllesmereSpecs(files: { source: string | null; destination: string | null } | null): EllesmereSpecsState {
  const [summaryA, setSummaryA] = useState<EllesmereFileSummary | null>(null)
  const [summaryB, setSummaryB] = useState<EllesmereFileSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [parts, setParts] = useState<EllesmereSpecPart[]>(['cdm', 'clickCast'])
  const [selected, setSelected] = useState<number[]>([])
  const requestId = useRef(0)

  const source = files?.source ?? null
  const destination = files?.destination ?? null

  const reload = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError(null)
    try {
      const [a, b] = await Promise.all([inspect(source), inspect(destination)])
      if (id !== requestId.current) return
      setSummaryA(a)
      setSummaryB(b)
    } catch (err) {
      if (id !== requestId.current) return
      setSummaryA(null)
      setSummaryB(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [source, destination])

  useEffect(() => {
    if (!files) return
    void reload()
  }, [files, reload])

  const togglePart = useCallback((part: EllesmereSpecPart) => {
    setParts((prev) => (prev.includes(part) ? prev.filter((p) => p !== part) : [...prev, part]))
  }, [])

  const copyableSpecs = useMemo(
    () => (summaryA?.specs ?? []).filter((s) => parts.some((part) => specHasPart(s, part))),
    [summaryA, parts]
  )

  const selectedSpecIds = useMemo(
    () => selected.filter((id) => copyableSpecs.some((s) => s.specId === id)),
    [selected, copyableSpecs]
  )

  const setSpecsSelected = useCallback((specIds: number[], on: boolean) => {
    setSelected((prev) => (on ? Array.from(new Set([...prev, ...specIds])) : prev.filter((id) => !specIds.includes(id))))
  }, [])

  return {
    summaryA,
    summaryB,
    loading,
    error,
    parts,
    togglePart,
    copyableSpecs,
    selectedSpecIds,
    setSpecsSelected,
    reload
  }
}
