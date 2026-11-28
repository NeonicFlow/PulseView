// Сервис системного трея с поддержкой динамического значка (стандартный / температура CPU / % CPU)
import { app, BrowserWindow, Menu, nativeImage, nativeTheme, Tray } from 'electron'
import { existsSync } from 'fs'
import path from 'path'
import type { AppSettings } from '../../shared/types'
import { IPC_CHANNELS } from '../ipc/channels'

export class TrayService {
  private tray: Tray | null = null
  private mainWindow: BrowserWindow
  private lastCpuLoad = 0
  private lastMemPercent = 0
  private lastCpuTemp = 0
  private monitoringEnabled = true
  private trayMode: AppSettings['trayMode'] = 'icon'
  private language: AppSettings['language'] = 'ru'
  private overlayVisible = false
  private overlayLocked = false
  private onQuitCallback: () => void
  private onToggleMonitoringCallback?: () => void
  private onToggleOverlayCallback?: () => void
  private onToggleOverlayLockCallback?: () => void

  constructor(
    mainWindow: BrowserWindow,
    onQuit: () => void,
    onToggleMonitoring?: () => void,
    onToggleOverlay?: () => void,
    onToggleOverlayLock?: () => void
  ) {
    this.mainWindow = mainWindow
    this.onQuitCallback = onQuit
    this.onToggleMonitoringCallback = onToggleMonitoring
    this.onToggleOverlayCallback = onToggleOverlay
    this.onToggleOverlayLockCallback = onToggleOverlayLock
  }

  private resolveTrayIconPath(): string {
    const candidates = [
      path.join(process.resourcesPath || '', 'assets', 'tray', 'tray-icon.png'),
      path.join(app.getAppPath(), 'assets', 'tray', 'tray-icon.png'),
      path.join(__dirname, '../../assets/tray/tray-icon.png'),
      path.join(app.getAppPath(), 'build', 'icon.ico'),
      path.join(__dirname, '../../build/icon.ico')
    ]
    for (const candidate of candidates) {
      if (candidate && existsSync(candidate)) {
        return candidate
      }
    }
    return ''
  }

  /** Создать стандартную или динамическую цифровую иконку для трея */
  private buildTrayIcon(): Electron.NativeImage {
    if (this.trayMode === 'icon') {
      const iconPath = this.resolveTrayIconPath()
      const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty()
      if (!icon.isEmpty()) return icon

      const svgDataUrl =
        'data:image/svg+xml;base64,' +
        Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">` +
            `<rect x="1.75" y="1.75" width="12.5" height="12.5" rx="2" fill="none" stroke="#0078d4" stroke-width="1.5"/>` +
            `<path d="M2.5 8 H5.2 L7 4.2 L9 11.8 L10.8 8 H13.5" fill="none" stroke="#0078d4" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>` +
            `</svg>`
        ).toString('base64')
      return nativeImage.createFromDataURL(svgDataUrl)
    }

    const isTemp = this.trayMode === 'cpuTemp'
    const num = isTemp ? Math.round(this.lastCpuTemp) : Math.round(this.lastCpuLoad)
    const label = isTemp && num <= 0 ? '--' : String(Math.min(99, Math.max(0, num)))
    const color =
      !this.monitoringEnabled
        ? '#888888'
        : isTemp
          ? num >= 85
            ? '#e81123'
            : num >= 70
              ? '#f7630c'
              : '#16c60c'
          : num >= 85
            ? '#e81123'
            : num >= 60
              ? '#f7630c'
              : '#0078d4'

    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
      `<rect x="1" y="1" width="30" height="30" rx="6" fill="#181818" stroke="${color}" stroke-width="2.5"/>` +
      `<text x="16" y="22.5" text-anchor="middle" fill="${color}" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${label.length > 2 ? 15 : 18}">${label}</text>` +
      `</svg>`

