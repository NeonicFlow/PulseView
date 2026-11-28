// Общие типы данных для взаимодействия между main, preload и renderer процессами PulseView

/** Информация о центральном процессоре */
export interface CpuInfo {
  /** Название модели процессора */
  model: string
  /** Общее количество логических потоков */
  cores: number
  /** Количество физических ядер */
  physicalCores: number
  /** Базовая частота (ГГц) */
  speed: number
  /** Минимальная частота (ГГц) */
  speedMin: number
  /** Максимальная частота (ГГц) */
  speedMax: number
  /** Производитель (Intel, AMD и т.д.) */
  vendor: string
  /** Семейство процессора */
  family: string
  /** Объёмы кэш-памяти (в байтах) */
  cache: {
    l1d: number
    l2: number
    l3: number
  }
}

/** Текущая нагрузка и частота процессора */
export interface CpuLoad {
  /** Общая загрузка процессора (%) */
  totalLoad: number
  /** Загрузка по каждому ядру/потоку (%) */
  coreLoads: number[]
  /** Текущая частота (ГГц) */
  frequency: number
}

/** Отдельный графический адаптер (дискретная / встроенная видеокарта) */
export interface GpuAdapter {
  /** Название модели видеокарты */
  model: string
  /** Производитель (NVIDIA, AMD, Intel и т.д.) */
  vendor: string
  /** Роль графического адаптера */
  kind: 'discrete' | 'integrated' | 'virtual'
  /** Локализованная метка роли */
  kindLabel: 'Дискретная' | 'Встроенная' | 'Виртуальная'
  /** Общий объём видеопамяти (МБ) */
  vramTotal: number
  /** Используемая видеопамять (МБ) */
  vramUsed: number
  /** Свободная видеопамять (МБ) */
  vramFree: number
  /** Версия драйвера */
  driverVersion: string
  /** Интерфейс подключения (PCIe и т.д.) */
  bus: string
  /** Температура графического процессора (°C) */
  temperatureGpu: number
}

/** Информация о видеокарте (основной адаптер + полный список адаптеров) */
export interface GpuInfo {
  /** Название модели видеокарты */
  model: string
  /** Общий объём видеопамяти (МБ) */
  vramTotal: number
  /** Используемая видеопамять (МБ) */
  vramUsed: number
  /** Свободная видеопамять (МБ) */
  vramFree: number
  /** Версия драйвера */
  driverVersion: string
  /** Интерфейс подключения (PCIe и т.д.) */
  bus: string
  /** Температура графического процессора (°C) */
  temperatureGpu: number
  /** Все видеоадаптеры в системе (дискретные и встроенные) */
  adapters?: GpuAdapter[]
}

/** Информация об отдельном модуле оперативной памяти */
export interface MemorySlot {
  /** Обозначение слота на материнской плате */
  bank: string
  /** Объём модуля (байты) */
  size: number
  /** Тип памяти (DDR4, DDR5 и т.д.) */
  type: string
  /** Тактовая частота модуля (МГц) */
  clockSpeed: number
  /** Производитель модуля */
  manufacturer: string
  /** Форм-фактор (DIMM, SODIMM и т.д.) */
  formFactor: string
  /** Партийный номер */
  partNum: string
}

/** Информация об оперативной памяти и файле подкачки */
export interface MemoryInfo {
  /** Общий объём ОЗУ (байты) */
  total: number
  /** Используемый объём ОЗУ (байты) */
  used: number
  /** Свободный объём ОЗУ (байты) */
  free: number
  /** Доступный объём ОЗУ (байты) */
  available: number
  /** Общий объём swap / файла подкачки (байты) */
  swapTotal: number
  /** Используемый объём swap (байты) */
  swapUsed: number
  /** Тип установленной памяти */
  type: string
  /** Рабочая частота памяти (МГц) */
  frequency: number
  /** Список слотов / модулей памяти */
  slots: MemorySlot[]
}

/** Информация о материнской плате и BIOS */
export interface MotherboardInfo {
  /** Производитель материнской платы */
  manufacturer: string
  /** Модель материнской платы */
  model: string
  /** Производитель BIOS/UEFI */
  biosVendor: string
  /** Версия BIOS/UEFI */
  biosVersion: string
  /** Дата выпуска BIOS/UEFI */
  biosDate: string
  /** Чипсет материнской платы */
  chipset: string
}

