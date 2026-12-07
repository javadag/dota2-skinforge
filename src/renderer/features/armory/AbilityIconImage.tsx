import { ImageOff } from 'lucide-react'
import { useState } from 'react'

export function formatAbilityIconName(icon: string): string {
  return icon.replaceAll(/[_/]/g, ' ')
}

interface AbilityIconImageProps {
  icon: string
}

function AbilityIconImage({ icon }: AbilityIconImageProps) {
  const [failed, setFailed] = useState(false)
  return failed ? (
    <ImageOff aria-hidden="true" className="m-auto size-5 text-slate-400" />
  ) : (
    <img
      src={`skinforge-icon://spellicons/${icon}.webp`}
      alt=""
      loading="lazy"
      className="size-full object-cover"
      onError={() => setFailed(true)}
    />
  )
}

export default AbilityIconImage
