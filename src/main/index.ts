// Точка входа главного процесса (Main Process) PulseView
import { app, BrowserWindow, nativeTheme, screen } from 'electron'
import { existsSync } from 'fs'
import path from 'path'
import type { AppSettings, LiveData, OverlaySettings } from '../shared/types'
import { getMonitors, invalidateMonitorsCache } from './collectors/monitors'
import { getPeripherals } from './collectors/peripherals'
import {
  getBatteryInfo,
  getCpuInfo,
  getFastCpuLoad,
  getFastMemorySummary,
  getFastNetworkStats,
  getGpuInfo,
  getLogicalVolumes,
  getMemoryInfo,
  getMotherboardInfo,
  getOsInfo,
  getStorageIO,
  getStorageInfo,
  getUserAvatarDataUrl
} from './collectors/system-info'
import {
  getTemperatures,
  isLhmRunning,
  isPawnIoInstalled,
  SENSORS_BRIDGE_PORT
} from './collectors/temperature'
import { diffUsbDevices, getUsbDevices } from './collectors/usb-devices'
import { IPC_CHANNELS } from './ipc/channels'
import { registerIpcHandlers } from './ipc/handlers'
import { AutostartService } from './services/autostart-service'
import { NotificationService } from './services/notification-service'
import { settingsStore } from './services/settings-store'
import { TrayService } from './services/tray-service'
import { disposePowerShellWorker, runPowerShellText } from './utils/powershell'

let mainWindow: BrowserWindow | null = null
let overlayWindow: BrowserWindow | null = null
let trayService: TrayService | null = null
let pollTimer: NodeJS.Timeout | null = null
let usbPollCounter = 0
let isPolling = false
let monitoringEnabled = true
let isQuitting = false

const notificationService = new NotificationService()

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    trayService?.showMainWindow()
  })
}

function resolveWindowIcon(): string | undefined {
  const candidates = [
    path.join(process.resourcesPath || '', 'assets', 'tray', 'app-icon.ico'),
    path.join(process.resourcesPath || '', 'assets', 'tray', 'app-icon.png'),
    path.join(app.getAppPath(), 'build', 'icon.ico'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '../../build/icon.ico'),
    path.join(__dirname, '../../build/icon.png'),
    path.join(process.resourcesPath || '', 'assets', 'tray', 'tray-icon@2x.png')
  ]
  return candidates.find((p) => p && existsSync(p))
}

function resolveLhmAsset(fileName: string): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'assets', 'lhm', fileName),
    path.join(app.getAppPath(), 'assets', 'lhm', fileName),
    path.join(__dirname, '../../assets/lhm', fileName)
  ]
  return candidates.find((p) => p && existsSync(p)) || ''
}

function getSafeWindowBounds(): { x?: number; y?: number; width: number; height: number } {
  const saved = settingsStore.get('windowBounds')
  if (!saved) {
    return { width: 1200, height: 800 }
  }

  const displays = screen.getAllDisplays()
  const isVisible = displays.some((d) => {
    const b = d.bounds
    return (
      saved.x >= b.x - 100 &&
      saved.y >= b.y - 50 &&
      saved.x < b.x + b.width - 100 &&
      saved.y < b.y + b.height - 50
    )
  })

  if (!isVisible) {
    return { width: saved.width || 1200, height: saved.height || 800 }
  }
  return saved
}

function applyNativeTheme(theme: AppSettings['theme']): void {
  nativeTheme.themeSource = theme
}