/** Информация о накопителе */
export interface StorageDevice {
  /** Системное имя устройства */
  name: string
  /** Модель накопителя */
  model: string
  /** Объём накопителя (байты) */
  size: number
  /** Тип накопителя */
  type: 'SSD' | 'HDD' | 'NVMe'
  /** Производитель */
  vendor: string
  /** Серийный номер */
  serial: string
  /** Текущая температура (°C) */
  temperature: number
  /** Тип интерфейса (SATA, NVMe, USB и т.д.) */
  interfaceType: string
  /** Статус S.M.A.R.T. */
  smartStatus: string
  /** Версия прошивки */
  firmwareRevision: string
  /** Текущая скорость чтения (байт/с) */
  readSpeed: number
  /** Текущая скорость записи (байт/с) */
  writeSpeed: number
  /** Остаток здоровья / ресурса SSD (%) */
  healthPercent?: number
  /** Время наработки (часы) */
  powerOnHours?: number
  /** Объём записанных данных (ГБ) */
  tbwGb?: number
  /** Ошибки чтения/записи SMART */
  errorsCount?: number
}

/** Информация о логическом томе / разделе диска (C:\, D:\ и т.д.) */
export interface LogicalVolume {
  /** Буква диска или точка монтирования */
  mount: string
  /** Файловая система (NTFS, FAT32, exFAT и т.д.) */
  fsType: string
  /** Общий размер тома (байты) */
  size: number
  /** Занято (байты) */
  used: number
  /** Свободно (байты) */
  available: number
  /** Процент заполнения */
  usePercent: number
}

/** Сведения о сетевом адаптере */
export interface NetworkAdapter {
  /** Имя сетевого интерфейса */
  iface: string
  /** IPv4-адрес */
  ip4: string
  /** IPv6-адрес */
  ip6: string
  /** MAC-адрес */
  mac: string
  /** Пропускная способность соединения (Мбит/с) */
  speed: number
  /** Тип подключения (wired, wireless и т.д.) */
  type: string
  /** Используется ли DHCP */
  dhcp: boolean
  /** Текущее состояние интерфейса (up, down и т.д.) */
  state: string
}

/** Статистика трафика сетевого интерфейса */
export interface NetworkStats {
  /** Имя сетевого интерфейса */
  iface: string
  /** Скорость входящего трафика (байт/с) */
  rxSec: number
  /** Скорость исходящего трафика (байт/с) */
  txSec: number
}

/** Сведения о подключении Wi-Fi */
export interface WifiInfo {
  ssid: string
  signal: number
  band: string
  channel: number
  radioType: string
  rxMbps: number
  txMbps: number
}

/** Активное TCP-соединение */
export interface TcpConnectionInfo {
  localAddress: string
  localPort: number
  remoteAddress: string
  remotePort: number
  state: string
  pid: number
  processName: string
}

/** Сводная сетевая информация */
export interface NetworkInfo {
  /** Список сетевых адаптеров */
  adapters: NetworkAdapter[]
  /** Текущая статистика передачи данных по интерфейсам */
  stats: NetworkStats[]
  /** Параметры активного Wi-Fi соединения */
  wifi?: WifiInfo | null
  /** Основной шлюз */
  gateway?: string
  /** DNS-серверы */
  dns?: string[]
  /** Задержки (мс) до шлюза и внешнего DNS */
  ping?: {
    gatewayMs: number | null
    internetMs: number | null
  }
  /** Активные TCP-подключения */
  connections?: TcpConnectionInfo[]
}

/** Показания температурных датчиков и вентиляторов */
export interface TemperatureData {
  /** Температуры процессора (°C) */
  cpu: {
    current: number
    max: number
    min: number
    cores: number[]
    coreClocks?: number[]
    powerWatts?: number
    voltage?: number
  }
  /** Температура и живые метрики видеокарты */
  gpu: {
    current: number
    load?: number
    memoryUsed?: number
    memoryTotal?: number
    coreClock?: number
    memoryClock?: number
    powerWatts?: number
    fanPercent?: number
  }
  /** Температуры и ресурс накопителей */
  disks: Array<{
    name: string
    temp: number
    remainingLife?: number
    totalWrittenGb?: number
  }>
  /** Температура чипсета (°C) */
  chipset: {
    current: number
  }
  /** Скорости вращения вентиляторов (об/мин) */
  fans: Array<{
    name: string
    rpm: number
  }>
  /** Показания напряжений */
  voltages?: Array<{
    name: string
    value: number
  }>
  /** Активные флаги троттлинга / лимитов */
  throttling?: string[]
  /** Текущий FPS активного окна (через PresentMon) */
  fps?: number
  /** Активен ли WMI-мост LibreHardwareMonitor / OpenHardwareMonitor */
  lhmActive?: boolean
  /** Установлен ли драйвер ядра PawnIO в системе */
  pawnIoInstalled?: boolean
}

