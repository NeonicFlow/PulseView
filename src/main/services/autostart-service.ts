// Сервис управления автозапуском приложения в Windows через реестр (HKCU\...\Run)
import { app } from 'electron'
import { settingsStore } from './settings-store'

export class AutostartService {
  /** Включить или отключить автозапуск при входе пользователя в Windows */
  static setAutostart(enabled: boolean): void {
    try {
      const startMinimized = settingsStore.get('startMinimized')
      const args: string[] = []
      if (startMinimized) {
        args.push('--minimized')
      }

      app.setLoginItemSettings({
        openAtLogin: enabled,
        openAsHidden: startMinimized,
        path: process.execPath,
        args
      })
    } catch (err) {
      console.error('Не удалось изменить настройки автозапуска:', err)
    }
  }

  /** Проверить текущее состояние автозапуска в системе */
  static getAutostartEnabled(): boolean {
    try {
      const settings = app.getLoginItemSettings()
      return settings.openAtLogin
    } catch {
      return false
    }
  }

  /** Синхронизировать состояние автозапуска с сохранёнными настройками */
  static syncWithSettings(): void {
    const enabled = settingsStore.get('autostart')
    this.setAutostart(enabled)
  }
}
