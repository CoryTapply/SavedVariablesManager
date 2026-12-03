import React from 'react'
import { CopyProvider, useCopy } from './state/CopyContext'
import { CopyScreen } from './routes/CopyScreen'
import { SettingsDialog } from './components/app/SettingsDialog'

function AppContent() {
  const { settingsOpen, closeSettings } = useCopy()
  return (
    <>
      <CopyScreen />
      {settingsOpen ? <SettingsDialog onClose={closeSettings} /> : null}
    </>
  )
}

const dragRegionStyle = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  height: 28,
  zIndex: 1000,
  WebkitAppRegion: 'drag'
} as React.CSSProperties

export function App() {
  return (
    <div style={{ height: '100%' }}>
      <CopyProvider>
        <div style={dragRegionStyle} />
        <AppContent />
      </CopyProvider>
    </div>
  )
}