/** Событие подключения/отключения USB-устройства */
export interface UsbChangeEvent {
  added: UsbDevice[]
  removed: UsbDevice[]
}

/** Информация о подключённом USB-устройстве */
export interface UsbDevice {
  /** Отображаемое имя устройства */
  name: string
  /** Производитель */
  manufacturer: string
  /** Системный идентификатор устройства */
  deviceId: string
  /** Vendor ID (VID) */
  vid: string
  /** Product ID (PID) */
  pid: string
  /** Класс Plug and Play */
  pnpClass: string
  /** Категория устройства */
  category: 'storage' | 'hid' | 'audio' | 'video' | 'hub' | 'bluetooth' | 'other'
  /** Текущий статус устройства */
  status: string
  /** Скорость USB-подключения */
  speed: string
}

/** Информация о мониторе / дисплее */
export interface MonitorInfo {
  /** Идентификатор дисплея */
  id: number
  /** Наименование дисплея */
  name: string
  /** Производитель монитора */
  manufacturer: string
  /** Модель монитора */
  model: string
  /** Серийный номер */
  serial: string
  /** Горизонтальное разрешение (пиксели) */
  width: number
  /** Вертикальное разрешение (пиксели) */
  height: number
  /** Частота обновления (Гц) */
  refreshRate: number
  /** Коэффициент масштабирования DPI */
  scaleFactor: number
  /** Положение и размеры дисплея на виртуальном рабочем столе */
  bounds: {
    x: number
    y: number
    width: number
    height: number
  }
  /** Является ли монитор основным */
  isPrimary: boolean
  /** Диагональ экрана (дюймы) */
  diagonal: number
  /** Текущая яркость (%) */
  brightness: number
  /** Тип видеоподключения (HDMI, DisplayPort и т.д.) */
  connection: string
  /** Год выпуска матрицы/монитора */
  yearOfManufacture: number
}

/** Базовая информация о периферийном устройстве */
export interface Peripheral {
  /** Название устройства */
  name: string
  /** Описание устройства */
  description: string
  /** Производитель */
  manufacturer: string
  /** Состояние устройства */
  status: string
}

/** Информация о принтере */
export interface PrinterInfo {
  /** Имя принтера */
  name: string
  /** Порт подключения */
  port: string
  /** Используемый драйвер */
  driver: string
  /** Установлен ли принтер по умолчанию */
  isDefault: boolean
  /** Текущий статус принтера */
  status: string
}

/** Информация об аудиоустройстве */
export interface AudioDevice {
  /** Название аудиоустройства */
  name: string
  /** Производитель */
  manufacturer: string
  /** Текущий статус устройства */
  status: string
}

/** Сводные данные о периферийных устройствах */
export interface PeripheralsData {
  /** Клавиатуры */
  keyboards: Peripheral[]
  /** Мыши и трекпады */
  mice: Peripheral[]
  /** Принтеры */
  printers: PrinterInfo[]
  /** Аудиоустройства */
  audio: AudioDevice[]
  /** Bluetooth-устройства */
  bluetooth: Peripheral[]
}

/** Информация об операционной системе */
export interface OsInfo {
  /** Платформа (win32, linux, darwin) */
  platform: string
  /** Наименование ОС / дистрибутива */
  distro: string
  /** Версия релиза ОС */
  release: string
  /** Номер сборки ОС */
  build: string
  /** Сетевое имя компьютера */
  hostname: string
  /** Производитель устройства (Acer, ASUS и т.д.) */
  deviceManufacturer?: string
  /** Модель устройства (например, Nitro AN515-57) */
  deviceModel?: string
  /** Имя текущего пользователя (логин) */
  username: string
  /** Полное имя пользователя */
  fullName: string
  /** Data URL аватара пользователя Windows (если доступен) */
  avatarUrl?: string
  /** Время непрерывной работы системы (секунды) */
  uptime: number
  /** Архитектура процессора/ОС (x64, arm64 и т.д.) */
  arch: string
}

/** Информация о схеме электропитания Windows */
export interface PowerPlanInfo {
  guid: string
  name: string
  active: boolean
}

/** Информация о батарее питания */
export interface BatteryInfo {
  /** Наличие аккумулятора в системе */
  hasBattery: boolean
  /** Идёт ли сейчас зарядка */
  isCharging: boolean
  /** Уровень заряда (%) */
  percent: number
  /** Оставшееся время работы/зарядки (минуты) */
  timeRemaining: number
  /** Напряжение батареи (В) */
  voltage: number
  /** Модель аккумулятора */
  model: string
  /** Количество циклов перезарядки */
  cycleCount: number
  /** Проектная ёмкость (мВт·ч) */
  designedCapacity?: number
  /** Текущая максимальная ёмкость (мВт·ч) */
  maxCapacity?: number
  /** Степень износа аккумулятора (%) */
  wearPercent?: number
  /** Мощность заряда/разряда (Вт) */
  powerWatts?: number
  /** Активная схема электропитания Windows */
  powerPlan?: string
  /** Доступные схемы электропитания */
  availablePowerPlans?: PowerPlanInfo[]
}

