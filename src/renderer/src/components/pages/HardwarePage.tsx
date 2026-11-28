// Страница «Комплектующие» — чистые таблицы, массовое копирование каждого раздела и точечное копирование моделей
import React, { useEffect, useState } from 'react'
import type {
  BatteryInfo,
  CpuInfo,
  CpuLoad,
  GpuInfo,
  LogicalVolume,
  MemoryInfo,
  MemorySlot,
  MotherboardInfo,
  NetworkAdapter,
  NetworkInfo,
  PeripheralsData,
  StorageDevice
} from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { CopyBlockButton } from '../common/CopyBlockButton'
import { CopyableValue } from '../common/CopyableValue'
import { DataTable, type Column } from '../common/DataTable'
import { ProgressBar } from '../common/ProgressBar'
import { StatusBadge } from '../common/StatusBadge'

type HardwareTab = 'cpu' | 'gpu' | 'memory' | 'motherboard' | 'storage' | 'network' | 'peripherals'

const HardwarePage: React.FC = () => {
  const { tr } = useThemeContext()

  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes <= 0) return 'N/A'
    if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} ${tr('ГБ', 'GB')}`
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} ${tr('МБ', 'MB')}`
    return `${(bytes / 1024).toFixed(1)} ${tr('КБ', 'KB')}`
  }

  const formatSpeed = (bps: number): string => {
    if (!bps || bps <= 0) return `0 ${tr('Б/с', 'B/s')}`
    if (bps >= 1024 ** 2) return `${(bps / 1024 ** 2).toFixed(1)} ${tr('МБ/с', 'MB/s')}`
    if (bps >= 1024) return `${(bps / 1024).toFixed(1)} ${tr('КБ/с', 'KB/s')}`
    return `${bps} ${tr('Б/с', 'B/s')}`
  }

  const formatCache = (bytes: number): string => {
    if (!bytes || bytes <= 0) return 'N/A'
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} ${tr('МБ', 'MB')}`
    return `${Math.round(bytes / 1024)} ${tr('КБ', 'KB')}`
  }
  const [activeTab, setActiveTab] = useState<HardwareTab>('cpu')
  const [cpu, setCpu] = useState<(CpuInfo & CpuLoad) | null>(null)
  const [gpu, setGpu] = useState<GpuInfo | null>(null)
  const [memory, setMemory] = useState<MemoryInfo | null>(null)
  const [board, setBoard] = useState<MotherboardInfo | null>(null)
  const [storage, setStorage] = useState<StorageDevice[]>([])
  const [volumes, setVolumes] = useState<LogicalVolume[]>([])
  const [network, setNetwork] = useState<NetworkInfo | null>(null)
  const [peripherals, setPeripherals] = useState<PeripheralsData | null>(null)
  const [battery, setBattery] = useState<BatteryInfo | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true

    const loadTab = async (): Promise<void> => {
      try {
        if (activeTab === 'cpu' && !cpu) {
          const c = await window.api.system.getCpu()
          if (mounted) setCpu(c)
        } else if (activeTab === 'gpu' && !gpu) {
          const g = await window.api.system.getGpu()
          if (mounted) setGpu(g)
        } else if (activeTab === 'memory' && !memory) {
          const m = await window.api.system.getMemory()
          if (mounted) setMemory(m)
        } else if (activeTab === 'motherboard' && !board) {
          const b = await window.api.system.getMotherboard()
          if (mounted) setBoard(b)
        } else if (activeTab === 'storage' && storage.length === 0) {
          const [s, v] = await Promise.all([
            window.api.system.getStorage(),
            window.api.system.getVolumes()
          ])
          if (mounted) {
            setStorage(s)
            setVolumes(v)
          }
        } else if (activeTab === 'network' && !network) {
          const n = await window.api.system.getNetwork()
          if (mounted) setNetwork(n)
        } else if (activeTab === 'peripherals' && !peripherals) {
          const [p, bat] = await Promise.all([
            window.api.system.getPeripherals(),
            window.api.system.getBattery()
          ])
          if (mounted) {
            setPeripherals(p)
            setBattery(bat)
          }
        }
      } catch (err) {
        console.error('Ошибка загрузки комплектующих:', err)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    void loadTab()

    const unsubscribe = window.api.system.onLiveData((live) => {
      if (!mounted) return
      if (activeTab === 'cpu') {
        setCpu((prev) =>
          prev
            ? {
                ...prev,
                totalLoad: live.cpu.load,
                frequency: live.cpu.frequency || prev.frequency,
                coreLoads: live.cpu.coreLoads ?? prev.coreLoads
              }
            : prev
        )
      } else if (activeTab === 'memory') {
        setMemory((prev) =>
          prev
            ? {
                ...prev,
                used: live.memory.used,
                total: live.memory.total
              }
            : prev
        )
      } else if (activeTab === 'network') {
        window.api.system.getNetwork().then((d) => mounted && setNetwork(d)).catch(() => {})
      }
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [activeTab, board, cpu, gpu, memory, network, peripherals, storage.length])

  const memSlotColumns: Column<MemorySlot>[] = [
    { key: 'bank', label: tr('Слот', 'Slot') },
    { key: 'size', label: tr('Объём', 'Capacity'), render: (r) => <span className="nowrap">{formatBytes(r.size)}</span> },
    { key: 'type', label: tr('Тип', 'Type') },
    { key: 'clockSpeed', label: tr('Частота', 'Speed'), render: (r) => (r.clockSpeed ? `${r.clockSpeed} ${tr('МГц', 'MHz')}` : 'N/A') },
    { key: 'manufacturer', label: tr('Производитель', 'Manufacturer') },
    { key: 'formFactor', label: tr('Форм-фактор', 'Form Factor') },
    { key: 'partNum', label: tr('Партномер', 'Part Number') }
  ]

  const storageColumns: Column<StorageDevice>[] = [
    { key: 'model', label: tr('Модель', 'Model') },
    {
      key: 'type',
      label: tr('Тип', 'Type'),
      render: (r) => (
        <StatusBadge
          label={r.type}
          variant={r.type === 'NVMe' ? 'accent' : r.type === 'SSD' ? 'info' : 'neutral'}
        />
      )
    },
    { key: 'interfaceType', label: tr('Интерфейс', 'Interface') },
    { key: 'size', label: tr('Объём', 'Capacity'), render: (r) => <span className="nowrap">{formatBytes(r.size)}</span> },
    {
      key: 'healthPercent',
      label: tr('Ресурс', 'Health'),
      render: (r) =>
        r.healthPercent !== undefined ? (
          <StatusBadge
            label={`${r.healthPercent}%`}
            variant={r.healthPercent >= 70 ? 'success' : r.healthPercent >= 30 ? 'warning' : 'danger'}
          />
        ) : (
          'N/A'
        )
    },
    {
      key: 'tbwGb',
      label: tr('Записано', 'Written'),
      render: (r) => (r.tbwGb !== undefined ? `${r.tbwGb} ${tr('ГБ', 'GB')}` : 'N/A')
    },
    {
      key: 'powerOnHours',
      label: tr('Наработка', 'Power-On'),
      render: (r) => (r.powerOnHours !== undefined ? `${r.powerOnHours} ${tr('ч', 'h')}` : 'N/A')
    },
    {
      key: 'serial',
      label: tr('Серийный №', 'Serial #'),
      render: (r) => (
        <span
          className="truncate"
          style={{ display: 'inline-block', maxWidth: 150, verticalAlign: 'middle' }}
          title={r.serial}
        >
          {r.serial}
        </span>
      )
    },
    {
      key: 'temperature',
      label: tr('Темп.', 'Temp.'),
      render: (r) => (r.temperature > 0 ? `${r.temperature} °C` : 'N/A')
    },
    {
      key: 'smartStatus',
      label: 'SMART',
      render: (r) => (
        <StatusBadge
          label={r.smartStatus}
          variant={r.smartStatus.toLowerCase() === 'ok' ? 'success' : 'neutral'}
        />
      )
    }
  ]

  const networkColumns: Column<NetworkAdapter>[] = [
    { key: 'iface', label: tr('Адаптер', 'Adapter') },
    { key: 'ip4', label: 'IPv4' },
    { key: 'mac', label: tr('MAC-адрес', 'MAC Address') },
    { key: 'speed', label: tr('Линк', 'Link'), render: (r) => (r.speed > 0 ? `${r.speed} ${tr('Мбит/с', 'Mbps')}` : '—') },
    { key: 'dhcp', label: 'DHCP', render: (r) => (r.dhcp ? tr('Да', 'Yes') : tr('Нет', 'No')) },
    {
      key: 'state',
      label: tr('Состояние', 'State'),
      render: (r) => (
        <StatusBadge label={r.state} variant={r.state === 'up' ? 'success' : 'neutral'} />
      )
    }
  ]

  if (loading) {
    return <div className="loading">{tr('Опрос комплектующих...', 'Inspecting hardware...')}</div>
  }

  return (
    <div className="fade-in flex-col gap-12">
      <h1>{tr('Комплектующие и устройства', 'Hardware & Devices')}</h1>

      <div className="tabs">
        {(
          [
            ['cpu', tr('Процессор', 'Processor')],
            ['gpu', tr('Видеокарта', 'Graphics')],
            ['memory', tr('Память', 'Memory')],
            ['motherboard', tr('Мат. плата', 'Motherboard')],
            ['storage', tr('Накопители', 'Storage')],
            ['network', tr('Сеть', 'Network')],
            ['peripherals', tr('Периферия', 'Peripherals')]
          ] as Array<[HardwareTab, string]>
        ).map(([key, title]) => (
          <button
            key={key}
            type="button"
            className={`tab ${activeTab === key ? 'active' : ''}`}
            onClick={() => setActiveTab(key)}
          >
            {title}
          </button>
        ))}
      </div>

      {/* Процессор */}
      {activeTab === 'cpu' && cpu && (
        <div className="flex-col gap-12">
          <section className="panel">
            <div className="panel-header">
              <CopyableValue value={cpu.model} mono={false} />
              <div className="flex items-center gap-8">
                <StatusBadge label={`${cpu.totalLoad.toFixed(1)}%`} variant="info" />
                <CopyBlockButton
                  label={tr('Копировать всё', 'Copy all')}
                  getText={() =>
                    [
                      `${tr('Процессор', 'Processor')}: ${cpu.model}`,
                      `${tr('Производитель', 'Vendor')}: ${cpu.vendor}`,
                      `${tr('Ядра / Потоки', 'Cores / Threads')}: ${cpu.physicalCores} / ${cpu.cores}`,
                      `${tr('Частота', 'Clock')}: ${cpu.frequency || cpu.speed} ${tr('ГГц', 'GHz')} (${tr('баз.', 'base')} ${cpu.speed} ${tr('ГГц', 'GHz')}${cpu.speedMax > cpu.speed ? `, ${tr('макс.', 'max')} ${cpu.speedMax} ${tr('ГГц', 'GHz')}` : ''})`,
                      `${tr('Кэш L1d / L2 / L3', 'Cache L1d / L2 / L3')}: ${formatCache(cpu.cache.l1d)} / ${formatCache(cpu.cache.l2)} / ${formatCache(cpu.cache.l3)}`
                    ].join('\n')
                  }
                />
              </div>
            </div>
            <div className="panel-body">
              <div className="kv-grid">
                <span className="kv-key">{tr('Производитель', 'Vendor')}</span>
                <span className="kv-value">{cpu.vendor}</span>
                <span className="kv-key">{tr('Ядра / Потоки', 'Cores / Threads')}</span>
                <span className="kv-value">
                  {cpu.physicalCores} {tr('физ.', 'phys.')} / {cpu.cores} {tr('лог.', 'log.')}
                </span>
                <span className="kv-key">{tr('Текущая частота', 'Current Clock')}</span>
                <span className="kv-value">
                  {cpu.frequency || cpu.speed} {tr('ГГц', 'GHz')} ({tr('базовая', 'base')} {cpu.speed} {tr('ГГц', 'GHz')}
                  {cpu.speedMax > cpu.speed ? `, ${tr('макс.', 'max')} ${cpu.speedMax} ${tr('ГГц', 'GHz')}` : ''})
                </span>
                <span className="kv-key">{tr('Кэш L1d / L2 / L3', 'Cache L1d / L2 / L3')}</span>
                <span className="kv-value">
                  {formatCache(cpu.cache.l1d)} / {formatCache(cpu.cache.l2)} / {formatCache(cpu.cache.l3)}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Загрузка по логическим потокам', 'Logical Thread Utilization')} ({cpu.coreLoads.length})</span>
            </div>
            <div className="panel-body core-bars">
              {cpu.coreLoads.map((load, i) => (
                <div key={i} className="core-bar-item">
                  <span className="core-bar-name">CPU #{i}</span>
                  <div className="flex-1">
                    <ProgressBar value={load} size="sm" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Видеокарта */}
      {activeTab === 'gpu' && gpu && (() => {
        const gpuList =
          gpu.adapters && gpu.adapters.length > 0
            ? gpu.adapters
            : [
                {
                  model: gpu.model,
                  vendor: '',
                  kind: 'discrete' as const,
                  kindLabel: 'Дискретная' as const,
                  vramTotal: gpu.vramTotal,
                  vramUsed: gpu.vramUsed,
                  vramFree: gpu.vramFree,
                  driverVersion: gpu.driverVersion,
                  bus: gpu.bus,
                  temperatureGpu: gpu.temperatureGpu
                }
              ]
        const multiGpu = gpuList.length > 1
        const kindTitle = (kind: string): string =>
          kind === 'integrated'
            ? tr('Встроенная', 'Integrated')
            : kind === 'virtual'
              ? tr('Виртуальная', 'Virtual')
              : tr('Дискретная', 'Discrete')

        return (
          <div className="flex-col gap-12">
            {gpuList.map((adapter, idx) => (
              <section key={`${adapter.model}-${idx}`} className="panel">
                <div className="panel-header">
                  <div className="flex items-center gap-8">
                    {multiGpu && (
                      <StatusBadge
                        label={kindTitle(adapter.kind)}
                        variant={adapter.kind === 'discrete' ? 'accent' : 'neutral'}
                      />
                    )}
                    <CopyableValue value={adapter.model} mono={false} />
                  </div>
                  <div className="flex items-center gap-8">
                    {adapter.temperatureGpu > 0 && (
                      <StatusBadge label={`${adapter.temperatureGpu} °C`} variant="warning" />
                    )}
                    <CopyBlockButton
                      label={tr('Копировать всё', 'Copy all')}
                      getText={() =>
                        [
                          `${tr('Видеокарта', 'GPU')}${multiGpu ? ` (${kindTitle(adapter.kind)})` : ''}: ${adapter.model}`,
                          `VRAM: ${adapter.vramTotal > 0 ? `${adapter.vramTotal} ${tr('МБ', 'MB')}` : 'N/A'}`,
                          `${tr('Драйвер', 'Driver')}: ${adapter.driverVersion}`,
                          `${tr('Шина', 'Bus')}: ${adapter.bus}`,
                          `${tr('Температура', 'Temperature')}: ${adapter.temperatureGpu > 0 ? `${adapter.temperatureGpu} °C` : 'N/A'}`
                        ].join('\n')
                      }
                    />
                  </div>
                </div>
                <div className="panel-body flex-col gap-12">
                  {adapter.vramTotal > 0 && (
                    <ProgressBar
                      label="VRAM"
                      value={Number(((adapter.vramUsed / adapter.vramTotal) * 100).toFixed(1))}
                    />
                  )}
                  <div className="kv-grid">
                    {multiGpu && (
                      <>
                        <span className="kv-key">{tr('Тип адаптера', 'Adapter Type')}</span>
                        <span className="kv-value">
                          {kindTitle(adapter.kind)} {tr('видеокарта', 'GPU')}
                        </span>
                      </>
                    )}
                    <span className="kv-key">{tr('Видеопамять (VRAM)', 'Video Memory (VRAM)')}</span>
                    <span className="kv-value">
                      {adapter.vramTotal > 0
                        ? adapter.vramUsed > 0
                          ? `${adapter.vramTotal} ${tr('МБ', 'MB')} (${tr('занято', 'used')} ${adapter.vramUsed} ${tr('МБ', 'MB')}, ${tr('свободно', 'free')} ${adapter.vramFree} ${tr('МБ', 'MB')})`
                          : `${adapter.vramTotal} ${tr('МБ', 'MB')}`
                        : tr('Выделяется динамически', 'Shared / dynamic')}
                    </span>
                    <span className="kv-key">{tr('Версия драйвера', 'Driver Version')}</span>
                    <span className="kv-value">{adapter.driverVersion}</span>
                    <span className="kv-key">{tr('Шина подключения', 'Bus Interface')}</span>
                    <span className="kv-value">{adapter.bus}</span>
                    {adapter.temperatureGpu > 0 && (
                      <>
                        <span className="kv-key">{tr('Температура GPU', 'GPU Temperature')}</span>
                        <span className="kv-value">{adapter.temperatureGpu} °C</span>
                      </>
                    )}
                  </div>
                </div>
              </section>
            ))}
          </div>
        )
      })()}

      {/* Оперативная память */}
      {activeTab === 'memory' && memory && (
        <div className="flex-col gap-12">
          <section className="panel">
            <div className="panel-header">
              <span>{tr('Использование ОЗУ', 'Memory Usage')}</span>
              <div className="flex items-center gap-8">
                <span className="mono label">
                  {memory.type} {memory.frequency > 0 ? `@ ${memory.frequency} ${tr('МГц', 'MHz')}` : ''}
                </span>
                <CopyBlockButton
                  label={tr('Копировать всё', 'Copy all')}
                  getText={() =>
                    [
                      `${tr('ОЗУ', 'RAM')}: ${formatBytes(memory.used)} / ${formatBytes(memory.total)} (${memory.type} ${memory.frequency || ''} ${tr('МГц', 'MHz')})`,
                      ...memory.slots.map(
                        (s) =>
                          `${tr('Слот', 'Slot')} ${s.bank}: ${formatBytes(s.size)} ${s.type} ${s.clockSpeed || ''} ${tr('МГц', 'MHz')} — ${s.manufacturer} (${s.partNum})`
                      )
                    ].join('\n')
                  }
                />
              </div>
            </div>
            <div className="panel-body flex-col gap-8">
              <ProgressBar
                label="RAM"
                value={memory.total > 0 ? Number(((memory.used / memory.total) * 100).toFixed(1)) : 0}
                color="#8764b8"
              />
              <div className="kv-grid">
                <span className="kv-key">{tr('Всего / Занято / Свободно', 'Total / Used / Available')}</span>
                <span className="kv-value">
                  {formatBytes(memory.total)} / {formatBytes(memory.used)} / {formatBytes(memory.available)}
                </span>
                <span className="kv-key">{tr('Файл подкачки (Swap)', 'Page File (Swap)')}</span>
                <span className="kv-value">
                  {formatBytes(memory.swapUsed)} / {formatBytes(memory.swapTotal)}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Модули по слотам', 'Memory Modules')} ({memory.slots.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable columns={memSlotColumns} data={memory.slots} compact />
            </div>
          </section>
        </div>
      )}

      {/* Материнская плата */}
      {activeTab === 'motherboard' && board && (
        <section className="panel">
          <div className="panel-header">
            <span>{tr('Материнская плата и BIOS / UEFI', 'Motherboard & BIOS / UEFI')}</span>
            <CopyBlockButton
              label={tr('Копировать всё', 'Copy all')}
              getText={() =>
                [
                  `${tr('Производитель', 'Manufacturer')}: ${board.manufacturer}`,
                  `${tr('Модель платы', 'Board Model')}: ${board.model}`,
                  `${tr('Чипсет', 'Chipset')}: ${board.chipset}`,
                  `BIOS: ${board.biosVendor} ${board.biosVersion} (${board.biosDate})`
                ].join('\n')
              }
            />
          </div>
          <div className="panel-body">
            <div className="kv-grid">
              <span className="kv-key">{tr('Производитель', 'Manufacturer')}</span>
              <span className="kv-value">{board.manufacturer}</span>
              <span className="kv-key">{tr('Модель платы', 'Board Model')}</span>
              <span className="kv-value">
                <CopyableValue value={board.model} />
              </span>
              <span className="kv-key">{tr('Чипсет', 'Chipset')}</span>
              <span className="kv-value">{board.chipset}</span>
              <span className="kv-key">{tr('Производитель BIOS', 'BIOS Vendor')}</span>
              <span className="kv-value">{board.biosVendor}</span>
              <span className="kv-key">{tr('Версия BIOS', 'BIOS Version')}</span>
              <span className="kv-value">
                <CopyableValue value={board.biosVersion} />
              </span>
              <span className="kv-key">{tr('Дата выпуска BIOS', 'BIOS Release Date')}</span>
              <span className="kv-value">{board.biosDate}</span>
            </div>
          </div>
        </section>
      )}

      {/* Накопители */}
      {activeTab === 'storage' && (
        <div className="flex-col gap-12">
          <section className="panel">
            <div className="panel-header">
              <span>{tr('Физические накопители', 'Physical Drives')} ({storage.length})</span>
              <CopyBlockButton
                label={tr('Копировать всё', 'Copy all')}
                getText={() =>
                  storage
                    .map(
                      (d) =>
                        `${d.model} | ${d.type} (${d.interfaceType}) | ${formatBytes(d.size)} | S/N: ${d.serial} | SMART: ${d.smartStatus}`
                    )
                    .join('\n')
                }
              />
            </div>
            <div className="panel-body no-pad">
              <DataTable columns={storageColumns} data={storage} />
            </div>
          </section>

          {volumes.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <span>{tr('Логические разделы', 'Logical Volumes')} ({volumes.length})</span>
              </div>
              <div className="panel-body volume-grid">
                {volumes.map((v) => (
                  <div key={v.mount} className="volume-card">
                    <div className="flex justify-between items-center">
                      <span className="mono" style={{ fontWeight: 600 }}>{v.mount}</span>
                      <span className="label mono" style={{ fontSize: 11 }}>
                        {v.fsType} · {formatBytes(v.size)}
                      </span>
                    </div>
                    <ProgressBar value={v.usePercent} size="sm" />
                    <div className="flex justify-between label mono" style={{ fontSize: 11, gap: 8, flexWrap: 'wrap' }}>
                      <span className="nowrap">{tr('Занято', 'Used')}: {formatBytes(v.used)}</span>
                      <span className="nowrap">{tr('Свободно', 'Free')}: {formatBytes(v.available)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Сеть */}
      {activeTab === 'network' && network && (
        <div className="flex-col gap-12">
          {/* Wi-Fi, шлюз, DNS и Ping */}
          <section className="panel">
            <div className="panel-header">
              <span>{tr('Wi-Fi и качество соединения', 'Wi-Fi & Connection Quality')}</span>
              <button
                type="button"
                className="btn"
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => {
                  void window.api.system.checkPing().then((ping) => {
                    setNetwork((prev) => (prev ? { ...prev, ping } : prev))
                  })
                }}
              >
                {tr('Проверить пинг', 'Test Ping')}
              </button>
            </div>
            <div className="panel-body">
              <div className="kv-grid">
                {network.wifi ? (
                  <>
                    <span className="kv-key">{tr('Wi-Fi сеть (SSID)', 'Wi-Fi Network (SSID)')}</span>
                    <span className="kv-value">
                      {network.wifi.ssid} · {tr('сигнал', 'signal')} {network.wifi.signal}% ({network.wifi.band}, {tr('канал', 'ch.')}{' '}
                      {network.wifi.channel}, {network.wifi.radioType})
                    </span>
                    <span className="kv-key">{tr('Скорость линка Wi-Fi', 'Wi-Fi Link Speed')}</span>
                    <span className="kv-value">
                      ↓ {network.wifi.rxMbps} {tr('Мбит/с', 'Mbps')} · ↑ {network.wifi.txMbps} {tr('Мбит/с', 'Mbps')}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="kv-key">Wi-Fi</span>
                    <span className="kv-value">{tr('Не подключён (проводное подключение)', 'Not connected (wired connection)')}</span>
                  </>
                )}
                <span className="kv-key">{tr('Шлюз / DNS', 'Gateway / DNS')}</span>
                <span className="kv-value">
                  {network.gateway || '—'} · DNS: {network.dns?.join(', ') || '—'}
                </span>
                <span className="kv-key">{tr('Задержка (Ping)', 'Latency (Ping)')}</span>
                <span className="kv-value">
                  {tr('Шлюз', 'Gateway')}:{' '}
                  {network.ping?.gatewayMs !== null && network.ping?.gatewayMs !== undefined
                    ? network.ping.gatewayMs === 0
                      ? `< 1 ${tr('мс', 'ms')}`
                      : `${network.ping.gatewayMs} ${tr('мс', 'ms')}`
                    : '—'}{' '}
                  · {tr('Интернет', 'Internet')} (1.1.1.1):{' '}
                  {network.ping?.internetMs !== null && network.ping?.internetMs !== undefined
                    ? network.ping.internetMs === 0
                      ? `< 1 ${tr('мс', 'ms')}`
                      : `${network.ping.internetMs} ${tr('мс', 'ms')}`
                    : '—'}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Сетевые адаптеры', 'Network Adapters')} ({network.adapters.length})</span>
              <CopyBlockButton
                label={tr('Копировать всё', 'Copy all')}
                getText={() =>
                  network.adapters
                    .map(
                      (a) =>
                        `${a.iface} | IP: ${a.ip4} | MAC: ${a.mac} | ${a.speed || '—'} ${tr('Мбит/с', 'Mbps')} | ${a.state}`
                    )
                    .join('\n')
                }
              />
            </div>
            <div className="panel-body no-pad">
              <DataTable columns={networkColumns} data={network.adapters} />
            </div>
          </section>

          {network.stats.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <span>{tr('Текущий трафик', 'Live Traffic')}</span>
              </div>
              <div className="panel-body no-pad">
                <DataTable
                  columns={[
                    { key: 'iface', label: tr('Интерфейс', 'Interface') },
                    { key: 'rxSec', label: tr('Входящий (RX)', 'Download (RX)'), render: (r) => formatSpeed(r.rxSec) },
                    { key: 'txSec', label: tr('Исходящий (TX)', 'Upload (TX)'), render: (r) => formatSpeed(r.txSec) }
                  ]}
                  data={network.stats}
                  compact
                />
              </div>
            </section>
          )}

          {network.connections && network.connections.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <span>{tr('Активные TCP-подключения', 'Active TCP Connections')} ({network.connections.length})</span>
              </div>
              <div className="panel-body no-pad">
                <DataTable
                  columns={[
                    { key: 'processName', label: tr('Процесс', 'Process') },
                    { key: 'pid', label: 'PID' },
                    {
                      key: 'localPort',
                      label: tr('Локальный порт', 'Local Endpoint'),
                      render: (r) => `${r.localAddress}:${r.localPort}`
                    },
                    {
                      key: 'remoteAddress',
                      label: tr('Удалённый адрес', 'Remote Endpoint'),
                      render: (r) => `${r.remoteAddress}:${r.remotePort}`
                    },
                    { key: 'state', label: tr('Состояние', 'State') }
                  ]}
                  data={network.connections}
                  compact
                />
              </div>
            </section>
          )}
        </div>
      )}

      {/* Периферия и батарея */}
      {activeTab === 'peripherals' && peripherals && (
        <div className="flex-col gap-12">
          <div className="flex justify-between items-center">
            <span className="label">{tr('Подключённая периферия и питание', 'Connected Peripherals & Power')}</span>
            <CopyBlockButton
              label={tr('Копировать всю периферию', 'Copy all peripherals')}
              getText={() =>
                [
                  battery?.hasBattery ? `${tr('Батарея', 'Battery')}: ${battery.model} (${battery.percent}%)` : '',
                  `${tr('Клавиатуры', 'Keyboards')}: ${peripherals.keyboards.map((k) => k.name).join(', ') || tr('Нет', 'None')}`,
                  `${tr('Мыши', 'Mice')}: ${peripherals.mice.map((m) => m.name).join(', ') || tr('Нет', 'None')}`,
                  `${tr('Аудио', 'Audio')}: ${peripherals.audio.map((a) => a.name).join(', ') || tr('Нет', 'None')}`,
                  `${tr('Принтеры', 'Printers')}: ${peripherals.printers.map((p) => p.name).join(', ') || tr('Нет', 'None')}`,
                  `Bluetooth: ${peripherals.bluetooth.map((b) => b.name).join(', ') || tr('Нет', 'None')}`
                ]
                  .filter(Boolean)
                  .join('\n')
              }
            />
          </div>

          {battery?.hasBattery && (
            <section className="panel">
              <div className="panel-header">
                <span>{tr('Аккумуляторная батарея и питание', 'Battery & Power')}</span>
                <StatusBadge
                  label={`${battery.percent}% (${battery.isCharging ? tr('Зарядка', 'Charging') : tr('От сети / Разряд', 'AC / Discharging')})`}
                  variant={battery.percent > 25 ? 'success' : 'warning'}
                />
              </div>
              <div className="panel-body">
                <div className="kv-grid">
                  <span className="kv-key">{tr('Модель', 'Model')}</span>
                  <span className="kv-value">{battery.model}</span>
                  <span className="kv-key">{tr('Ёмкость (проектная / текущая)', 'Capacity (Design / Full Charge)')}</span>
                  <span className="kv-value">
                    {battery.designedCapacity && battery.maxCapacity
                      ? `${battery.designedCapacity} / ${battery.maxCapacity} ${tr('мВт·ч', 'mWh')}`
                      : 'N/A'}
                  </span>
                  <span className="kv-key">{tr('Износ батареи', 'Battery Wear')}</span>
                  <span className="kv-value">
                    {battery.wearPercent !== undefined ? (
                      <StatusBadge
                        label={`${battery.wearPercent}% ${tr('износа', 'wear')} (${tr('здоровье', 'health')} ${(100 - battery.wearPercent).toFixed(1)}%)`}
                        variant={battery.wearPercent < 20 ? 'success' : battery.wearPercent < 40 ? 'warning' : 'danger'}
                      />
                    ) : (
                      'N/A'
                    )}
                  </span>
                  <span className="kv-key">{tr('Напряжение / Мощность', 'Voltage / Power')}</span>
                  <span className="kv-value">
                    {battery.voltage ? `${battery.voltage} ${tr('В', 'V')}` : 'N/A'}
                    {battery.powerWatts ? ` · ${battery.powerWatts} ${tr('Вт', 'W')}` : ''}
                  </span>
                  {battery.availablePowerPlans && battery.availablePowerPlans.length > 0 && (
                    <>
                      <span className="kv-key">{tr('Схема питания Windows', 'Windows Power Plan')}</span>
                      <span className="kv-value">
                        <select
                          className="select"
                          value={battery.availablePowerPlans.find((p) => p.active)?.guid || ''}
                          onChange={(e) => {
                            const guid = e.target.value
                            void window.api.system.setPowerPlan(guid).then(() =>
                              window.api.system.getBattery().then(setBattery)
                            )
                          }}
                        >
                          {battery.availablePowerPlans.map((p) => (
                            <option key={p.guid} value={p.guid}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Клавиатуры', 'Keyboards')} ({peripherals.keyboards.length}) {tr('и мыши', '& Mice')} ({peripherals.mice.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: tr('Устройство', 'Device') },
                  { key: 'description', label: tr('Тип', 'Type') },
                  { key: 'manufacturer', label: tr('Производитель', 'Manufacturer') },
                  { key: 'status', label: tr('Статус', 'Status') }
                ]}
                data={[...peripherals.keyboards, ...peripherals.mice]}
                compact
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Аудиоустройства', 'Audio Devices')} ({peripherals.audio.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: tr('Название', 'Name') },
                  { key: 'manufacturer', label: tr('Производитель', 'Manufacturer') },
                  { key: 'status', label: tr('Статус', 'Status') }
                ]}
                data={peripherals.audio}
                compact
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Принтеры', 'Printers')} ({peripherals.printers.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: tr('Имя', 'Name') },
                  { key: 'port', label: tr('Порт', 'Port') },
                  { key: 'driver', label: tr('Драйвер', 'Driver') },
                  { key: 'isDefault', label: tr('По умолч.', 'Default'), render: (r) => (r.isDefault ? tr('Да', 'Yes') : tr('Нет', 'No')) },
                  { key: 'status', label: tr('Статус', 'Status') }
                ]}
                data={peripherals.printers}
                compact
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>{tr('Bluetooth-устройства', 'Bluetooth Devices')} ({peripherals.bluetooth.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: tr('Устройство', 'Device') },
                  { key: 'manufacturer', label: tr('Производитель', 'Manufacturer') },
                  { key: 'status', label: tr('Статус', 'Status') }
                ]}
                data={peripherals.bluetooth}
                compact
                emptyText={tr('Bluetooth-устройства не обнаружены', 'No Bluetooth devices found')}
              />
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default HardwarePage
