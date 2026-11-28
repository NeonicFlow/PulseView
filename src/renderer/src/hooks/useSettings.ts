// Хук управления пользовательскими настройками приложения через IPC
import { useCallback, useEffect, useState } from 'react'
import type { AppSettings } from '../../../shared/types'

const FALLBACK_SETTINGS: AppSettings = {
  autostart: false,
  startMinimized: false,
  closeToTray: true,
  pollInterval: 2,
  theme: 'system',
  temperatureUnit: 'celsius',
  overheatThreshold: 85,
  overheatNotifications: false,
  lhmPath: null,
  sensorsAutoSetupAttempted: false,
  trayMode: 'icon',
  language: 'ru',
  overlay: {
    size: 'md',
    opacity: 90,
    locked: false,
    position: null,
    showCpu: true,
    showGpu: true,
    showRam: true,
    showFps: true,
    showNet: true,
    showTime: false
  },
  windowBounds: null
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS)
  const [loading, setLoading] = useState(true)

  const loadSettings = useCallback(async () => {
    try {
      const data = await window.api.settings.getAll()
      setSettings(data)
    } catch (err) {
      console.error('Ошибка загрузки настроек:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  const updateSetting = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      // Оптимистичное обновление состояния UI
      setSettings((prev) => ({ ...prev, [key]: value }))
      try {
        const updated = await window.api.settings.set(key, value)
        setSettings(updated)
      } catch (err) {
        console.error('Ошибка сохранения настройки:', err)
        await loadSettings()
      }
    },
    [loadSettings]
  )

  const resetSettings = useCallback(async () => {
    try {
      const reset = await window.api.settings.reset()
      setSettings(reset)
    } catch (err) {
      console.error('Ошибка сброса настроек:', err)
    }
  }, [])

  return {
    settings,
    loading,
    updateSetting,
    resetSettings,
    reloadSettings: loadSettings
  }
}
