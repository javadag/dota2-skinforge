import { useEffect, useState } from 'react'
import { formatCatalogName } from '../../../shared/armory/armoryCatalog'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { useAppStore } from '../../state/useAppStore'

const PresetNameModal = () => {
  const isPresetModalOpen = useAppStore((s) => s.isPresetModalOpen)
  const presetModalHeroTag = useAppStore((s) => s.presetModalHeroTag)
  const closePresetModal = useAppStore((s) => s.closePresetModal)
  const addPreset = useAppStore((s) => s.addPreset)
  const addHeroPreset = useAppStore((s) => s.addHeroPreset)

  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const isHeroPreset = Boolean(presetModalHeroTag)
  const heroDisplayName = presetModalHeroTag ? formatCatalogName(presetModalHeroTag) : ''

  useEffect(() => {
    if (isPresetModalOpen) {
      setName('')
      setError('')
    }
  }, [isPresetModalOpen])

  const handleSave = () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError(isHeroPreset ? 'Please enter a name for your hero preset.' : 'Please enter a name for your preset.')
      return
    }
    setError('')
    if (presetModalHeroTag) {
      addHeroPreset(presetModalHeroTag, trimmed)
    } else {
      addPreset(trimmed)
    }
  }

  return (
    <Modal
      id="presetNameModal"
      isOpen={isPresetModalOpen}
      onClose={closePresetModal}
      maxWidth="max-w-sm"
      title={isHeroPreset ? `Save ${heroDisplayName} Preset` : 'Name Your Preset'}
    >
      <div className="p-6 flex flex-col gap-4">
        <input
          type="text"
          id="presetNameInput"
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2.5 text-xs text-white placeholder-slate-400 outline-none focus:border-purple-500/50 transition-colors"
          placeholder={isHeroPreset ? `e.g. ${heroDisplayName} Custom Set` : 'e.g. My PA Arcana Build'}
          maxLength={48}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (error) setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave()
          }}
          autoFocus
        />
        {error && <p className="text-[11px] text-rose-400">{error}</p>}

        <div className="flex justify-end gap-2.5 pt-2">
          <Button id="btnPresetNameCancel" variant="ghost" onClick={closePresetModal}>
            Cancel
          </Button>
          <Button id="btnPresetNameSave" variant="primary" onClick={handleSave}>
            {isHeroPreset ? 'Save Hero Preset' : 'Save Preset'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default PresetNameModal
