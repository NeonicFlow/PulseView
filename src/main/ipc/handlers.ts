// Регистрация всех IPC-обработчиков с валидацией каналов и параметров
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { existsSync } from 'fs'
import path from 'path'
import type { AppSettings, OverviewData } from '../../shared/types'
import { getMonitors } from '../collectors/monitors'
import { getPeripherals } from '../collectors/peripherals'
import {
  checkNetworkPing,
  getBatteryInfo,
  getCpuInfo,
  getCpuLoad,
  getGpuInfo,
  getLogicalVolumes,
  getMemoryInfo,
  getMotherboardInfo,
  getNetworkInfo,
  getOsInfo,
  getProcessesList,
  getStorageInfo,
  getUserAvatarDataUrl,
  killProcessByPid,
  setWindowsPowerPlan
} from '../collectors/system-info'
import {
  getTemperatures,
  isLhmRunning,
  isPawnIoInstalled,
  SENSORS_BRIDGE_PORT
} from '../collectors/temperature'
import { getUsbDevices } from '../collectors/usb-devices'
import { AutostartService } from '../services/autostart-service'
import { ExportService } from '../services/export-service'
import { DEFAULT_SETTINGS, settingsStore } from '../services/settings-store'
import { runPowerShellText } from '../utils/powershell'
import { IPC_CHANNELS } from './channels'