/** Элемент таблицы процессов Windows */
export interface ProcessItem {
  pid: number
  name: string
  cpuSeconds: number
  memoryMb: number
  threads: number
  path: string
}

/** Потоковые телеметрические данные в реальном времени */
export interface LiveData {
  /** Временная метка (мс) */
  timestamp: number
  /** Метрики процессора */
  cpu: {
    load: number
    coreLoads?: number[]
    frequency: number
    temperature: number
  }
  /** Температурные показания в реальном времени */
  temperatures?: TemperatureData
  /** Текущий FPS активного окна */
  fps?: number
  /** Метрики видеокарты */
  gpu: {
    load: number
    temperature: number
    memoryUsed: number
  }
  /** Метрики оперативной памяти */
  memory: {
    usedPercent: number
    used: number
    total: number
  }
  /** Суммарная скорость сетевого трафика */
  network: {
    rxSec: number
    txSec: number
  }
  /** Скорости ввода-вывода накопителей */
  storage: Array<{
    name: string
    readSpeed: number
    writeSpeed: number
  }>
}

/** Сводные данные для главного экрана обзора */
export interface OverviewData {
  /** Краткая сводка по процессору */
  cpu: {
    model: string
    load: number
    temperature: number
    cores: number
    threads: number
    frequency: number
  }
  /** Краткая сводка по видеокарте */
  gpu: {
    model: string
    load: number
    temperature: number
    vramTotal: number
    vramUsed: number
    adapters?: Array<{
      model: string
      kind?: GpuAdapter['kind']
      kindLabel: string
      vramTotal: number
    }>
  }
  /** Краткая сводка по оперативной памяти */
  memory: {
    total: number
    used: number
    percent: number
    type: string
    frequency: number
  }
  /** Краткая сводка по ОС и устройству */
  os: {
    name: string
    version: string
    uptime: number
    hostname: string
    deviceManufacturer?: string
    deviceModel?: string
    username: string
    fullName: string
    avatarUrl?: string
  }
  /** Список накопителей */
  storage: StorageDevice[]
  /** Логические тома (разделы дисков) */
  volumes?: LogicalVolume[]
  /** Краткое название материнской платы */
  motherboard?: string
  /** Количество подключённых USB-устройств */
  usbCount: number
  /** Количество подключённых мониторов */
  monitorCount: number
  /** Информация о батарее (null, если отсутствует) */
  battery: BatteryInfo | null
}

/** Настройки плавающего оверлея */
export interface OverlaySettings {
  size: 'sm' | 'md' | 'lg'
  opacity: number
  locked: boolean
  position: { x: number; y: number } | null
  showCpu: boolean
  showGpu: boolean
  showRam: boolean
  showFps: boolean
  showNet: boolean
  showTime: boolean
}

/** Пользовательские настройки приложения */
export interface AppSettings {
  /** Автозапуск при входе в систему */
  autostart: boolean
  /** Запускать свёрнутым в трей */
  startMinimized: boolean
  /** Сворачивать в трей вместо закрытия */
  closeToTray: boolean
  /** Интервал опроса датчиков (в секундах) */
  pollInterval: 1 | 2 | 5
  /** Тема оформления */
  theme: 'system' | 'dark' | 'light'
  /** Единица измерения температуры */
  temperatureUnit: 'celsius' | 'fahrenheit'
  /** Порог срабатывания предупреждения о перегреве (°C) */
  overheatThreshold: number
  /** Включены ли уведомления о перегреве */
  overheatNotifications: boolean
  /** Сохранённый путь к LibreHardwareMonitor.exe (если указан вручную) */
  lhmPath: string | null
  /** Была ли уже выполнена автопопытка настройки датчиков PawnIO */
  sensorsAutoSetupAttempted: boolean
  /** Режим отображения иконки в трее */
  trayMode: 'icon' | 'cpuTemp' | 'cpuLoad'
  /** Язык интерфейса */
  language: 'ru' | 'en'
  /** Параметры плавающего мини-оверлея */
  overlay: OverlaySettings
  /** Сохранённые размеры и позиция окна */
  windowBounds: {
    x: number
    y: number
    width: number
    height: number
  } | null
}