/** Рассчитать стартовую ширину/высоту окна оверлея под выбранный размер и активные метрики */
function calcOverlayDimensions(ov: OverlaySettings): { width: number; height: number } {
  const scale = ov.size === 'lg' ? 1.15 : ov.size === 'sm' ? 0.88 : 1
  const itemsWidth =
    (ov.showCpu ? 78 : 0) +
    (ov.showGpu ? 78 : 0) +
    (ov.showRam ? 54 : 0) +
    (ov.showFps ? 48 : 0) +
    (ov.showNet ? 74 : 0) +
    (ov.showTime ? 42 : 0)

  const count =
    (ov.showCpu ? 1 : 0) +
    (ov.showGpu ? 1 : 0) +
    (ov.showRam ? 1 : 0) +
    (ov.showFps ? 1 : 0) +
    (ov.showNet ? 1 : 0) +
    (ov.showTime ? 1 : 0)

  const separatorsW = Math.max(0, count - 1) * 11
  const basePad = ov.locked ? 24 : 62
  const width = Math.max(96, Math.round((itemsWidth + separatorsW + basePad) * scale))
  const height = ov.size === 'lg' ? 34 : ov.size === 'sm' ? 24 : 28
  return { width, height }
}

/** Подогнать размер окна оверлея точно под его DOM-содержимое */
function resizeOverlayWindow(width: number, height: number): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  const safeW = Math.max(80, Math.min(1200, Math.ceil(width)))
  const safeH = Math.max(22, Math.min(80, Math.ceil(height)))
  const [curW, curH] = overlayWindow.getSize()
  if (curW === safeW && curH === safeH) return
  overlayWindow.setResizable(true)
  overlayWindow.setSize(safeW, safeH)
  overlayWindow.setResizable(false)
}

/** Оповестить окна и трей об изменении параметров оверлея */
function broadcastOverlaySettings(ov: OverlaySettings): void {
  trayService?.setOverlayLocked(ov.locked)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC_CHANNELS.OVERLAY_SETTINGS_CHANGED, ov)
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send(IPC_CHANNELS.OVERLAY_SETTINGS_CHANGED, ov)
  }
}

/** Сбросить блокировку оверлея (чтобы при повторном включении он всегда был откреплён) */
function resetOverlayLock(): OverlaySettings {
  const current = settingsStore.get('overlay')
  if (!current.locked) return current
  const unlocked: OverlaySettings = { ...current, locked: false }
  settingsStore.set('overlay', unlocked)
  return unlocked
}

/** Применить настройки размера, закрепления и прозрачности к открытому окну оверлея */
function applyOverlaySettings(ov: OverlaySettings): void {
  broadcastOverlaySettings(ov)
  if (!overlayWindow || overlayWindow.isDestroyed()) return

  const { width, height } = calcOverlayDimensions(ov)
  resizeOverlayWindow(width, height)
  overlayWindow.setIgnoreMouseEvents(ov.locked, { forward: true })
}

function setOverlayPresetPosition(
  preset: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right'
): void {
  const ov = settingsStore.get('overlay')
  const [winW, winH] =
    overlayWindow && !overlayWindow.isDestroyed()
      ? overlayWindow.getSize()
      : (() => {
          const d = calcOverlayDimensions(ov)
          return [d.width, d.height]
        })()
  const wa = screen.getPrimaryDisplay().workArea
  const margin = 14

  let x = wa.x + margin
  let y = wa.y + margin

  if (preset === 'top-center') {
    x = wa.x + Math.round((wa.width - winW) / 2)
  } else if (preset === 'top-right') {
    x = wa.x + wa.width - winW - margin
  } else if (preset === 'bottom-left') {
    y = wa.y + wa.height - winH - margin
  } else if (preset === 'bottom-right') {
    x = wa.x + wa.width - winW - margin
    y = wa.y + wa.height - winH - margin
  }

  const nextOv: OverlaySettings = { ...ov, position: { x, y } }
  settingsStore.set('overlay', nextOv)
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setPosition(x, y)
  }
}

function setOverlayLockedState(locked: boolean): boolean {
  const ov = settingsStore.get('overlay')
  const nextOv: OverlaySettings = { ...ov, locked }
  settingsStore.set('overlay', nextOv)
  applyOverlaySettings(nextOv)
  return locked
}

function notifyOverlayVisibility(visible: boolean): void {
  trayService?.setOverlayVisible(visible)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC_CHANNELS.OVERLAY_STATE_CHANGED, visible)
  }
}

