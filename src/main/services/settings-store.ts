// Хранилище пользовательских настроек в %APPDATA%\pulseview\config.json на базе electron-store
import Store from 'electron-store'
import type { AppSettings, OverlaySettings } from '../../shared/types'

export const DEFAULT_OVERLAY_SETTINGS: OverlaySettings = {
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
}

// Значения настроек по умолчанию (оповещения о перегреве изначально выключены)
export const DEFAULT_SETTINGS: AppSettings = {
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
  overlay: DEFAULT_OVERLAY_SETTINGS,
  windowBounds: null
}

const store = new Store<AppSettings>({
  name: 'config',
  defaults: DEFAULT_SETTINGS,
  schema: {
    autostart: { type: 'boolean', default: false },
    startMinimized: { type: 'boolean', default: false },
    closeToTray: { type: 'boolean', default: true },
    pollInterval: { type: 'number', enum: [1, 2, 5], default: 2 },
    theme: { type: 'string', enum: ['system', 'dark', 'light'], default: 'system' },
    temperatureUnit: { type: 'string', enum: ['celsius', 'fahrenheit'], default: 'celsius' },
    overheatThreshold: { type: 'number', minimum: 40, maximum: 115, default: 85 },
    overheatNotifications: { type: 'boolean', default: false },
    lhmPath: { anyOf: [{ type: 'null' }, { type: 'string' }], default: null },
    sensorsAutoSetupAttempted: { type: 'boolean', default: false },
    trayMode: { type: 'string', enum: ['icon', 'cpuTemp', 'cpuLoad'], default: 'icon' },
    language: { type: 'string', enum: ['ru', 'en'], default: 'ru' },
    overlay: {
      type: 'object',
      properties: {
        size: { type: 'string', enum: ['sm', 'md', 'lg'], default: 'md' },
        opacity: { type: 'number', minimum: 30, maximum: 100, default: 90 },
        locked: { type: 'boolean', default: false },
        position: {
          anyOf: [
            { type: 'null' },
            {
              type: 'object',
              properties: { x: { type: 'number' }, y: { type: 'number' } },
              required: ['x', 'y']
            }
          ],
          default: null
        },
        showCpu: { type: 'boolean', default: true },
        showGpu: { type: 'boolean', default: true },
        showRam: { type: 'boolean', default: true },
        showFps: { type: 'boolean', default: true },
        showNet: { type: 'boolean', default: true },
        showTime: { type: 'boolean', default: false }
      },
      default: DEFAULT_OVERLAY_SETTINGS
    },
    windowBounds: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
            width: { type: 'number' },
            height: { type: 'number' }
          },
          required: ['x', 'y', 'width', 'height']
        }
      ],
      default: null
    }
  }
})

export const settingsStore = {
  getAll(): AppSettings {
    try {
      const raw = store.store
      return {
        ...DEFAULT_SETTINGS,
        ...raw,
        overlay: { ...DEFAULT_OVERLAY_SETTINGS, ...(raw.overlay || {}) }
      }
    } catch {
      return { ...DEFAULT_SETTINGS }
    }
  },

  get<K extends keyof AppSettings>(key: K): AppSettings[K] {
    try {
      if (key === 'overlay') {
        return { ...DEFAULT_OVERLAY_SETTINGS, ...(store.get('overlay') || {}) } as AppSettings[K]
      }
      return store.get(key, DEFAULT_SETTINGS[key])
    } catch {
      return DEFAULT_SETTINGS[key]
    }
  },

  set<K extends keyof AppSettings>(key: K, value: AppSettings[K]): AppSettings {
    try {
      store.set(key, value)
    } catch (err) {
      console.error('Ошибка сохранения настройки:', key, err)
    }
    return this.getAll()
  },

  reset(): AppSettings {
    try {
      const currentBounds = store.get('windowBounds', null)
      store.clear()
      store.set(DEFAULT_SETTINGS)
      if (currentBounds) {
        store.set('windowBounds', currentBounds)
      }
    } catch (err) {
      console.error('Ошибка сброса настроек:', err)
    }
    return this.getAll()
  }
}
