import React, { useState } from 'react'
import { Dialog } from '../feedback/Dialog'
import { Field } from '../forms/Field'
import { Input } from '../forms/Input'
import { Button } from '../buttons/Button'

interface SaveGroupDialogProps {
  addonLabels: string[]
  existingNames: string[]
  onSave: (name: string) => Promise<void>
  onClose: () => void
}

/** Names the currently ticked addons so they can be picked again from the addon dropdown. */
export function SaveGroupDialog({ addonLabels, existingNames, onSave, onClose }: SaveGroupDialogProps) {
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const trimmed = name.trim()
  const duplicate = existingNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())
  const canSave = trimmed.length > 0 && !duplicate && !saving

  const submit = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      await onSave(trimmed)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      title="Save addon group"
      description={`${addonLabels.join(', ')} will appear together at the top of the addon list.`}
      onClose={onClose}
      footer={
        <>
          <Button intent="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" disabled={!canSave} loading={saving} onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Name" htmlFor="save-group-name" error={duplicate ? 'A saved group already has this name.' : undefined}>
        <Input
          id="save-group-name"
          autoFocus
          value={name}
          maxLength={60}
          placeholder="e.g. Raid UI"
          invalid={duplicate}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit()
            if (e.key === 'Escape') onClose()
          }}
        />
      </Field>
    </Dialog>
  )
}
