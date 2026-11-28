// Контекст темы оформления и глобальных настроек отображения (тема, единицы температуры)
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { AppSettings } from '../../../shared/types'
import { useTheme, type EffectiveTheme } from '../hooks/useTheme'

interface ThemeContextValue {
  themePreference: AppSettings['theme']
  effectiveTheme: EffectiveTheme
  temperatureUnit: AppSettings['temperatureUnit']
  setThemePreference: (theme: AppSettings['theme']) => Promise<void>
  refreshThemeFromSettings: () => Promise<void>
}

const ThemeContext = createContext<ThemeContextValue>({
  themePreference: 'system',
  effectiveTheme: 'light',
  temperatureUnit: 'celsius',
  setThemePreference: async () => {},
  refreshThemeFromSettings: async () => {}
})

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themePreference, setThemePrefState] = useState<AppSettings['theme']>('system')
  const [temperatureUnit, setTemperatureUnit] =
    useState<AppSettings['temperatureUnit']>('celsius')

  const refreshThemeFromSettings = useCallback(async () => {
    try {
      const settings = await window.api.settings.getAll()
      setThemePrefState(settings.theme)
      setTemperatureUnit(settings.temperatureUnit)
    } catch {
      // Используем системную тему по умолчанию
    }
  }, [])

  useEffect(() => {
    void refreshThemeFromSettings()
  }, [refreshThemeFromSettings])

  const setThemePreference = useCallback(async (theme: AppSettings['theme']) => {
    setThemePrefState(theme)
    try {
      await window.api.settings.set('theme', theme)
    } catch (err) {
      console.error('Ошибка смены темы:', err)
    }
  }, [])

  const effectiveTheme = useTheme(themePreference)

  return (
    <ThemeContext.Provider
      value={{
        themePreference,
        effectiveTheme,
        temperatureUnit,
        setThemePreference,
        refreshThemeFromSettings
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useThemeContext(): ThemeContextValue {
  return useContext(ThemeContext)
}
