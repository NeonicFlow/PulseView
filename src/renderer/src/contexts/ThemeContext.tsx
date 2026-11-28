// Контекст темы оформления и глобальных настроек отображения (тема, язык, единицы температуры)
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { AppSettings } from '../../../shared/types'
import { useTheme, type EffectiveTheme } from '../hooks/useTheme'

interface ThemeContextValue {
  themePreference: AppSettings['theme']
  effectiveTheme: EffectiveTheme
  temperatureUnit: AppSettings['temperatureUnit']
  language: AppSettings['language']
  setThemePreference: (theme: AppSettings['theme']) => Promise<void>
  setLanguage: (language: AppSettings['language']) => Promise<void>
  refreshThemeFromSettings: () => Promise<void>
  tr: (ru: string, en: string) => string
}

const ThemeContext = createContext<ThemeContextValue>({
  themePreference: 'system',
  effectiveTheme: 'light',
  temperatureUnit: 'celsius',
  language: 'ru',
  setThemePreference: async () => {},
  setLanguage: async () => {},
  refreshThemeFromSettings: async () => {},
  tr: (ru) => ru
})

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themePreference, setThemePrefState] = useState<AppSettings['theme']>('system')
  const [temperatureUnit, setTemperatureUnit] =
    useState<AppSettings['temperatureUnit']>('celsius')
  const [language, setLanguageState] = useState<AppSettings['language']>('ru')

  const refreshThemeFromSettings = useCallback(async () => {
    try {
      const settings = await window.api.settings.getAll()
      setThemePrefState(settings.theme)
      setTemperatureUnit(settings.temperatureUnit)
      setLanguageState(settings.language || 'ru')
      document.documentElement.lang = settings.language || 'ru'
    } catch {
      // Используем системную тему по умолчанию
    }
  }, [])

  useEffect(() => {
    void refreshThemeFromSettings()
    const unsubOv = window.api.app.onOverlaySettingsChanged(() => {
      void refreshThemeFromSettings()
    })
    return () => unsubOv()
  }, [refreshThemeFromSettings])

  const setThemePreference = useCallback(async (theme: AppSettings['theme']) => {
    setThemePrefState(theme)
    try {
      await window.api.settings.set('theme', theme)
    } catch (err) {
      console.error('Ошибка смены темы:', err)
    }
  }, [])

  const setLanguage = useCallback(async (lang: AppSettings['language']) => {
    setLanguageState(lang)
    document.documentElement.lang = lang
    try {
      await window.api.settings.set('language', lang)
    } catch (err) {
      console.error('Ошибка смены языка:', err)
    }
  }, [])

  const tr = useCallback((ru: string, en: string) => (language === 'en' ? en : ru), [language])

  const effectiveTheme = useTheme(themePreference)

  return (
    <ThemeContext.Provider
      value={{
        themePreference,
        effectiveTheme,
        temperatureUnit,
        language,
        setThemePreference,
        setLanguage,
        refreshThemeFromSettings,
        tr
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useThemeContext(): ThemeContextValue {
  return useContext(ThemeContext)
}