function toggleOverlayWindow(): boolean {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (overlayWindow.isVisible()) {
      overlayWindow.hide()
      const unlocked = resetOverlayLock()
      broadcastOverlaySettings(unlocked)
      notifyOverlayVisibility(false)
      return false
    } else {
      const unlocked = resetOverlayLock()
      applyOverlaySettings(unlocked)
      overlayWindow.showInactive()
      notifyOverlayVisibility(true)
      return true
    }
  }

  const ov = resetOverlayLock()
  const { width, height } = calcOverlayDimensions(ov)
  const wa = screen.getPrimaryDisplay().workArea
  const startX = ov.position?.x ?? wa.x + Math.max(16, Math.round((wa.width - width) / 2))
  const startY = ov.position?.y ?? wa.y + 12

  overlayWindow = new BrowserWindow({
    width,
    height,
    x: startX,
    y: startY,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setIgnoreMouseEvents(false, { forward: true })

  let posTimer: NodeJS.Timeout | null = null
  overlayWindow.on('move', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return
    if (posTimer) clearTimeout(posTimer)
    posTimer = setTimeout(() => {
      if (!overlayWindow || overlayWindow.isDestroyed()) return
      const [x, y] = overlayWindow.getPosition()
      const current = settingsStore.get('overlay')
      settingsStore.set('overlay', { ...current, position: { x, y } })
    }, 300)
  })

  overlayWindow.on('closed', () => {
    overlayWindow = null
    const unlocked = resetOverlayLock()
    broadcastOverlaySettings(unlocked)
    notifyOverlayVisibility(false)
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void overlayWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}#/overlay`)
  } else {
    void overlayWindow.loadFile(path.join(__dirname, '../renderer/index.html'), { hash: '/overlay' })
  }

  broadcastOverlaySettings(ov)
  notifyOverlayVisibility(true)
  return true
}

