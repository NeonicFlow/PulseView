// Сервис системных уведомлений Windows (перегрев датчиков, события USB)
import { app, nativeImage, Notification } from 'electron'
import { existsSync } from 'fs'
import path from 'path'
import type { TemperatureData, UsbDevice } from '../../shared/types'
import { settingsStore } from './settings-store'

export class NotificationService {
  private lastNotificationTime = new Map<string, number>()
  private readonly cooldownMs = 60_000 // Задержка 1 минута между повторными уведомлениями по одному датчику

  /** Получить иконку приложения для уведомлений */
  private getIcon(): Electron.NativeImage | undefined {
    const candidates = [
      path.join(process.resourcesPath || '', 'assets', 'tray', 'tray-icon@2x.png'),
      path.join(app.getAppPath(), 'build', 'icon.png'),
      path.join(__dirname, '../../build/icon.png')
    ]
    for (const p of candidates) {
      if (p && existsSync(p)) {
        const img = nativeImage.createFromPath(p)
        if (!img.isEmpty()) return img
      }
    }
    return undefined
  }

  /** Отправить системное уведомление Windows */
  private sendNotification(title: string, body: string): void {
    try {
      if (!Notification.isSupported()) return
      const notification = new Notification({
        title,
        body,
        icon: this.getIcon()
      })
      notification.show()
    } catch (err) {
      console.error('Ошибка отправки уведомления:', err)
    }
  }

  /** Проверить все датчики температуры на превышение порога перегрева */
  checkTemperatures(temps: TemperatureData, thresholdOverride?: number): void {
    const enabled = settingsStore.get('overheatNotifications')
    if (!enabled) return

    const threshold = thresholdOverride ?? settingsStore.get('overheatThreshold')
    const now = Date.now()

    const isEn = settingsStore.get('language') === 'en'
    const checks: Array<{ key: string; label: string; temp: number }> = []

    if (temps.cpu.current > 0) {
      checks.push({ key: 'cpu', label: isEn ? 'Processor (CPU)' : 'Процессор (CPU)', temp: temps.cpu.current })
    }
    if (temps.gpu.current > 0) {
      checks.push({ key: 'gpu', label: isEn ? 'Graphics (GPU)' : 'Видеокарта (GPU)', temp: temps.gpu.current })
    }
    for (const disk of temps.disks) {
      if (disk.temp > 0) {
        checks.push({
          key: `disk:${disk.name}`,
          label: `${isEn ? 'Drive' : 'Накопитель'} ${disk.name}`,
          temp: disk.temp
        })
      }
    }

    for (const item of checks) {
      if (item.temp >= threshold) {
        const last = this.lastNotificationTime.get(item.key) ?? 0
        if (now - last >= this.cooldownMs) {
          this.lastNotificationTime.set(item.key, now)
          this.sendNotification(
            isEn ? 'PulseView — Overheat Warning' : 'PulseView — Предупреждение о перегреве',
            isEn
              ? `${item.label}: ${Math.round(item.temp)}°C (threshold ${threshold}°C)`
              : `${item.label}: ${Math.round(item.temp)}°C (порог ${threshold}°C)`
          )
        }
      }
    }
  }

  /** Уведомить о подключении или отключении USB-устройства */
  notifyUsbChange(added: UsbDevice[], removed: UsbDevice[]): void {
    if (added.length === 0 && removed.length === 0) return
    const isEn = settingsStore.get('language') === 'en'

    for (const dev of added.slice(0, 2)) {
      this.sendNotification(
        isEn ? 'USB device connected' : 'USB-устройство подключено',
        `${dev.name} (${dev.vid}:${dev.pid})`
      )
    }
    for (const dev of removed.slice(0, 2)) {
      this.sendNotification(
        isEn ? 'USB device disconnected' : 'USB-устройство отключено',
        `${dev.name} (${dev.vid}:${dev.pid})`
      )
    }
  }
}
