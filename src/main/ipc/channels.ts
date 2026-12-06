// Константы имён IPC-каналов для типобезопасного взаимодействия между main и preload

export const IPC_CHANNELS = {
  // Каналы запроса системной информации (invoke / handle)
  SYSTEM_OVERVIEW: 'system:get-overview',
  SYSTEM_CPU: 'system:get-cpu',
  SYSTEM_GPU: 'system:get-gpu',
  SYSTEM_MEMORY: 'system:get-memory',
  SYSTEM_MOTHERBOARD: 'system:get-motherboard',
  SYSTEM_STORAGE: 'system:get-storage',
  SYSTEM_VOLUMES: 'system:get-volumes',
  SYSTEM_NETWORK: 'system:get-network',
  SYSTEM_TEMPERATURES: 'system:get-temperatures',
  SYSTEM_USB: 'system:get-usb',
  SYSTEM_MONITORS: 'system:get-monitors',
  SYSTEM_PERIPHERALS: 'system:get-peripherals',
  SYSTEM_OS: 'system:get-os',
  SYSTEM_BATTERY: 'system:get-battery',
  SYSTEM_SET_POWER_PLAN: 'system:set-power-plan',
  SYSTEM_PING_CHECK: 'system:ping-check',
  PROCESSES_GET: 'processes:get',
  PROCESSES_KILL: 'processes:kill',
  PROCESSES_OPEN_LOCATION: 'processes:open-location',

  // Потоковый канал телеметрии в реальном времени (main -> renderer)
  SYSTEM_LIVE_DATA: 'system:live-data',
  SYSTEM_USB_EVENT: 'system:usb-event',

  // Каналы управления настройками
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  SETTINGS_RESET: 'settings:reset',

  // Общие действия приложения
  APP_EXPORT_JSON: 'app:export-json',
  APP_EXPORT_PDF: 'app:export-pdf',
  APP_EXPORT_CSV: 'app:export-csv',
  APP_VERSION: 'app:get-version',
  APP_NAVIGATE: 'app:navigate',
  APP_ELEVATE_LHM: 'app:elevate-lhm',
  APP_INSTALL_LHM_SERVICE: 'app:install-lhm-service',
  APP_INSTALL_PAWNIO: 'app:install-pawnio',
  APP_SETUP_SENSORS_ONE_CLICK: 'app:setup-sensors-one-click',
  APP_OPEN_CONFIG_DIR: 'app:open-config-dir',
  APP_OPEN_EXTERNAL: 'app:open-external',
  OVERLAY_TOGGLE: 'overlay:toggle',
  OVERLAY_GET_STATE: 'overlay:get-state',
  OVERLAY_SET_LOCKED: 'overlay:set-locked',
  OVERLAY_SET_PRESET: 'overlay:set-preset',
  OVERLAY_RESIZE: 'overlay:resize',
  OVERLAY_SETTINGS_CHANGED: 'overlay:settings-changed',
  OVERLAY_STATE_CHANGED: 'overlay:state-changed',

  // Управление состоянием мониторинга (вкл/пауза)
  MONITORING_GET_STATE: 'monitoring:get-state',
  MONITORING_SET_ENABLED: 'monitoring:set-enabled',
  MONITORING_STATE_CHANGE: 'monitoring:state-change',

  // Каналы управления окном
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  WINDOW_MAXIMIZE_CHANGE: 'window:maximize-change'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

// Белый список разрешённых каналов для валидации входящих IPC-сообщений
export const ALLOWED_INVOKE_CHANNELS = new Set<string>([
  IPC_CHANNELS.SYSTEM_OVERVIEW,
  IPC_CHANNELS.SYSTEM_CPU,
  IPC_CHANNELS.SYSTEM_GPU,
  IPC_CHANNELS.SYSTEM_MEMORY,
  IPC_CHANNELS.SYSTEM_MOTHERBOARD,
  IPC_CHANNELS.SYSTEM_STORAGE,
  IPC_CHANNELS.SYSTEM_VOLUMES,
  IPC_CHANNELS.SYSTEM_NETWORK,
  IPC_CHANNELS.SYSTEM_TEMPERATURES,
  IPC_CHANNELS.SYSTEM_USB,
  IPC_CHANNELS.SYSTEM_MONITORS,
  IPC_CHANNELS.SYSTEM_PERIPHERALS,
  IPC_CHANNELS.SYSTEM_OS,
  IPC_CHANNELS.SYSTEM_BATTERY,
  IPC_CHANNELS.SYSTEM_SET_POWER_PLAN,
  IPC_CHANNELS.SYSTEM_PING_CHECK,
  IPC_CHANNELS.PROCESSES_GET,
  IPC_CHANNELS.PROCESSES_KILL,
  IPC_CHANNELS.PROCESSES_OPEN_LOCATION,
  IPC_CHANNELS.SETTINGS_GET,
  IPC_CHANNELS.SETTINGS_SET,
  IPC_CHANNELS.SETTINGS_RESET,
  IPC_CHANNELS.APP_EXPORT_JSON,
  IPC_CHANNELS.APP_EXPORT_PDF,
  IPC_CHANNELS.APP_EXPORT_CSV,
  IPC_CHANNELS.APP_VERSION,
  IPC_CHANNELS.APP_ELEVATE_LHM,
  IPC_CHANNELS.APP_INSTALL_LHM_SERVICE,
  IPC_CHANNELS.APP_INSTALL_PAWNIO,
  IPC_CHANNELS.APP_SETUP_SENSORS_ONE_CLICK,
  IPC_CHANNELS.APP_OPEN_CONFIG_DIR,
  IPC_CHANNELS.APP_OPEN_EXTERNAL,
  IPC_CHANNELS.OVERLAY_TOGGLE,
  IPC_CHANNELS.OVERLAY_GET_STATE,
  IPC_CHANNELS.OVERLAY_SET_LOCKED,
  IPC_CHANNELS.OVERLAY_SET_PRESET,
  IPC_CHANNELS.OVERLAY_RESIZE,
  IPC_CHANNELS.MONITORING_GET_STATE,
  IPC_CHANNELS.MONITORING_SET_ENABLED
])
