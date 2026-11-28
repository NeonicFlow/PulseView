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
import { CopyBlockButton } from '../common/CopyBlockButton'
import { CopyableValue } from '../common/CopyableValue'
import { DataTable, type Column } from '../common/DataTable'
import { ProgressBar } from '../common/ProgressBar'
import { StatusBadge } from '../common/StatusBadge'

type HardwareTab = 'cpu' | 'gpu' | 'memory' | 'motherboard' | 'storage' | 'network' | 'peripherals'

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'N/A'
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} ГБ`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} МБ`
  return `${(bytes / 1024).toFixed(1)} КБ`
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '0 Б/с'
  if (bps >= 1024 ** 2) return `${(bps / 1024 ** 2).toFixed(1)} МБ/с`
  if (bps >= 1024) return `${(bps / 1024).toFixed(1)} КБ/с`
  return `${bps} Б/с`
}

function formatCache(bytes: number): string {
  if (!bytes || bytes <= 0) return 'N/A'
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} МБ`
  return `${Math.round(bytes / 1024)} КБ`
}

const HardwarePage: React.FC = () => {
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
    { key: 'bank', label: 'Слот' },
    { key: 'size', label: 'Объём', render: (r) => <span className="nowrap">{formatBytes(r.size)}</span> },
    { key: 'type', label: 'Тип' },
    { key: 'clockSpeed', label: 'Частота', render: (r) => (r.clockSpeed ? `${r.clockSpeed} МГц` : 'N/A') },
    { key: 'manufacturer', label: 'Производитель' },
    { key: 'formFactor', label: 'Форм-фактор' },
    { key: 'partNum', label: 'Партномер' }
  ]

  const storageColumns: Column<StorageDevice>[] = [
    { key: 'model', label: 'Модель' },
    {
      key: 'type',
      label: 'Тип',
      render: (r) => (
        <StatusBadge
          label={r.type}
          variant={r.type === 'NVMe' ? 'accent' : r.type === 'SSD' ? 'info' : 'neutral'}
        />
      )
    },
    { key: 'interfaceType', label: 'Интерфейс' },
    { key: 'size', label: 'Объём', render: (r) => <span className="nowrap">{formatBytes(r.size)}</span> },
    {
      key: 'healthPercent',
      label: 'Ресурс',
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
      label: 'Записано',
      render: (r) => (r.tbwGb !== undefined ? `${r.tbwGb} ГБ` : 'N/A')
    },
    {
      key: 'powerOnHours',
      label: 'Наработка',
      render: (r) => (r.powerOnHours !== undefined ? `${r.powerOnHours} ч` : 'N/A')
    },
    {
      key: 'serial',
      label: 'Серийный №',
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
      label: 'Темп.',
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
    { key: 'iface', label: 'Адаптер' },
    { key: 'ip4', label: 'IPv4' },
    { key: 'mac', label: 'MAC-адрес' },
    { key: 'speed', label: 'Линк', render: (r) => (r.speed > 0 ? `${r.speed} Мбит/с` : '—') },
    { key: 'dhcp', label: 'DHCP', render: (r) => (r.dhcp ? 'Да' : 'Нет') },
    {
      key: 'state',
      label: 'Состояние',
      render: (r) => (
        <StatusBadge label={r.state} variant={r.state === 'up' ? 'success' : 'neutral'} />
      )
    }
  ]

  if (loading) {
    return <div className="loading">Опрос комплектующих...</div>
  }

  return (
    <div className="fade-in flex-col gap-12">
      <h1>Комплектующие и устройства</h1>

      <div className="tabs">
        {(
          [
            ['cpu', 'Процессор'],
            ['gpu', 'Видеокарта'],
            ['memory', 'Память'],
            ['motherboard', 'Мат. плата'],
            ['storage', 'Накопители'],
            ['network', 'Сеть'],
            ['peripherals', 'Периферия']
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
                  label="Копировать всё"
                  getText={() =>
                    [
                      `Процессор: ${cpu.model}`,
                      `Производитель: ${cpu.vendor}`,
                      `Ядра / Потоки: ${cpu.physicalCores} / ${cpu.cores}`,
                      `Частота: ${cpu.frequency || cpu.speed} ГГц (баз. ${cpu.speed} ГГц${cpu.speedMax > cpu.speed ? `, макс. ${cpu.speedMax} ГГц` : ''})`,
                      `Кэш L1d / L2 / L3: ${formatCache(cpu.cache.l1d)} / ${formatCache(cpu.cache.l2)} / ${formatCache(cpu.cache.l3)}`
                    ].join('\n')
                  }
                />
              </div>
            </div>
            <div className="panel-body">
              <div className="kv-grid">
                <span className="kv-key">Производитель</span>
                <span className="kv-value">{cpu.vendor}</span>
                <span className="kv-key">Ядра / Потоки</span>
                <span className="kv-value">
                  {cpu.physicalCores} физ. / {cpu.cores} лог.
                </span>
                <span className="kv-key">Текущая частота</span>
                <span className="kv-value">
                  {cpu.frequency || cpu.speed} ГГц (базовая {cpu.speed} ГГц
                  {cpu.speedMax > cpu.speed ? `, макс. ${cpu.speedMax} ГГц` : ''})
                </span>
                <span className="kv-key">Кэш L1d / L2 / L3</span>
                <span className="kv-value">
                  {formatCache(cpu.cache.l1d)} / {formatCache(cpu.cache.l2)} / {formatCache(cpu.cache.l3)}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>Загрузка по логическим потокам ({cpu.coreLoads.length})</span>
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

        return (
          <div className="flex-col gap-12">
            {gpuList.map((adapter, idx) => (
              <section key={`${adapter.model}-${idx}`} className="panel">
                <div className="panel-header">
                  <div className="flex items-center gap-8">
                    {multiGpu && (
                      <StatusBadge
                        label={adapter.kindLabel}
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
                      label="Копировать всё"
                      getText={() =>
                        [
                          `Видеокарта${multiGpu ? ` (${adapter.kindLabel})` : ''}: ${adapter.model}`,
                          `VRAM: ${adapter.vramTotal > 0 ? `${adapter.vramTotal} МБ` : 'N/A'}`,
                          `Драйвер: ${adapter.driverVersion}`,
                          `Шина: ${adapter.bus}`,
                          `Температура: ${adapter.temperatureGpu > 0 ? `${adapter.temperatureGpu} °C` : 'N/A'}`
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
                        <span className="kv-key">Тип адаптера</span>
                        <span className="kv-value">{adapter.kindLabel} видеокарта</span>
                      </>
                    )}
                    <span className="kv-key">Видеопамять (VRAM)</span>
                    <span className="kv-value">
                      {adapter.vramTotal > 0
                        ? adapter.vramUsed > 0
                          ? `${adapter.vramTotal} МБ (занято ${adapter.vramUsed} МБ, свободно ${adapter.vramFree} МБ)`
                          : `${adapter.vramTotal} МБ`
                        : 'Выделяется динамически'}
                    </span>
                    <span className="kv-key">Версия драйвера</span>
                    <span className="kv-value">{adapter.driverVersion}</span>
                    <span className="kv-key">Шина подключения</span>
                    <span className="kv-value">{adapter.bus}</span>
                    {adapter.temperatureGpu > 0 && (
                      <>
                        <span className="kv-key">Температура GPU</span>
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
              <span>Использование ОЗУ</span>
              <div className="flex items-center gap-8">
                <span className="mono label">
                  {memory.type} {memory.frequency > 0 ? `@ ${memory.frequency} МГц` : ''}
                </span>
                <CopyBlockButton
                  label="Копировать всё"
                  getText={() =>
                    [
                      `ОЗУ: ${formatBytes(memory.used)} / ${formatBytes(memory.total)} (${memory.type} ${memory.frequency || ''} МГц)`,
                      ...memory.slots.map(
                        (s) =>
                          `Слот ${s.bank}: ${formatBytes(s.size)} ${s.type} ${s.clockSpeed || ''} МГц — ${s.manufacturer} (${s.partNum})`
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
                <span className="kv-key">Всего / Занято / Свободно</span>
                <span className="kv-value">
                  {formatBytes(memory.total)} / {formatBytes(memory.used)} / {formatBytes(memory.available)}
                </span>
                <span className="kv-key">Файл подкачки (Swap)</span>
                <span className="kv-value">
                  {formatBytes(memory.swapUsed)} / {formatBytes(memory.swapTotal)}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>Модули по слотам ({memory.slots.length})</span>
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
            <span>Материнская плата и BIOS / UEFI</span>
            <CopyBlockButton
              label="Копировать всё"
              getText={() =>
                [
                  `Производитель: ${board.manufacturer}`,
                  `Модель платы: ${board.model}`,
                  `Чипсет: ${board.chipset}`,
                  `BIOS: ${board.biosVendor} ${board.biosVersion} (${board.biosDate})`
                ].join('\n')
              }
            />
          </div>
          <div className="panel-body">
            <div className="kv-grid">
              <span className="kv-key">Производитель</span>
              <span className="kv-value">{board.manufacturer}</span>
              <span className="kv-key">Модель платы</span>
              <span className="kv-value">
                <CopyableValue value={board.model} />
              </span>
              <span className="kv-key">Чипсет</span>
              <span className="kv-value">{board.chipset}</span>
              <span className="kv-key">Производитель BIOS</span>
              <span className="kv-value">{board.biosVendor}</span>
              <span className="kv-key">Версия BIOS</span>
              <span className="kv-value">
                <CopyableValue value={board.biosVersion} />
              </span>
              <span className="kv-key">Дата выпуска BIOS</span>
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
              <span>Физические накопители ({storage.length})</span>
              <CopyBlockButton
                label="Копировать всё"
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
                <span>Логические разделы ({volumes.length})</span>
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
                      <span className="nowrap">Занято: {formatBytes(v.used)}</span>
                      <span className="nowrap">Свободно: {formatBytes(v.available)}</span>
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
              <span>Wi-Fi и качество соединения</span>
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
                Проверить пинг
              </button>
            </div>
            <div className="panel-body">
              <div className="kv-grid">
                {network.wifi ? (
                  <>
                    <span className="kv-key">Wi-Fi сеть (SSID)</span>
                    <span className="kv-value">
                      {network.wifi.ssid} · сигнал {network.wifi.signal}% ({network.wifi.band}, канал{' '}
                      {network.wifi.channel}, {network.wifi.radioType})
                    </span>
                    <span className="kv-key">Скорость линка Wi-Fi</span>
                    <span className="kv-value">
                      ↓ {network.wifi.rxMbps} Мбит/с · ↑ {network.wifi.txMbps} Мбит/с
                    </span>
                  </>
                ) : (
                  <>
                    <span className="kv-key">Wi-Fi</span>
                    <span className="kv-value">Не подключён (проводное подключение)</span>
                  </>
                )}
                <span className="kv-key">Шлюз / DNS</span>
                <span className="kv-value">
                  {network.gateway || '—'} · DNS: {network.dns?.join(', ') || '—'}
                </span>
                <span className="kv-key">Задержка (Ping)</span>
                <span className="kv-value">
                  Шлюз:{' '}
                  {network.ping?.gatewayMs !== null && network.ping?.gatewayMs !== undefined
                    ? network.ping.gatewayMs === 0
                      ? '< 1 мс'
                      : `${network.ping.gatewayMs} мс`
                    : '—'}{' '}
                  · Интернет (1.1.1.1):{' '}
                  {network.ping?.internetMs !== null && network.ping?.internetMs !== undefined
                    ? network.ping.internetMs === 0
                      ? '< 1 мс'
                      : `${network.ping.internetMs} мс`
                    : '—'}
                </span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>Сетевые адаптеры ({network.adapters.length})</span>
              <CopyBlockButton
                label="Копировать всё"
                getText={() =>
                  network.adapters
                    .map(
                      (a) =>
                        `${a.iface} | IP: ${a.ip4} | MAC: ${a.mac} | ${a.speed || '—'} Мбит/с | ${a.state}`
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
                <span>Текущий трафик</span>
              </div>
              <div className="panel-body no-pad">
                <DataTable
                  columns={[
                    { key: 'iface', label: 'Интерфейс' },
                    { key: 'rxSec', label: 'Входящий (RX)', render: (r) => formatSpeed(r.rxSec) },
                    { key: 'txSec', label: 'Исходящий (TX)', render: (r) => formatSpeed(r.txSec) }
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
                <span>Активные TCP-подключения ({network.connections.length})</span>
              </div>
              <div className="panel-body no-pad">
                <DataTable
                  columns={[
                    { key: 'processName', label: 'Процесс' },
                    { key: 'pid', label: 'PID' },
                    {
                      key: 'localPort',
                      label: 'Локальный порт',
                      render: (r) => `${r.localAddress}:${r.localPort}`
                    },
                    {
                      key: 'remoteAddress',
                      label: 'Удалённый адрес',
                      render: (r) => `${r.remoteAddress}:${r.remotePort}`
                    },
                    { key: 'state', label: 'Состояние' }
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
            <span className="label">Подключённая периферия и питание</span>
            <CopyBlockButton
              label="Копировать всю периферию"
              getText={() =>
                [
                  battery?.hasBattery ? `Батарея: ${battery.model} (${battery.percent}%)` : '',
                  `Клавиатуры: ${peripherals.keyboards.map((k) => k.name).join(', ') || 'Нет'}`,
                  `Мыши: ${peripherals.mice.map((m) => m.name).join(', ') || 'Нет'}`,
                  `Аудио: ${peripherals.audio.map((a) => a.name).join(', ') || 'Нет'}`,
                  `Принтеры: ${peripherals.printers.map((p) => p.name).join(', ') || 'Нет'}`,
                  `Bluetooth: ${peripherals.bluetooth.map((b) => b.name).join(', ') || 'Нет'}`
                ]
                  .filter(Boolean)
                  .join('\n')
              }
            />
          </div>

          {battery?.hasBattery && (
            <section className="panel">
              <div className="panel-header">
                <span>Аккумуляторная батарея и питание</span>
                <StatusBadge
                  label={`${battery.percent}% (${battery.isCharging ? 'Зарядка' : 'От сети / Разряд'})`}
                  variant={battery.percent > 25 ? 'success' : 'warning'}
                />
              </div>
              <div className="panel-body">
                <div className="kv-grid">
                  <span className="kv-key">Модель</span>
                  <span className="kv-value">{battery.model}</span>
                  <span className="kv-key">Ёмкость (проектная / текущая)</span>
                  <span className="kv-value">
                    {battery.designedCapacity && battery.maxCapacity
                      ? `${battery.designedCapacity} / ${battery.maxCapacity} мВт·ч`
                      : 'N/A'}
                  </span>
                  <span className="kv-key">Износ батареи</span>
                  <span className="kv-value">
                    {battery.wearPercent !== undefined ? (
                      <StatusBadge
                        label={`${battery.wearPercent}% износа (здоровье ${(100 - battery.wearPercent).toFixed(1)}%)`}
                        variant={battery.wearPercent < 20 ? 'success' : battery.wearPercent < 40 ? 'warning' : 'danger'}
                      />
                    ) : (
                      'N/A'
                    )}
                  </span>
                  <span className="kv-key">Напряжение / Мощность</span>
                  <span className="kv-value">
                    {battery.voltage ? `${battery.voltage} В` : 'N/A'}
                    {battery.powerWatts ? ` · ${battery.powerWatts} Вт` : ''}
                  </span>
                  {battery.availablePowerPlans && battery.availablePowerPlans.length > 0 && (
                    <>
                      <span className="kv-key">Схема питания Windows</span>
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
              <span>Клавиатуры ({peripherals.keyboards.length}) и мыши ({peripherals.mice.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: 'Устройство' },
                  { key: 'description', label: 'Тип' },
                  { key: 'manufacturer', label: 'Производитель' },
                  { key: 'status', label: 'Статус' }
                ]}
                data={[...peripherals.keyboards, ...peripherals.mice]}
                compact
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>Аудиоустройства ({peripherals.audio.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: 'Название' },
                  { key: 'manufacturer', label: 'Производитель' },
                  { key: 'status', label: 'Статус' }
                ]}
                data={peripherals.audio}
                compact
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>Принтеры ({peripherals.printers.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: 'Имя' },
                  { key: 'port', label: 'Порт' },
                  { key: 'driver', label: 'Драйвер' },
                  { key: 'isDefault', label: 'По умолч.', render: (r) => (r.isDefault ? 'Да' : 'Нет') },
                  { key: 'status', label: 'Статус' }
                ]}
                data={peripherals.printers}
                compact
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <span>Bluetooth-устройства ({peripherals.bluetooth.length})</span>
            </div>
            <div className="panel-body no-pad">
              <DataTable
                columns={[
                  { key: 'name', label: 'Устройство' },
                  { key: 'manufacturer', label: 'Производитель' },
                  { key: 'status', label: 'Статус' }
                ]}
                data={peripherals.bluetooth}
                compact
                emptyText="Bluetooth-устройства не обнаружены"
              />
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default HardwarePage
