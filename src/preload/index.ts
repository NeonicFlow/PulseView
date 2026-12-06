import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  AppSettings,
  BatteryInfo,
  CpuInfo,
  CpuLoad,
  GpuInfo,
  LiveData,
  LogicalVolume,
  MemoryInfo,
  MonitorInfo,
  MotherboardInfo,
  NetworkInfo,
  OsInfo,
  OverviewData,
  PeripheralsData,
  ProcessItem,
  StorageDevice,
  TemperatureData,
  UsbChangeEvent,
  UsbDevice
} from '../shared/types'

// Мост API, предоставляемый процессу рендерера через contextBridge
const api = {
  // Пространство имён для получения системной информации и телеметрии
  system: {
    /** Получить сводную информацию о системе для главного экрана */
    getOverview: (): Promise<OverviewData> => ipcRenderer.invoke('system:get-overview'),

    /** Получить характеристики и текущую нагрузку процессора */
    getCpu: (): Promise<CpuInfo & CpuLoad> => ipcRenderer.invoke('system:get-cpu'),

    /** Получить информацию о видеокарте */
    getGpu: (): Promise<GpuInfo> => ipcRenderer.invoke('system:get-gpu'),

    /** Получить данные об оперативной памяти и слотах */
    getMemory: (): Promise<MemoryInfo> => ipcRenderer.invoke('system:get-memory'),

    /** Получить информацию о материнской плате и BIOS */
    getMotherboard: (): Promise<MotherboardInfo> => ipcRenderer.invoke('system:get-motherboard'),

    /** Получить список накопителей и их состояние */
    getStorage: (): Promise<StorageDevice[]> => ipcRenderer.invoke('system:get-storage'),

    /** Получить логические разделы дисков (тома C:\, D:\ и т.д.) */
    getVolumes: (): Promise<LogicalVolume[]> => ipcRenderer.invoke('system:get-volumes'),

    /** Получить показания температурных датчиков и вентиляторов */
    getTemperatures: (): Promise<TemperatureData> =>
      ipcRenderer.invoke('system:get-temperatures'),

    /** Получить список подключённых USB-устройств */
    getUsb: (): Promise<UsbDevice[]> => ipcRenderer.invoke('system:get-usb'),

    /** Получить список подключённых мониторов */
    getMonitors: (): Promise<MonitorInfo[]> => ipcRenderer.invoke('system:get-monitors'),

    /** Получить данные о периферийных устройствах */
    getPeripherals: (): Promise<PeripheralsData> => ipcRenderer.invoke('system:get-peripherals'),

    /** Получить список сетевых адаптеров и статистику трафика */
    getNetwork: (): Promise<NetworkInfo> => ipcRenderer.invoke('system:get-network'),

    /** Получить информацию об операционной системе */
    getOs: (): Promise<OsInfo> => ipcRenderer.invoke('system:get-os'),

    /** Получить информацию о состоянии батареи */
    getBattery: (): Promise<BatteryInfo> => ipcRenderer.invoke('system:get-battery'),

    /** Переключить активную схему электропитания Windows */
    setPowerPlan: (guid: string): Promise<boolean> =>
      ipcRenderer.invoke('system:set-power-plan', guid),

    /** Замерить задержку (ping) до шлюза и 1.1.1.1 */
    checkPing: (): Promise<{ gatewayMs: number | null; internetMs: number | null }> =>
      ipcRenderer.invoke('system:ping-check'),

    /** Получить список ресурсоёмких процессов */
    getProcesses: (): Promise<ProcessItem[]> => ipcRenderer.invoke('processes:get'),

    /** Завершить процесс по PID */
    killProcess: (pid: number): Promise<boolean> => ipcRenderer.invoke('processes:kill', pid),

    /** Открыть расположение файла процесса в Проводнике */
    openProcessLocation: (exePath: string): Promise<boolean> =>
      ipcRenderer.invoke('processes:open-location', exePath),

    /** Подписаться на поток телеметрии в реальном времени; возвращает функцию отписки */
    onLiveData: (callback: (data: LiveData) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, data: LiveData): void => {
        callback(data)
      }
      ipcRenderer.on('system:live-data', listener)
      return () => {
        ipcRenderer.removeListener('system:live-data', listener)
      }
    },

    /** Подписаться на события подключения/отключения USB-устройств */
    onUsbEvent: (callback: (event: UsbChangeEvent) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, data: UsbChangeEvent): void => {
        callback(data)
      }
      ipcRenderer.on('system:usb-event', listener)
      return () => {
        ipcRenderer.removeListener('system:usb-event', listener)
      }
    }
  },

  // Пространство имён для управления настройками приложения
  settings: {
    /** Получить все настройки приложения */
    getAll: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),

    /** Обновить отдельное поле настроек */
    set: <K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:set', key, value),

    /** Сбросить все настройки к значениям по умолчанию */
    reset: (): Promise<AppSettings> => ipcRenderer.invoke('settings:reset')
  },

  // Пространство имён для общих действий приложения
  app: {
    /** Экспортировать собранную информацию о системе в JSON-файл */
    exportJson: (): Promise<{ success: boolean; filePath?: string }> =>
      ipcRenderer.invoke('app:export-json'),

    /** Экспортировать системный отчёт в PDF-файл */
    exportPdf: (): Promise<{ success: boolean; filePath?: string }> =>
      ipcRenderer.invoke('app:export-pdf'),

    /** Экспортировать лог датчиков в CSV-файл */
    exportCsv: (csvContent: string): Promise<{ success: boolean; filePath?: string }> =>
      ipcRenderer.invoke('app:export-csv', csvContent),

    /** Получить текущую версию приложения */
    getVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),

    /** Запросить запуск встроенного моста датчиков с правами администратора (UAC) */
    elevateLhm: (): Promise<{ status: string }> => ipcRenderer.invoke('app:elevate-lhm'),

    /** Установить фоновую задачу для запуска датчиков без UAC */
    installLhmService: (): Promise<{ status: string }> =>
      ipcRenderer.invoke('app:install-lhm-service'),

    /** Установить встроенный подписанный драйвер PawnIO (для температур CPU при HVCI) */
    installPawnIo: (): Promise<{ status: string }> => ipcRenderer.invoke('app:install-pawnio'),

    /** Автоматическая настройка датчиков (PawnIO + служба) в 1 клик */
    setupSensorsOneClick: (): Promise<{ status: string }> =>
      ipcRenderer.invoke('app:setup-sensors-one-click'),

    /** Переключить плавающий мини-оверлей поверх всех окон */
    toggleOverlay: (): Promise<boolean> => ipcRenderer.invoke('overlay:toggle'),

    /** Проверить, открыт ли мини-оверлей */
    getOverlayState: (): Promise<boolean> => ipcRenderer.invoke('overlay:get-state'),

    /** Закрепить / открепить мини-оверлей на экране (сквозные клики) */
    setOverlayLocked: (locked: boolean): Promise<boolean> =>
      ipcRenderer.invoke('overlay:set-locked', locked),

    /** Переместить мини-оверлей в заданный угол/позицию экрана */
    setOverlayPreset: (
      preset: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right'
    ): Promise<void> => ipcRenderer.invoke('overlay:set-preset', preset),

    /** Подогнать размер окна мини-оверлея точно под его содержимое */
    resizeOverlay: (width: number, height: number): Promise<void> =>
      ipcRenderer.invoke('overlay:resize', width, height),

    /** Подписаться на обновление настроек оверлея в реальном времени */
    onOverlaySettingsChanged: (
      callback: (settings: import('../shared/types').OverlaySettings) => void
    ): (() => void) => {
      const listener = (
        _event: IpcRendererEvent,
        data: import('../shared/types').OverlaySettings
      ): void => {
        callback(data)
      }
      ipcRenderer.on('overlay:settings-changed', listener)
      return () => {
        ipcRenderer.removeListener('overlay:settings-changed', listener)
      }
    },

    /** Подписаться на изменение видимости мини-оверлея */
    onOverlayStateChanged: (callback: (visible: boolean) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, visible: boolean): void => {
        callback(visible)
      }
      ipcRenderer.on('overlay:state-changed', listener)
      return () => {
        ipcRenderer.removeListener('overlay:state-changed', listener)
      }
    },

    /** Открыть папку с конфигурацией (%APPDATA%\\pulseview) в Проводнике */
    openConfigDir: (): Promise<string> => ipcRenderer.invoke('app:open-config-dir'),

    /** Безопасно открыть внешнюю HTTPS/HTTP-ссылку в браузере по умолчанию */
    openExternal: (url: string): Promise<boolean> =>
      ipcRenderer.invoke('app:open-external', url),

    /** Подписаться на программную навигацию из трея; возвращает функцию отписки */
    onNavigate: (callback: (route: string) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, route: string): void => {
        callback(route)
      }
      ipcRenderer.on('app:navigate', listener)
      return () => {
        ipcRenderer.removeListener('app:navigate', listener)
      }
    }
  },

  // Управление состоянием фонового мониторинга (вкл / пауза)
  monitoring: {
    getState: (): Promise<boolean> => ipcRenderer.invoke('monitoring:get-state'),
    setEnabled: (enabled: boolean): Promise<boolean> =>
      ipcRenderer.invoke('monitoring:set-enabled', enabled),
    onStateChange: (callback: (enabled: boolean) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, enabled: boolean): void => {
        callback(enabled)
      }
      ipcRenderer.on('monitoring:state-change', listener)
      return () => {
        ipcRenderer.removeListener('monitoring:state-change', listener)
      }
    }
  },

  // Пространство имён для управления окном приложения
  window: {
    /** Свернуть окно */
    minimize: (): void => ipcRenderer.send('window:minimize'),

    /** Развернуть или восстановить размер окна */
    maximize: (): void => ipcRenderer.send('window:maximize'),

    /** Закрыть окно (или свернуть в трей согласно настройкам) */
    close: (): void => ipcRenderer.send('window:close'),

    /** Проверить, развёрнуто ли окно на весь экран */
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),

    /** Подписаться на изменение состояния разворачивания окна; возвращает функцию отписки */
    onMaximizeChange: (callback: (maximized: boolean) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, maximized: boolean): void => {
        callback(maximized)
      }
      ipcRenderer.on('window:maximize-change', listener)
      return () => {
        ipcRenderer.removeListener('window:maximize-change', listener)
      }
    }
  }
}

// Экспортируем API в глобальный объект window рендерера под именем `api`
contextBridge.exposeInMainWorld('api', api)