    return nativeImage
      .createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'))
      .resize({ width: 16, height: 16 })
  }

  createTray(): void {
    try {
      this.tray = new Tray(this.buildTrayIcon())
      this.tray.setToolTip('PulseView — Мониторинг ПК')
      this.rebuildContextMenu()

      this.tray.on('double-click', () => {
        this.showMainWindow()
      })

      this.tray.on('click', () => {
        if (this.mainWindow.isVisible() && !this.mainWindow.isMinimized()) {
          this.mainWindow.focus()
        } else {
          this.showMainWindow()
        }
      })

      nativeTheme.on('updated', () => {
        this.refreshIcon()
        this.rebuildContextMenu()
      })
    } catch (err) {
      console.error('Ошибка создания иконки трея:', err)
    }
  }

  private refreshIcon(): void {
    if (!this.tray) return
    this.tray.setImage(this.buildTrayIcon())
  }

  showMainWindow(): void {
    if (this.mainWindow.isDestroyed()) return
    if (this.mainWindow.isMinimized()) {
      this.mainWindow.restore()
    }
    this.mainWindow.show()
    this.mainWindow.focus()
  }

  private rebuildContextMenu(): void {
    if (!this.tray) return

    const isEn = this.language === 'en'
    const cpuText = `CPU: ${this.lastCpuLoad.toFixed(0)}%${this.lastCpuTemp > 0 ? ` (${Math.round(this.lastCpuTemp)}°C)` : ''}`
    const ramText = `RAM: ${this.lastMemPercent.toFixed(0)}%`

    const menu = Menu.buildFromTemplate([
      {
        label: isEn ? 'Open PulseView' : 'Открыть PulseView',
        click: () => this.showMainWindow()
      },
      {
        label: this.overlayVisible
          ? isEn
            ? 'Hide Mini Overlay'
            : 'Скрыть мини-оверлей'
          : isEn
            ? 'Show Mini Overlay'
            : 'Показать мини-оверлей',
        click: () => {
          this.onToggleOverlayCallback?.()
        }
      },
      {
        label: this.overlayLocked
          ? isEn
            ? 'Unlock Overlay'
            : 'Открепить оверлей'
          : isEn
            ? 'Lock Overlay on Screen'
            : 'Закрепить оверлей на экране',
        enabled: this.overlayVisible,
        click: () => {
          this.onToggleOverlayLockCallback?.()
        }
      },
      { type: 'separator' },
      { label: cpuText, enabled: false },
      { label: ramText, enabled: false },
      { type: 'separator' },
      {
        label: this.monitoringEnabled
          ? isEn
            ? 'Pause Monitoring'
            : 'Приостановить мониторинг'
          : isEn
            ? 'Resume Monitoring'
            : 'Возобновить мониторинг',
        click: () => {
          this.onToggleMonitoringCallback?.()
        }
      },
      {
        label: isEn ? 'Settings' : 'Настройки',
        click: () => {
          this.showMainWindow()
          if (!this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send(IPC_CHANNELS.APP_NAVIGATE, '/settings')
          }
        }
      },
      { type: 'separator' },
      {
        label: isEn ? 'Exit' : 'Выход',
        click: () => {
          this.onQuitCallback()
        }
      }
    ])

    this.tray.setContextMenu(menu)
  }

  updateStats(cpuLoad: number, memPercent: number, cpuTemp = 0): void {
    if (!this.tray) return
    const nextCpu = Number.isFinite(cpuLoad) ? Math.round(cpuLoad) : 0
    const nextMem = Number.isFinite(memPercent) ? Math.round(memPercent) : 0
    const nextTemp = Number.isFinite(cpuTemp) ? Math.round(cpuTemp) : 0

    if (
      Math.round(this.lastCpuLoad) === nextCpu &&
      Math.round(this.lastMemPercent) === nextMem &&
      Math.round(this.lastCpuTemp) === nextTemp
    ) {
      return
    }

    this.lastCpuLoad = nextCpu
    this.lastMemPercent = nextMem
    this.lastCpuTemp = nextTemp

    const tempPart = nextTemp > 0 ? ` | ${nextTemp}°C` : ''
    const statusSuffix = this.monitoringEnabled
      ? ''
      : this.language === 'en'
        ? ' [Paused]'
        : ' [Пауза]'
    this.tray.setToolTip(`PulseView — CPU: ${nextCpu}%${tempPart} | RAM: ${nextMem}%${statusSuffix}`)
    if (this.trayMode !== 'icon') {
      this.refreshIcon()
    }
    this.rebuildContextMenu()
  }

  setTrayMode(mode: AppSettings['trayMode']): void {
    if (this.trayMode === mode) return
    this.trayMode = mode
    this.refreshIcon()
  }

  setLanguage(language: AppSettings['language']): void {
    if (this.language === language) return
    this.language = language
    if (this.tray && !this.monitoringEnabled) {
      this.tray.setToolTip(
        language === 'en' ? 'PulseView — Monitoring paused' : 'PulseView — Мониторинг на паузе'
      )
    }
    this.rebuildContextMenu()
  }

  setOverlayVisible(visible: boolean): void {
    this.overlayVisible = visible
    this.rebuildContextMenu()
  }

  setOverlayLocked(locked: boolean): void {
    this.overlayLocked = locked
    this.rebuildContextMenu()
  }

  setMonitoringEnabled(enabled: boolean): void {
    this.monitoringEnabled = enabled
    if (!this.tray) return
    if (!enabled) {
      this.tray.setToolTip('PulseView — Мониторинг на паузе')
    }
    this.refreshIcon()
    this.rebuildContextMenu()
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }
}
