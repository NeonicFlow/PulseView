// Хук отслеживания и применения темы оформления (системная / тёмная / светлая)
import { useEffect, useState } from 'react'
import type { AppSettings } from '../../../shared/types'

export type EffectiveTheme = 'dark' | 'light'

export function useTheme(preference: AppSettings['theme'] = 'system'): EffectiveTheme {
  const getSystemDark = (): boolean =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches

  const [systemDark, setSystemDark] = useState<boolean>(getSystemDark)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent): void => {
      setSystemDark(e.matches)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const effectiveTheme: EffectiveTheme =
    preference === 'system' ? (systemDark ? 'dark' : 'light') : preference

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', effectiveTheme)
  }, [effectiveTheme])

  return effectiveTheme
}
