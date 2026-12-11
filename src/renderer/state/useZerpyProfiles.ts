import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ZerpyProfileSelection, ZerpyProfilesSummary } from '@shared/zerpyProfiles'
import type { ZerpyProfileFiles } from './CopyContext'
import { invoke } from '../lib/ipc'

export interface ZerpyAddonState extends ZerpyProfileFiles {
  summaryA: ZerpyProfilesSummary | null
  summaryB: ZerpyProfilesSummary | null
  /** Why a file couldn't be read. */
  error: string | null
  /** Ticked profiles A has, per profile set key. */
  selectedProfiles: ZerpyProfileSelection
  characters: boolean
  /** Whether anything is ticked that A can supply. */
  hasSelection: boolean
}

export interface ZerpyProfilesState {
  addons: ZerpyAddonState[]
  loading: boolean
  setProfilesSelected: (addonId: string, setKey: string, names: string[], selected: boolean) => void
  toggleCharacters: (addonId: string) => void
  /** Ticks or clears every profile and character toggle. */
  setAllSelected: (selected: boolean) => void
  /** Addons with something ticked whose files both accounts have - what Copy A → B writes. */
  copyable: ZerpyAddonState[]
}

async function inspect(path: string | null, addonId: string): Promise<ZerpyProfilesSummary | null> {
  if (!path) return null
  const result = await invoke('zerpy:inspect', { path, addonId })
  if (!result.ok) throw new Error(result.message)
  return result.summary
}

type Summaries = Record<string, { a: ZerpyProfilesSummary | null; b: ZerpyProfilesSummary | null; error: string | null }>

/** Reads both accounts' files for the Zerpy profile/character copy and holds what's ticked. The
 * choice survives account switches; profiles account A lacks are left out of the copy. */
export function useZerpyProfiles(files: ZerpyProfileFiles[] | null): ZerpyProfilesState {
  const [summaries, setSummaries] = useState<Summaries>({})
  const [loading, setLoading] = useState(false)
  const [picked, setPicked] = useState<Record<string, ZerpyProfileSelection>>({})
  const [characters, setCharacters] = useState<Record<string, boolean>>({})
  const requestId = useRef(0)

  const filesKey = JSON.stringify(files)
  useEffect(() => {
    if (!files) return
    const id = ++requestId.current
    setLoading(true)
    void Promise.all(
      files.map(async (f) => {
        try {
          const [a, b] = await Promise.all([inspect(f.source, f.addonId), inspect(f.destination, f.addonId)])
          return [f.addonId, { a, b, error: null }] as const
        } catch (err) {
          return [f.addonId, { a: null, b: null, error: err instanceof Error ? err.message : String(err) }] as const
        }
      })
    ).then((entries) => {
      if (id !== requestId.current) return
      setSummaries(Object.fromEntries(entries))
      setLoading(false)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filesKey])

  const addons = useMemo<ZerpyAddonState[]>(
    () =>
      (files ?? []).map((f) => {
        const s = summaries[f.addonId]
        const summaryA = s?.a ?? null
        const selectedProfiles: ZerpyProfileSelection = {}
        for (const set of summaryA?.profileSets ?? []) {
          const names = (picked[f.addonId]?.[set.key] ?? []).filter((n) => set.profiles.some((p) => p.name === n))
          if (names.length > 0) selectedProfiles[set.key] = names
        }
        const chars = Boolean(characters[f.addonId]) && (summaryA?.characterCount ?? 0) > 0
        return {
          ...f,
          summaryA,
          summaryB: s?.b ?? null,
          error: s?.error ?? null,
          selectedProfiles,
          characters: chars,
          hasSelection: chars || Object.keys(selectedProfiles).length > 0
        }
      }),
    [files, summaries, picked, characters]
  )

  const setProfilesSelected = useCallback((addonId: string, setKey: string, names: string[], on: boolean) => {
    setPicked((prev) => {
      const current = prev[addonId]?.[setKey] ?? []
      const next = on ? Array.from(new Set([...current, ...names])) : current.filter((n) => !names.includes(n))
      return { ...prev, [addonId]: { ...prev[addonId], [setKey]: next } }
    })
  }, [])

  const toggleCharacters = useCallback((addonId: string) => {
    setCharacters((prev) => ({ ...prev, [addonId]: !prev[addonId] }))
  }, [])

  const setAllSelected = useCallback(
    (on: boolean) => {
      const nextPicked: Record<string, ZerpyProfileSelection> = {}
      const nextChars: Record<string, boolean> = {}
      for (const addon of addons) {
        nextPicked[addon.addonId] = Object.fromEntries(
          (addon.summaryA?.profileSets ?? []).map((set) => [set.key, on ? set.profiles.map((p) => p.name) : []])
        )
        nextChars[addon.addonId] = on
      }
      setPicked(nextPicked)
      setCharacters(nextChars)
    },
    [addons]
  )

  const copyable = useMemo(
    () => addons.filter((a) => a.hasSelection && a.source && a.destination && !a.error),
    [addons]
  )

  return { addons, loading, setProfilesSelected, toggleCharacters, setAllSelected, copyable }
}
