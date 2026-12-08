import { useEffect, useState } from 'react'
import { getSettings, subscribe } from '../lib/api'

export function useSettings() {
  const [settings, setSettings] = useState(null)
  useEffect(() => {
    let alive = true
    const load = () => getSettings().then((s) => alive && setSettings(s))
    load()
    const off = subscribe(load)
    return () => {
      alive = false
      off()
    }
  }, [])
  return settings
}