/** Единая автонастройка датчиков (PawnIO + фоновая служба) за 1 UAC */
async function setupSensorsOneClick(): Promise<{ status: string }> {
  const sensorsExe = resolveLhmAsset('PulseViewSensors.exe')
  const pawnSetupExe = resolveLhmAsset('PawnIO_setup.exe')
  if (!sensorsExe) return { status: 'not-found' }

  const pawnInstalled = await isPawnIoInstalled(true)
  const escapedSensors = sensorsExe.replace(/'/g, "''")
  const escapedPawn = pawnSetupExe.replace(/'/g, "''")

  const lines: string[] = []
  if (!pawnInstalled && pawnSetupExe) {
    lines.push(`Start-Process -FilePath '${escapedPawn}' -ArgumentList '-install' -Wait`)
  }
  lines.push(
    `$action = New-ScheduledTaskAction -Execute '${escapedSensors}' -Argument '--port ${SENSORS_BRIDGE_PORT} --service'`,
    `$trigger = New-ScheduledTaskTrigger -AtLogOn`,
    `$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Highest`,
    `$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)`,
    `Register-ScheduledTask -TaskName 'PulseViewSensorsBridge' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null`,
    `try { Invoke-RestMethod -Uri 'http://127.0.0.1:${SENSORS_BRIDGE_PORT}/shutdown' -Method Post -TimeoutSec 1 } catch {}`,
    `Start-ScheduledTask -TaskName 'PulseViewSensorsBridge'`
  )

  const encodedCmd = Buffer.from(lines.join('; '), 'utf16le').toString('base64')
  const out = await runPowerShellText(
    `
    try {
      Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encodedCmd}' -Verb RunAs -WindowStyle Hidden -Wait -ErrorAction Stop
      'ok'
    } catch {
      'canceled'
    }
    `,
    65000
  )

  if (out === 'ok') {
    await isPawnIoInstalled(true)
    setTimeout(() => void getTemperatures(true), 1200)
  }
  return { status: out || 'canceled' }
}

/** При старте пробуем поднять уже установленный мост без UAC; если ничего не настроено — запускаем 1-разовую автонастройку */
async function autoBootstrapSensors(): Promise<void> {
  try {
    const active = await isLhmRunning()
    if (active) return

    // Пробуем без UAC запустить задачу Планировщика, если она уже была создана при установке
    const startedTask = await runPowerShellText(
      `try { Start-ScheduledTask -TaskName 'PulseViewSensorsBridge' -ErrorAction Stop; '1' } catch { '0' }`,
      3000
    )
    if (startedTask.trim() === '1') {
      setTimeout(() => void getTemperatures(true), 1000)
      return
    }

    // Если ещё никогда не пробовали настроить PawnIO+службу, выполняем 1-разовую автонастройку
    if (!settingsStore.get('sensorsAutoSetupAttempted')) {
      settingsStore.set('sensorsAutoSetupAttempted', true)
      await setupSensorsOneClick()
    }
  } catch {
    // ignore
  }
}

function warmupCollectors(): void {
  void Promise.allSettled([
    getCpuInfo(),
    getOsInfo(),
    getUserAvatarDataUrl(),
    getGpuInfo(),
    getMemoryInfo(),
    getMotherboardInfo(),
    getStorageInfo(),
    getLogicalVolumes(),
    getMonitors(),
    getUsbDevices(),
    getPeripherals(),
    getBatteryInfo()
  ])
}

function startPollingLoop(intervalSec: number): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  if (!monitoringEnabled) return

  const runPoll = async (): Promise<void> => {
    if (!monitoringEnabled || !mainWindow || mainWindow.isDestroyed() || isPolling) return
    isPolling = true

    try {
      const cpuLoad = getFastCpuLoad()
      const memFast = getFastMemorySummary()
      const ov = settingsStore.get('overlay')
      const overlayVisible = Boolean(
        overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()
      )
      const wantFps = overlayVisible && ov.showFps

      const [gpuInfo, netStats, storageIo, temps] = await Promise.all([
        getGpuInfo(),
        getFastNetworkStats(),
        getStorageIO(),
        getTemperatures(false, wantFps)
      ])

      const coreClocks = temps.cpu.coreClocks
      const liveFreqGhz =
        coreClocks && coreClocks.length > 0
          ? Number(
              (coreClocks.reduce((sum, mhz) => sum + mhz, 0) / coreClocks.length / 1000).toFixed(2)
            )
          : cpuLoad.frequency

      const liveData: LiveData = {
        timestamp: Date.now(),
        cpu: {
          load: cpuLoad.totalLoad,
          coreLoads: cpuLoad.coreLoads,
          frequency: liveFreqGhz,
          temperature: temps.cpu.current || 0
        },
        temperatures: temps,
        fps: temps.fps ?? 0,
        gpu: {
          load: temps.gpu.load ?? 0,
          temperature: temps.gpu.current || gpuInfo.temperatureGpu || 0,
          memoryUsed: temps.gpu.memoryUsed || gpuInfo.vramUsed || 0
        },
        memory: {
          usedPercent: memFast.percent,
          used: memFast.used,
          total: memFast.total
        },
        network: {
          rxSec: netStats.rxSec,
          txSec: netStats.txSec
        },
        storage: [
          {
            name: 'Total I/O',
            readSpeed: storageIo.readSpeed,
            writeSpeed: storageIo.writeSpeed
          }
        ]
      }

      mainWindow.webContents.send(IPC_CHANNELS.SYSTEM_LIVE_DATA, liveData)
      if (overlayVisible) {
        overlayWindow?.webContents.send(IPC_CHANNELS.SYSTEM_LIVE_DATA, liveData)
      }

      trayService?.updateStats(cpuLoad.totalLoad, memFast.percent, temps.cpu.current)
      notificationService.checkTemperatures(temps)

      usbPollCounter += 1
      if (usbPollCounter % 3 === 0) {
        const usbList = await getUsbDevices(true)
        const diff = diffUsbDevices(usbList)
        if (diff.added.length > 0 || diff.removed.length > 0) {
          mainWindow.webContents.send(IPC_CHANNELS.SYSTEM_USB_EVENT, diff)
          notificationService.notifyUsbChange(diff.added, diff.removed)
        }
      }
    } catch (err) {
      console.error('Ошибка цикла опроса телеметрии:', err)
    } finally {
      isPolling = false
    }
  }

  setTimeout(() => void runPoll(), 250)
  pollTimer = setInterval(() => void runPoll(), Math.max(1, intervalSec) * 1000)
}

function createMainWindow(): void {
  const settings = settingsStore.getAll()
  if (settings.overlay.locked) {
    settingsStore.set('overlay', { ...settings.overlay, locked: false })
  }
  applyNativeTheme(settings.theme)

  const bounds = getSafeWindowBounds()
  const isDarkBg =
    settings.theme === 'dark' || (settings.theme === 'system' && nativeTheme.shouldUseDarkColors)

  const windowIcon = resolveWindowIcon()
  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    show: false,
    backgroundColor: isDarkBg ? '#1a1a1a' : '#f3f3f3',
    icon: windowIcon,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  if (windowIcon && process.platform === 'win32') {
    mainWindow.setIcon(windowIcon)
  }

  let boundsSaveTimer: NodeJS.Timeout | null = null
  const scheduleBoundsSave = (): void => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer)
    boundsSaveTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized()) return
      settingsStore.set('windowBounds', mainWindow.getBounds())
    }, 400)
  }

  mainWindow.on('resize', scheduleBoundsSave)
  mainWindow.on('move', scheduleBoundsSave)

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZE_CHANGE, true)
  })
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZE_CHANGE, false)
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting && settingsStore.get('closeToTray')) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  const startMinimizedFlag = process.argv.includes('--minimized') || settings.startMinimized
  mainWindow.once('ready-to-show', () => {
    if (!startMinimizedFlag) {
      mainWindow?.show()
    }
    void autoBootstrapSensors()
  })

  const setMonitoringState = (enabled: boolean): boolean => {
    monitoringEnabled = enabled
    trayService?.setMonitoringEnabled(enabled)
    if (enabled) {
      startPollingLoop(settingsStore.get('pollInterval'))
    } else if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.MONITORING_STATE_CHANGE, enabled)
    }
    return monitoringEnabled
  }

  trayService = new TrayService(
    mainWindow,
    () => {
      isQuitting = true
      app.quit()
    },
    () => {
      setMonitoringState(!monitoringEnabled)
    },
    () => {
      toggleOverlayWindow()
    },
    () => {
      setOverlayLockedState(!settingsStore.get('overlay').locked)
    }
  )
  trayService.setTrayMode(settings.trayMode)
  trayService.setLanguage(settings.language)
  trayService.createTray()

  registerIpcHandlers(mainWindow, {
    onSettingsChanged: (updated) => {
      applyNativeTheme(updated.theme)
      trayService?.setTrayMode(updated.trayMode)
      trayService?.setLanguage(updated.language)
      applyOverlaySettings(updated.overlay)
      startPollingLoop(updated.pollInterval)
    },
    onRequestClose: () => {
      if (settingsStore.get('closeToTray')) {
        mainWindow?.hide()
      } else {
        isQuitting = true
        app.quit()
      }
    },
    getMonitoringEnabled: () => monitoringEnabled,
    setMonitoringEnabled: setMonitoringState,
    toggleOverlay: toggleOverlayWindow,
    getOverlayVisible: () =>
      Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()),
    setOverlayLocked: setOverlayLockedState,
    setOverlayPreset: setOverlayPresetPosition,
    resizeOverlay: resizeOverlayWindow,
    setupSensorsOneClick
  })

  screen.on('display-added', invalidateMonitorsCache)
  screen.on('display-removed', invalidateMonitorsCache)
  screen.on('display-metrics-changed', invalidateMonitorsCache)

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  warmupCollectors()
  startPollingLoop(settings.pollInterval)
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.pulseview.app')
  AutostartService.syncWithSettings()
  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    } else {
      trayService?.showMainWindow()
    }
  })
})

app.on('before-quit', () => {
  isQuitting = true
  if (pollTimer) clearInterval(pollTimer)
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy()
  }
  trayService?.destroy()
  disposePowerShellWorker()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !settingsStore.get('closeToTray')) {
    app.quit()
  }
})