/** Экранирование HTML-символов для безопасной генерации печатного PDF-отчёта */
function escapeHtml(text: unknown): string {
  return String(text ?? 'N/A')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Собрать сводные данные для главного экрана обзора */
export async function buildOverviewData(): Promise<OverviewData> {
  const [
    cpuInfo,
    cpuLoad,
    gpu,
    memory,
    motherboard,
    osInfo,
    avatarUrl,
    storage,
    volumes,
    usb,
    monitors,
    battery,
    temps
  ] = await Promise.all([
    getCpuInfo(),
    getCpuLoad(),
    getGpuInfo(),
    getMemoryInfo(),
    getMotherboardInfo(),
    getOsInfo(),
    getUserAvatarDataUrl(),
    getStorageInfo(),
    getLogicalVolumes(),
    getUsbDevices(),
    getMonitors(),
    getBatteryInfo(),
    getTemperatures()
  ])

  const memPercent = memory.total > 0 ? Number(((memory.used / memory.total) * 100).toFixed(1)) : 0

  return {
    cpu: {
      model: cpuInfo.model,
      load: cpuLoad.totalLoad,
      temperature: temps.cpu.current || 0,
      cores: cpuInfo.physicalCores,
      threads: cpuInfo.cores,
      frequency: cpuLoad.frequency || cpuInfo.speed
    },
    gpu: {
      model: gpu.model,
      load: temps.gpu.load ?? 0,
      temperature: temps.gpu.current || gpu.temperatureGpu || 0,
      vramTotal: gpu.vramTotal || temps.gpu.memoryTotal || 0,
      vramUsed: temps.gpu.memoryUsed || gpu.vramUsed || 0,
      adapters: gpu.adapters?.map((a) => ({
        model: a.model,
        kind: a.kind,
        kindLabel: a.kindLabel,
        vramTotal: a.vramTotal
      }))
    },
    memory: {
      total: memory.total,
      used: memory.used,
      percent: memPercent,
      type: memory.type,
      frequency: memory.frequency
    },
    os: {
      name: osInfo.distro,
      version: `${osInfo.release} (сборка ${osInfo.build})`,
      uptime: osInfo.uptime,
      hostname: osInfo.hostname,
      deviceManufacturer: osInfo.deviceManufacturer,
      deviceModel: osInfo.deviceModel,
      username: osInfo.username,
      fullName: osInfo.fullName,
      avatarUrl
    },
    storage,
    volumes,
    motherboard: `${motherboard.manufacturer} ${motherboard.model}`.trim(),
    usbCount: usb.length,
    monitorCount: monitors.length,
    battery: battery.hasBattery ? battery : null
  }
}

/** Сформировать HTML-отчёт для экспорта в PDF */
async function buildPrintableReportHtml(): Promise<string> {
  const [overview, mb, temps, usb, monitors, peripherals, network] = await Promise.all([
    buildOverviewData(),
    getMotherboardInfo(),
    getTemperatures(),
    getUsbDevices(),
    getMonitors(),
    getPeripherals(),
    getNetworkInfo()
  ])

  const isEn = settingsStore.get('language') === 'en'
  const t = (ru: string, en: string): string => (isEn ? en : ru)
  const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} ${t('ГБ', 'GB')}`

  return `<!DOCTYPE html>
  <html lang="${isEn ? 'en' : 'ru'}">
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: 'Segoe UI', sans-serif; color: #1a1a1a; font-size: 12px; margin: 20px; }
      h1 { font-size: 20px; color: #0078d4; border-bottom: 2px solid #0078d4; padding-bottom: 6px; }
      h2 { font-size: 14px; margin-top: 18px; margin-bottom: 6px; border-bottom: 1px solid #d1d1d1; padding-bottom: 3px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
      th, td { border: 1px solid #d8d8d8; padding: 4px 8px; text-align: left; }
      th { background: #f3f3f3; font-weight: 600; }
      .meta { color: #666; font-size: 11px; margin-bottom: 14px; }
    </style>
  </head>
  <body>
    <h1>PulseView — ${t('Системный отчёт', 'System Report')}</h1>
    <div class="meta">${t('Сформировано', 'Generated')}: ${escapeHtml(new Date().toLocaleString(isEn ? 'en-US' : 'ru-RU'))} | ${t('Хост', 'Host')}: ${escapeHtml(overview.os.hostname)} | ${t('Пользователь', 'User')}: ${escapeHtml(overview.os.fullName)} (${escapeHtml(overview.os.username)})</div>
    <h2>${t('Система и процессор', 'System & Processor')}</h2>
    <table>
      <tr><th>${t('ОС', 'OS')}</th><td>${escapeHtml(overview.os.name)} ${escapeHtml(overview.os.version)}</td></tr>
      <tr><th>${t('Процессор', 'Processor')}</th><td>${escapeHtml(overview.cpu.model)} (${overview.cpu.cores} ${t('ядер', 'cores')} / ${overview.cpu.threads} ${t('потоков', 'threads')}, ${overview.cpu.frequency} ${t('ГГц', 'GHz')})</td></tr>
      <tr><th>${t('Видеокарта', 'Graphics')}</th><td>${
        overview.gpu.adapters && overview.gpu.adapters.length > 1
          ? overview.gpu.adapters
              .map((a) => `${escapeHtml(a.kindLabel)}: ${escapeHtml(a.model)}${a.vramTotal > 0 ? ` (${a.vramTotal} ${t('МБ', 'MB')})` : ''}`)
              .join(' | ')
          : `${escapeHtml(overview.gpu.model)} (VRAM: ${overview.gpu.vramTotal} ${t('МБ', 'MB')})`
      }</td></tr>
      <tr><th>${t('Оперативная память', 'Memory (RAM)')}</th><td>${gb(overview.memory.used)} / ${gb(overview.memory.total)} (${escapeHtml(overview.memory.type)} ${overview.memory.frequency || ''} ${t('МГц', 'MHz')})</td></tr>
      <tr><th>${t('Материнская плата', 'Motherboard')}</th><td>${escapeHtml(mb.manufacturer)} ${escapeHtml(mb.model)} | BIOS: ${escapeHtml(mb.biosVendor)} ${escapeHtml(mb.biosVersion)}</td></tr>
      <tr><th>${t('Температуры', 'Temperatures')}</th><td>CPU: ${temps.cpu.current || 'N/A'} °C | GPU: ${temps.gpu.current || 'N/A'} °C</td></tr>
    </table>
    <h2>${t('Накопители', 'Storage')} (${overview.storage.length})</h2>
    <table>
      <tr><th>${t('Модель', 'Model')}</th><th>${t('Тип', 'Type')}</th><th>${t('Интерфейс', 'Interface')}</th><th>${t('Объём', 'Capacity')}</th><th>SMART</th><th>${t('Темп.', 'Temp.')}</th></tr>
      ${overview.storage.map((d) => `<tr><td>${escapeHtml(d.model)}</td><td>${escapeHtml(d.type)}</td><td>${escapeHtml(d.interfaceType)}</td><td>${gb(d.size)}</td><td>${escapeHtml(d.smartStatus)}</td><td>${d.temperature ? d.temperature + ' °C' : 'N/A'}</td></tr>`).join('')}
    </table>
    <h2>${t('Сеть', 'Network')} (${network.adapters.length})</h2>
    <table>
      <tr><th>${t('Интерфейс', 'Interface')}</th><th>IPv4</th><th>MAC</th><th>${t('Скорость', 'Speed')}</th><th>${t('Статус', 'State')}</th></tr>
      ${network.adapters.map((a) => `<tr><td>${escapeHtml(a.iface)}</td><td>${escapeHtml(a.ip4)}</td><td>${escapeHtml(a.mac)}</td><td>${a.speed || '—'} ${t('Мбит/с', 'Mbps')}</td><td>${escapeHtml(a.state)}</td></tr>`).join('')}
    </table>
    <h2>${t('Мониторы', 'Displays')} (${monitors.length})</h2>
    <table>
      <tr><th>${t('Модель', 'Model')}</th><th>${t('Разрешение', 'Resolution')}</th><th>${t('Частота', 'Refresh')}</th><th>${t('Масштаб', 'Scale')}</th><th>${t('Основной', 'Primary')}</th></tr>
      ${monitors.map((m) => `<tr><td>${escapeHtml(m.model)}</td><td>${m.width}×${m.height}</td><td>${m.refreshRate} ${t('Гц', 'Hz')}</td><td>${Math.round(m.scaleFactor * 100)}%</td><td>${m.isPrimary ? t('Да', 'Yes') : t('Нет', 'No')}</td></tr>`).join('')}
    </table>
    <h2>${t('USB-устройства', 'USB Devices')} (${usb.length})</h2>
    <table>
      <tr><th>${t('Устройство', 'Device')}</th><th>${t('Производитель', 'Manufacturer')}</th><th>VID:PID</th><th>${t('Категория', 'Category')}</th><th>${t('Скорость', 'Speed')}</th></tr>
      ${usb.map((u) => `<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.manufacturer)}</td><td>${escapeHtml(u.vid)}:${escapeHtml(u.pid)}</td><td>${escapeHtml(u.category)}</td><td>${escapeHtml(u.speed)}</td></tr>`).join('')}
    </table>
    <h2>${t('Периферия', 'Peripherals')}</h2>
    <table>
      <tr><th>${t('Клавиатуры', 'Keyboards')}</th><td>${peripherals.keyboards.map((k) => escapeHtml(k.name)).join(', ') || t('Нет', 'None')}</td></tr>
      <tr><th>${t('Мыши', 'Mice')}</th><td>${peripherals.mice.map((m) => escapeHtml(m.name)).join(', ') || t('Нет', 'None')}</td></tr>
      <tr><th>${t('Аудио', 'Audio')}</th><td>${peripherals.audio.map((a) => escapeHtml(a.name)).join(', ') || t('Нет', 'None')}</td></tr>
      <tr><th>${t('Принтеры', 'Printers')}</th><td>${peripherals.printers.map((p) => escapeHtml(p.name)).join(', ') || t('Нет', 'None')}</td></tr>
      <tr><th>Bluetooth</th><td>${peripherals.bluetooth.map((b) => escapeHtml(b.name)).join(', ') || t('Нет', 'None')}</td></tr>
    </table>
  </body>
  </html>`
}

/** Зарегистрировать все IPC-обработчики главного процесса */
export function registerIpcHandlers(
  mainWindow: BrowserWindow,
  options: {
    onSettingsChanged: (settings: AppSettings) => void
    onRequestClose: () => void
    getMonitoringEnabled: () => boolean
    setMonitoringEnabled: (enabled: boolean) => boolean
    toggleOverlay: () => boolean
    getOverlayVisible: () => boolean
    setOverlayLocked: (locked: boolean) => boolean
    setOverlayPreset: (preset: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right') => void
    resizeOverlay: (width: number, height: number) => void
    setupSensorsOneClick: () => Promise<{ status: string }>
  }
): void {
  // --- Системные сборщики ---
  ipcMain.handle(IPC_CHANNELS.SYSTEM_OVERVIEW, async () => buildOverviewData())

  ipcMain.handle(IPC_CHANNELS.SYSTEM_CPU, async () => {
    const [info, load] = await Promise.all([getCpuInfo(), getCpuLoad()])
    return { ...info, ...load }
  })

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GPU, async () => {
    const [gpu, temps] = await Promise.all([getGpuInfo(), getTemperatures()])
    const primaryVramTotal = gpu.vramTotal || temps.gpu.memoryTotal || 0
    const primaryVramUsed = temps.gpu.memoryUsed || gpu.vramUsed || 0
    const primaryVramFree =
      primaryVramTotal > 0 ? Math.max(0, primaryVramTotal - primaryVramUsed) : gpu.vramFree
    const primaryTemp = temps.gpu.current || gpu.temperatureGpu || 0

    const adapters = gpu.adapters?.map((a, idx) =>
      idx === 0
        ? {
            ...a,
            vramTotal: a.vramTotal || temps.gpu.memoryTotal || 0,
            vramUsed: temps.gpu.memoryUsed || a.vramUsed || 0,
            vramFree:
              (a.vramTotal || temps.gpu.memoryTotal || 0) > 0
                ? Math.max(
                    0,
                    (a.vramTotal || temps.gpu.memoryTotal || 0) -
                      (temps.gpu.memoryUsed || a.vramUsed || 0)
                  )
                : a.vramFree,
            temperatureGpu: primaryTemp || a.temperatureGpu
          }
        : a
    )

    return {
      ...gpu,
      vramTotal: primaryVramTotal,
      vramUsed: primaryVramUsed,
      vramFree: primaryVramFree,
      temperatureGpu: primaryTemp,
      adapters
    }
  })
  ipcMain.handle(IPC_CHANNELS.SYSTEM_MEMORY, async () => getMemoryInfo())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_MOTHERBOARD, async () => getMotherboardInfo())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_STORAGE, async () => {
    const [disks, temps] = await Promise.all([getStorageInfo(), getTemperatures()])
    return disks.map((d, idx) => {
      const lhmDisk =
        temps.disks.find((td) =>
          d.model.toLowerCase().includes(td.name.toLowerCase()) ||
          td.name.toLowerCase().includes(d.model.toLowerCase())
        ) || temps.disks[idx]
      return {
        ...d,
        temperature: d.temperature > 0 ? d.temperature : (lhmDisk?.temp ?? 0),
        healthPercent: d.healthPercent ?? lhmDisk?.remainingLife,
        tbwGb: d.tbwGb ?? lhmDisk?.totalWrittenGb
      }
    })
  })
  ipcMain.handle(IPC_CHANNELS.SYSTEM_VOLUMES, async () => getLogicalVolumes())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_NETWORK, async () => getNetworkInfo())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_PING_CHECK, async () => checkNetworkPing())

  ipcMain.handle(IPC_CHANNELS.SYSTEM_TEMPERATURES, async () => {
    const [temps, lhmActive, pawnIoInstalled] = await Promise.all([
      getTemperatures(),
      isLhmRunning(),
      isPawnIoInstalled()
    ])
    return { ...temps, lhmActive, pawnIoInstalled }
  })

  ipcMain.handle(IPC_CHANNELS.SYSTEM_USB, async () => getUsbDevices())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_MONITORS, async () => getMonitors())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_PERIPHERALS, async () => getPeripherals())

  ipcMain.handle(IPC_CHANNELS.SYSTEM_OS, async () => {
    const [osInfo, avatarUrl] = await Promise.all([getOsInfo(), getUserAvatarDataUrl()])
    return { ...osInfo, avatarUrl }
  })

  ipcMain.handle(IPC_CHANNELS.SYSTEM_BATTERY, async () => getBatteryInfo())
  ipcMain.handle(IPC_CHANNELS.SYSTEM_SET_POWER_PLAN, async (_e, guid: unknown) => {
    if (typeof guid !== 'string') return false
    return setWindowsPowerPlan(guid)
  })

  ipcMain.handle(IPC_CHANNELS.PROCESSES_GET, async () => getProcessesList())
  ipcMain.handle(IPC_CHANNELS.PROCESSES_KILL, async (_e, pid: unknown) => {
    if (typeof pid !== 'number') return false
    return killProcessByPid(pid)
  })
  ipcMain.handle(IPC_CHANNELS.PROCESSES_OPEN_LOCATION, (_e, exePath: unknown) => {
    if (typeof exePath !== 'string' || !exePath) return false
    shell.showItemInFolder(exePath)
    return true
  })

  // --- Настройки с валидацией ключей ---
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => settingsStore.getAll())

  ipcMain.handle(
    IPC_CHANNELS.SETTINGS_SET,
    (_event, key: keyof AppSettings, value: AppSettings[keyof AppSettings]) => {
      if (!(key in DEFAULT_SETTINGS)) {
        throw new Error(`Недопустимый ключ настройки: ${String(key)}`)
      }
      const updated = settingsStore.set(key, value)
      if (key === 'autostart' || key === 'startMinimized') {
        AutostartService.syncWithSettings()
      }
      options.onSettingsChanged(updated)
      return updated
    }
  )

  ipcMain.handle(IPC_CHANNELS.SETTINGS_RESET, () => {
    const reset = settingsStore.reset()
    AutostartService.syncWithSettings()
    options.onSettingsChanged(reset)
    return reset
  })

  // --- Экспорт, версия и точечный UAC-запуск службы/процесса LibreHardwareMonitor ---
  ipcMain.handle(IPC_CHANNELS.APP_EXPORT_JSON, async () => {
    const [overview, motherboard, memory, temperatures, usb, monitors, peripherals, network] =
      await Promise.all([
        buildOverviewData(),
        getMotherboardInfo(),
        getMemoryInfo(),
        getTemperatures(),
        getUsbDevices(),
        getMonitors(),
        getPeripherals(),
        getNetworkInfo()
      ])
    return ExportService.exportJson(mainWindow, {
      overview,
      motherboard,
      memory,
      temperatures,
      usb,
      monitors,
      peripherals,
      network
    })
  })

  ipcMain.handle(IPC_CHANNELS.APP_EXPORT_PDF, async () => {
    const html = await buildPrintableReportHtml()
    return ExportService.exportPdf(mainWindow, html)
  })

  ipcMain.handle(IPC_CHANNELS.APP_EXPORT_CSV, async (_e, csvContent: unknown) => {
    if (typeof csvContent !== 'string') return { success: false }
    return ExportService.exportCsv(mainWindow, csvContent)
  })

  ipcMain.handle(IPC_CHANNELS.APP_VERSION, () => app.getVersion())

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_EXTERNAL, async (_event, rawUrl: unknown) => {
    try {
      if (typeof rawUrl !== 'string') return false
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return false
      }
      await shell.openExternal(parsed.toString())
      return true
    } catch {
      return false
    }
  })

  const resolveEmbeddedAsset = (fileName: string): string => {
    const candidates = [
      path.join(process.resourcesPath || '', 'assets', 'lhm', fileName),
      path.join(app.getAppPath(), 'assets', 'lhm', fileName),
      path.join(__dirname, '../../assets/lhm', fileName)
    ]
    return candidates.find((p) => p && existsSync(p)) || ''
  }

  ipcMain.handle(IPC_CHANNELS.APP_INSTALL_PAWNIO, async () => {
    const installer = resolveEmbeddedAsset('PawnIO_setup.exe')
    if (!installer) return { status: 'not-found' }
    const escaped = installer.replace(/'/g, "''")
    const out = await runPowerShellText(
      `
      try {
        Start-Process -FilePath '${escaped}' -ArgumentList '-install' -Verb RunAs -Wait -ErrorAction Stop
        'installed'
      } catch {
        'canceled'
      }
      `,
      60000
    )
    if (out === 'installed') {
      await isPawnIoInstalled(true)
      // Перезапускаем локальный мост датчиков, чтобы он сразу подхватил новый драйвер PawnIO
      const exe = resolveEmbeddedAsset('PulseViewSensors.exe')
      if (exe) {
        const escapedExe = exe.replace(/'/g, "''")
        await runPowerShellText(
          `try { Invoke-RestMethod -Uri 'http://127.0.0.1:${SENSORS_BRIDGE_PORT}/shutdown' -Method Post -TimeoutSec 1 } catch {}; ` +
            `try { Start-Process -FilePath '${escapedExe}' -ArgumentList '--port ${SENSORS_BRIDGE_PORT} --parent-pid ${process.pid}' -Verb RunAs } catch {}`,
          10000
        )
      }
      setTimeout(() => void getTemperatures(true), 1200)
    }
    return { status: out || 'canceled' }
  })

  ipcMain.handle(IPC_CHANNELS.APP_ELEVATE_LHM, async () => {
    const exe = resolveEmbeddedAsset('PulseViewSensors.exe')
    if (!exe) {
      return { status: 'not-found' }
    }
    const escaped = exe.replace(/'/g, "''")
    const out = await runPowerShellText(
      `
      try {
        Start-Process -FilePath '${escaped}' -ArgumentList '--port ${SENSORS_BRIDGE_PORT} --parent-pid ${process.pid}' -Verb RunAs -ErrorAction Stop
        'started'
      } catch {
        'canceled'
      }
      `,
      15000
    )
    if (out === 'started') {
      setTimeout(() => void getTemperatures(true), 1200)
    }
    return { status: out || 'canceled' }
  })

  ipcMain.handle(IPC_CHANNELS.APP_INSTALL_LHM_SERVICE, async () => {
    const exe = resolveEmbeddedAsset('PulseViewSensors.exe')
    if (!exe) {
      return { status: 'not-found' }
    }
    const escaped = exe.replace(/'/g, "''")
    const installCmd =
      `$action = New-ScheduledTaskAction -Execute "${escaped}" -Argument '--port ${SENSORS_BRIDGE_PORT} --service'; ` +
      `$trigger = New-ScheduledTaskTrigger -AtLogOn; ` +
      `$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Highest; ` +
      `$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero); ` +
      `Register-ScheduledTask -TaskName 'PulseViewSensorsBridge' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null; ` +
      `Start-ScheduledTask -TaskName 'PulseViewSensorsBridge'`
    const encodedCmd = Buffer.from(installCmd, 'utf16le').toString('base64')
    const out = await runPowerShellText(
      `
      try {
        Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encodedCmd}' -Verb RunAs -WindowStyle Hidden -Wait -ErrorAction Stop
        'installed'
      } catch {
        'canceled'
      }
      `,
      20000
    )
    if (out === 'installed') {
      setTimeout(() => void getTemperatures(true), 1200)
    }
    return { status: out || 'canceled' }
  })

  ipcMain.handle(IPC_CHANNELS.APP_SETUP_SENSORS_ONE_CLICK, () => options.setupSensorsOneClick())

  ipcMain.handle(IPC_CHANNELS.APP_OPEN_CONFIG_DIR, async () => {
    const dir = app.getPath('userData')
    await shell.openPath(dir)
    return dir
  })

  ipcMain.handle(IPC_CHANNELS.OVERLAY_TOGGLE, () => options.toggleOverlay())
  ipcMain.handle(IPC_CHANNELS.OVERLAY_GET_STATE, () => options.getOverlayVisible())
  ipcMain.handle(IPC_CHANNELS.OVERLAY_SET_LOCKED, (_e, locked: unknown) =>
    options.setOverlayLocked(Boolean(locked))
  )
  ipcMain.handle(IPC_CHANNELS.OVERLAY_SET_PRESET, (_e, preset: unknown) => {
    if (
      preset === 'top-left' ||
      preset === 'top-center' ||
      preset === 'top-right' ||
      preset === 'bottom-left' ||
      preset === 'bottom-right'
    ) {
      options.setOverlayPreset(preset)
    }
  })
  ipcMain.handle(IPC_CHANNELS.OVERLAY_RESIZE, (_e, width: unknown, height: unknown) => {
    if (typeof width === 'number' && typeof height === 'number') {
      options.resizeOverlay(width, height)
    }
  })

  // --- Включение / пауза мониторинга ---
  ipcMain.handle(IPC_CHANNELS.MONITORING_GET_STATE, () => options.getMonitoringEnabled())
  ipcMain.handle(IPC_CHANNELS.MONITORING_SET_ENABLED, (_event, enabled: unknown) => {
    return options.setMonitoringEnabled(Boolean(enabled))
  })

  // --- Управление окном ---
  ipcMain.on(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    if (!mainWindow.isDestroyed()) mainWindow.minimize()
  })

  ipcMain.on(IPC_CHANNELS.WINDOW_MAXIMIZE, () => {
    if (mainWindow.isDestroyed()) return
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize()
    } else {
      mainWindow.maximize()
    }
  })

  ipcMain.on(IPC_CHANNELS.WINDOW_CLOSE, () => {
    options.onRequestClose()
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, () => {
    return !mainWindow.isDestroyed() && mainWindow.isMaximized()
  })
}
