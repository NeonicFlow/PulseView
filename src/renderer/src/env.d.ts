// Объявление импорта CSS-файлов и CSS-модулей для TypeScript в рендерере
declare module '*.css' {
  const styles: { readonly [key: string]: string }
  export default styles
}

// Расширение глобального объекта Window интерфейсом `api`, экспонируемым через preload
interface Window {
  api: {
    /** Методы получения системных данных и подписки на живую телеметрию */
    system: {
      getOverview: () => Promise<import('../../shared/types').OverviewData>
      getCpu: () => Promise<
        import('../../shared/types').CpuInfo & import('../../shared/types').CpuLoad
      >
      getGpu: () => Promise<import('../../shared/types').GpuInfo>
      getMemory: () => Promise<import('../../shared/types').MemoryInfo>
      getMotherboard: () => Promise<import('../../shared/types').MotherboardInfo>
      getStorage: () => Promise<import('../../shared/types').StorageDevice[]>
      getVolumes: () => Promise<import('../../shared/types').LogicalVolume[]>
      getTemperatures: () => Promise<import('../../shared/types').TemperatureData>
      getUsb: () => Promise<import('../../shared/types').UsbDevice[]>
      getMonitors: () => Promise<import('../../shared/types').MonitorInfo[]>
      getPeripherals: () => Promise<import('../../shared/types').PeripheralsData>
      getNetwork: () => Promise<import('../../shared/types').NetworkInfo>
      getOs: () => Promise<import('../../shared/types').OsInfo>
      getBattery: () => Promise<import('../../shared/types').BatteryInfo>
      setPowerPlan: (guid: string) => Promise<boolean>
      checkPing: () => Promise<{ gatewayMs: number | null; internetMs: number | null }>
      getProcesses: () => Promise<import('../../shared/types').ProcessItem[]>
      killProcess: (pid: number) => Promise<boolean>
      openProcessLocation: (exePath: string) => Promise<boolean>
      onLiveData: (
        callback: (data: import('../../shared/types').LiveData) => void
      ) => () => void
      onUsbEvent: (
        callback: (event: import('../../shared/types').UsbChangeEvent) => void
      ) => () => void
    }
    /** Методы чтения и изменения настроек приложения */
    settings: {
      getAll: () => Promise<import('../../shared/types').AppSettings>
      set: <K extends keyof import('../../shared/types').AppSettings>(
        key: K,
        value: import('../../shared/types').AppSettings[K]
      ) => Promise<import('../../shared/types').AppSettings>
      reset: () => Promise<import('../../shared/types').AppSettings>
    }
    /** Общие действия уровня приложения */
    app: {
      exportJson: () => Promise<{ success: boolean; filePath?: string }>
      exportPdf: () => Promise<{ success: boolean; filePath?: string }>
      exportCsv: (csvContent: string) => Promise<{ success: boolean; filePath?: string }>
      getVersion: () => Promise<string>
      elevateLhm: () => Promise<{ status: string }>
      installLhmService: () => Promise<{ status: string }>
      installPawnIo: () => Promise<{ status: string }>
      setupSensorsOneClick: () => Promise<{ status: string }>
      toggleOverlay: () => Promise<boolean>
      getOverlayState: () => Promise<boolean>
      setOverlayLocked: (locked: boolean) => Promise<boolean>
      setOverlayPreset: (
        preset: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right'
      ) => Promise<void>
      resizeOverlay: (width: number, height: number) => Promise<void>
      onOverlaySettingsChanged: (
        callback: (settings: import('../../shared/types').OverlaySettings) => void
      ) => () => void
      onOverlayStateChanged: (callback: (visible: boolean) => void) => () => void
      openConfigDir: () => Promise<string>
      openExternal: (url: string) => Promise<boolean>
      onNavigate: (callback: (route: string) => void) => () => void
    }
    /** Управление включением/паузой мониторинга */
    monitoring: {
      getState: () => Promise<boolean>
      setEnabled: (enabled: boolean) => Promise<boolean>
      onStateChange: (callback: (enabled: boolean) => void) => () => void
    }
    /** Управление окном Electron */
    window: {
      minimize: () => void
      maximize: () => void
      close: () => void
      isMaximized: () => Promise<boolean>
      onMaximizeChange: (callback: (maximized: boolean) => void) => () => void
    }
  }
}
