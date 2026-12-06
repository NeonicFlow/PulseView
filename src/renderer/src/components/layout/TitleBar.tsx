// Кастомный заголовок окна в стиле Windows 11 (frameless + переключатель темы + системные кнопки)
import React, { useEffect, useState } from 'react'
import { Layers, Lock, Monitor, Moon, Sun, Unlock } from 'lucide-react'
import { useThemeContext } from '../../contexts/ThemeContext'

export const TitleBar: React.FC = () => {
  const [isMaximized, setIsMaximized] = useState(false)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const [overlayLocked, setOverlayLocked] = useState(false)
  const { themePreference, setThemePreference, language, setLanguage, tr } = useThemeContext()

  useEffect(() => {
    window.api.window
      .isMaximized()
      .then(setIsMaximized)
      .catch(() => {})
    window.api.app
      .getOverlayState()
      .then(setOverlayOpen)
      .catch(() => {})
    window.api.settings
      .getAll()
      .then((s) => setOverlayLocked(s.overlay.locked))
      .catch(() => {})

    const unsubscribe = window.api.window.onMaximizeChange(setIsMaximized)
    const unsubOv = window.api.app.onOverlaySettingsChanged((ov) => setOverlayLocked(ov.locked))
    const unsubOvState = window.api.app.onOverlayStateChanged(setOverlayOpen)
    return () => {
      unsubscribe()
      unsubOv()
      unsubOvState()
    }
  }, [])

  const handleToggleOverlay = async (): Promise<void> => {
    try {
      const next = await window.api.app.toggleOverlay()
      setOverlayOpen(next)
    } catch {
      // ignore
    }
  }

  const handleToggleLock = async (): Promise<void> => {
    try {
      const next = await window.api.app.setOverlayLocked(!overlayLocked)
      setOverlayLocked(next)
    } catch {
      // ignore
    }
  }

  const cycleTheme = (): void => {
    const next =
      themePreference === 'system' ? 'dark' : themePreference === 'dark' ? 'light' : 'system'
    void setThemePreference(next)
  }

  const themeLabel =
    themePreference === 'system'
      ? tr('Авто', 'Auto')
      : themePreference === 'dark'
        ? tr('Тёмная', 'Dark')
        : tr('Светлая', 'Light')

  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        {/* Упрощённый логотип PulseView (чип + линия пульса) */}
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect
            x="1.75"
            y="1.75"
            width="12.5"
            height="12.5"
            rx="2"
            fill="none"
            stroke="#0078d4"
            strokeWidth="1.5"
          />
          <path
            d="M 2.5 8 L 5.2 8 L 7 4.2 L 9 11.8 L 10.8 8 L 13.5 8"
            fill="none"
            stroke="#0078d4"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>PulseView</span>
      </div>

      <div className="titlebar-drag" />

      {overlayOpen && (
        <button
          type="button"
          className="titlebar-action-btn"
          style={overlayLocked ? { color: 'var(--warning)', background: 'rgba(247, 99, 12, 0.12)' } : undefined}
          onClick={() => void handleToggleLock()}
          title={
            overlayLocked
              ? tr('Открепить мини-оверлей (разрешить перетаскивание)', 'Unlock overlay (allow dragging)')
              : tr('Закрепить оверлей на экране (сквозные клики)', 'Lock overlay on screen (click-through)')
          }
        >
          {overlayLocked ? <Lock size={12} /> : <Unlock size={12} />}
          <span>{overlayLocked ? tr('Закреплён', 'Locked') : tr('Закрепить', 'Lock')}</span>
        </button>
      )}

      <button
        type="button"
        className="titlebar-action-btn"
        style={overlayOpen ? { color: 'var(--accent)', background: 'var(--accent-light)' } : undefined}
        onClick={() => void handleToggleOverlay()}
        title={tr('Показать / скрыть компактный мини-оверлей поверх всех окон', 'Show / hide floating mini overlay')}
      >
        <Layers size={12} />
        <span>{tr('Оверлей', 'Overlay')}</span>
      </button>

      <button
        type="button"
        className="titlebar-action-btn mono"
        onClick={() => void setLanguage(language === 'ru' ? 'en' : 'ru')}
        title={tr('Switch language (RU / EN)', 'Переключить язык (RU / EN)')}
      >
        <span>{language === 'en' ? 'EN' : 'RU'}</span>
      </button>

      <button
        type="button"
        className="titlebar-action-btn"
        onClick={cycleTheme}
        title={tr('Переключить тему (Системная / Тёмная / Светлая)', 'Cycle theme (System / Dark / Light)')}
      >
        {themePreference === 'dark' ? (
          <Moon size={12} />
        ) : themePreference === 'light' ? (
          <Sun size={12} />
        ) : (
          <Monitor size={12} />
        )}
        <span>{themeLabel}</span>
      </button>

      <div className="titlebar-buttons">
        <button
          type="button"
          className="titlebar-btn"
          title={tr('Свернуть', 'Minimize')}
          aria-label={tr('Свернуть', 'Minimize')}
          onClick={() => window.api.window.minimize()}
        >
          <svg viewBox="0 0 10 10">
            <line x1="0" y1="5" x2="10" y2="5" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>

        <button
          type="button"
          className="titlebar-btn"
          title={isMaximized ? tr('Восстановить', 'Restore') : tr('Развернуть', 'Maximize')}
          aria-label={isMaximized ? tr('Восстановить', 'Restore') : tr('Развернуть', 'Maximize')}
          onClick={() => window.api.window.maximize()}
        >
          {isMaximized ? (
            <svg viewBox="0 0 10 10">
              <path
                d="M2.5 2.5 V0.5 H9.5 V7.5 H7.5 M0.5 2.5 H7.5 V9.5 H0.5 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 10 10">
              <rect
                x="0.5"
                y="0.5"
                width="9"
                height="9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
              />
            </svg>
          )}
        </button>

        <button
          type="button"
          className="titlebar-btn close"
          title={tr('Закрыть', 'Close')}
          aria-label={tr('Закрыть', 'Close')}
          onClick={() => window.api.window.close()}
        >
          <svg viewBox="0 0 10 10">
            <path
              d="M1 1 L9 9 M9 1 L1 9"
              stroke="currentColor"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </header>
  )
}
