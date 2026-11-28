// Страница «Обзор» — сводка состояния ПК, профиль пользователя, логические диски и живые графики
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Battery, BatteryCharging, Check, Copy, HardDrive, Monitor, Usb } from 'lucide-react'
import { useThemeContext } from '../../contexts/ThemeContext'
import { useSystemData } from '../../hooks/useSystemData'
import { CopyableValue } from '../common/CopyableValue'
import { MiniChart } from '../common/MiniChart'
import { ProgressBar } from '../common/ProgressBar'
import { StatusBadge } from '../common/StatusBadge'
import { UserAvatar } from '../common/UserAvatar'

const OverviewPage: React.FC = () => {
  const navigate = useNavigate()
  const { temperatureUnit, tr } = useThemeContext()
  const { overview, liveData, cpuHistory, gpuHistory, memHistory, netRxHistory, loading } =
    useSystemData()
  const [summaryCopied, setSummaryCopied] = useState(false)

  const formatGb = (bytes: number): string =>
    `${(!bytes || bytes <= 0 ? 0 : bytes / 1024 ** 3).toFixed(1)} ${tr('ГБ', 'GB')}`

  const formatUp = (totalSeconds: number): string => {
    if (!totalSeconds || totalSeconds < 0) return 'N/A'
    const days = Math.floor(totalSeconds / 86400)
    const hours = Math.floor((totalSeconds % 86400) / 3600)
    const mins = Math.floor((totalSeconds % 3600) / 60)
    const parts: string[] = []
    if (days > 0) parts.push(`${days}${tr('д', 'd')}`)
    if (hours > 0 || days > 0) parts.push(`${hours}${tr('ч', 'h')}`)
    parts.push(`${mins}${tr('м', 'm')}`)
    return parts.join(' ')
  }

  const formatNet = (bytesPerSec: number): string => {
    if (!bytesPerSec || bytesPerSec <= 0) return `0 ${tr('КБ/с', 'KB/s')}`
    if (bytesPerSec >= 1024 * 1024) {
      return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} ${tr('МБ/с', 'MB/s')}`
    }
    return `${(bytesPerSec / 1024).toFixed(1)} ${tr('КБ/с', 'KB/s')}`
  }

  const formatTemp = (tempC: number): string => {
    if (!tempC || tempC <= 0) return 'N/A'
    return temperatureUnit === 'fahrenheit'
      ? `${Math.round(tempC * 1.8 + 32)}°F`
      : `${Math.round(tempC)}°C`
  }

  if (loading && !overview) {
    return <div className="loading">{tr('Сбор системных данных...', 'Collecting system telemetry...')}</div>
  }

  if (!overview) {
    return <div className="empty-state">{tr('Не удалось загрузить обзор системы', 'Failed to load system overview')}</div>
  }

  const gpuVramPercent =
    overview.gpu.vramTotal > 0
      ? Number(((overview.gpu.vramUsed / overview.gpu.vramTotal) * 100).toFixed(1))
      : 0

  const deviceName = [overview.os.deviceManufacturer, overview.os.deviceModel]
    .filter(Boolean)
    .join(' ')

  const gpuKindText = (a: { kind?: string; kindLabel: string }): string => {
    if (a.kind === 'integrated') return tr('Встроенная', 'Integrated')
    if (a.kind === 'virtual') return tr('Виртуальная', 'Virtual')
    if (a.kind === 'discrete') return tr('Дискретная', 'Discrete')
    return a.kindLabel
  }

  const handleCopySummary = async (): Promise<void> => {
    const lines = [
      `${tr('ПК', 'PC')}: ${overview.os.hostname}${deviceName ? ` (${deviceName})` : ''} | ${tr('Пользователь', 'User')}: ${overview.os.fullName} (${overview.os.username})`,
      `${tr('ОС', 'OS')}: ${overview.os.name} ${overview.os.version}`,
      `CPU: ${overview.cpu.model} (${overview.cpu.cores} ${tr('ядер', 'cores')} / ${overview.cpu.threads} ${tr('потоков', 'threads')})`,
      `GPU: ${
        overview.gpu.adapters && overview.gpu.adapters.length > 1
          ? overview.gpu.adapters
              .map((a) => `${gpuKindText(a)}: ${a.model}${a.vramTotal > 0 ? ` (${a.vramTotal} ${tr('МБ', 'MB')})` : ''}`)
              .join(' · ')
          : `${overview.gpu.model}${overview.gpu.vramTotal > 0 ? ` (${overview.gpu.vramTotal} ${tr('МБ', 'MB')} VRAM)` : ''}`
      }`,
      `RAM: ${formatGb(overview.memory.total)} ${overview.memory.type}${overview.memory.frequency > 0 ? ` @ ${overview.memory.frequency} ${tr('МГц', 'MHz')}` : ''}`,
      overview.motherboard ? `${tr('Мат. плата', 'Motherboard')}: ${overview.motherboard}` : '',
      `${tr('Накопители', 'Storage')}: ${overview.storage.map((d) => `${d.model} (${formatGb(d.size)})`).join('; ')}`
    ].filter(Boolean)

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setSummaryCopied(true)
      setTimeout(() => setSummaryCopied(false), 1800)
    } catch {
      // ignore
    }
  }

  return (
    <div className="fade-in flex-col gap-12">
      {/* Верхний блок: загрузка ключевых узлов и профиль ПК/пользователя */}
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-header">
            <span>{tr('Загрузка ресурсов', 'Resource Usage')}</span>
            <span className="mono label">
              {overview.cpu.frequency > 0 ? `${overview.cpu.frequency.toFixed(2)} ${tr('ГГц', 'GHz')}` : '—'}
              {liveData?.temperatures?.cpu.powerWatts && liveData.temperatures.cpu.powerWatts > 0
                ? ` · ${liveData.temperatures.cpu.powerWatts} ${tr('Вт', 'W')}`
                : ''}
            </span>
          </div>
          <div className="panel-body load-bars">
            <div className="load-bar-row">
              <span className="load-bar-label">CPU</span>
              <div className="load-bar-chart">
                <ProgressBar value={overview.cpu.load} />
              </div>
              <span className="mono label" style={{ minWidth: 46, textAlign: 'right' }}>
                {formatTemp(overview.cpu.temperature)}
              </span>
            </div>

            <div className="load-bar-row">
              <span className="load-bar-label">GPU</span>
              <div className="load-bar-chart">
                <ProgressBar value={overview.gpu.load} color="#16c60c" />
              </div>
              <span className="mono label" style={{ minWidth: 46, textAlign: 'right' }}>
                {formatTemp(overview.gpu.temperature)}
              </span>
            </div>

            <div className="load-bar-row">
              <span className="load-bar-label">RAM</span>
              <div className="load-bar-chart">
                <ProgressBar value={overview.memory.percent} color="#8764b8" />
              </div>
              <span className="mono label" style={{ minWidth: 46, textAlign: 'right' }}>
                {formatGb(overview.memory.used)}
              </span>
            </div>

            <div className="load-bar-row">
              <span className="load-bar-label">VRAM</span>
              <div className="load-bar-chart">
                <ProgressBar value={gpuVramPercent} color="#0099bc" />
              </div>
              <span className="mono label" style={{ minWidth: 46, textAlign: 'right' }}>
                {overview.gpu.vramTotal > 0 ? `${Math.round(overview.gpu.vramUsed)} ${tr('МБ', 'MB')}` : '—'}
              </span>
            </div>
          </div>
        </section>

        {/* Пользователь и операционная система */}
        <section className="panel">
          <div className="panel-header">
            <span>{tr('Пользователь и компьютер', 'User & Computer')}</span>
            <CopyableValue
              value={overview.os.hostname}
              display={<StatusBadge label={overview.os.hostname} variant="info" />}
            />
          </div>
          <div className="panel-body flex gap-12 items-center">
            <UserAvatar
              avatarUrl={overview.os.avatarUrl}
              fullName={overview.os.fullName}
              username={overview.os.username}
              size={48}
            />

            <div className="kv-grid flex-1">
              {deviceName && (
                <>
                  <span className="kv-key">{tr('Устройство', 'Device')}</span>
                  <span className="kv-value">
                    <CopyableValue value={deviceName} />
                  </span>
                </>
              )}
              <span className="kv-key">{tr('Пользователь', 'User')}</span>
              <span className="kv-value">
                <CopyableValue
                  value={`${overview.os.fullName} (${overview.os.username})`}
                />
              </span>
              <span className="kv-key">{tr('ОС', 'OS')}</span>
              <span className="kv-value">
                <CopyableValue value={`${overview.os.name} ${overview.os.version}`} />
              </span>
              <span className="kv-key">{tr('Аптайм', 'Uptime')}</span>
              <span className="kv-value">{formatUp(overview.os.uptime)}</span>
            </div>
          </div>
        </section>
      </div>

      {/* Быстрые показатели */}
      <div className="quick-tiles">
        <button
          type="button"
          className="quick-tile"
          onClick={() => navigate('/usb')}
          title={tr('Перейти к списку USB-устройств', 'Open USB devices')}
        >
          <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
            <span className="label">{tr('USB-устройства', 'USB Devices')}</span>
            <Usb size={15} />
          </div>
          <div className="quick-tile-value" style={{ fontSize: 26 }}>
            {overview.usbCount}
          </div>
          <div className="quick-tile-label">{tr('подключено сейчас', 'connected now')}</div>
        </button>

        <button
          type="button"
          className="quick-tile"
          onClick={() => navigate('/monitors')}
          title={tr('Перейти к конфигурации мониторов', 'Open display configuration')}
        >
          <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
            <span className="label">{tr('Мониторы', 'Displays')}</span>
            <Monitor size={15} />
          </div>
          <div className="quick-tile-value" style={{ fontSize: 26 }}>
            {overview.monitorCount}
          </div>
          <div className="quick-tile-label">{tr('активных дисплеев', 'active displays')}</div>
        </button>

        <button
          type="button"
          className="quick-tile"
          onClick={() => navigate('/hardware')}
          title={tr('Перейти к накопителям', 'Open storage devices')}
        >
          <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
            <span className="label">{tr('Накопители', 'Storage')}</span>
            <HardDrive size={15} />
          </div>
          <div className="quick-tile-value" style={{ fontSize: 26 }}>
            {overview.storage.length}
          </div>
          <div className="quick-tile-label">
            {overview.storage.map((d) => d.type).join(' / ') || tr('Нет дисков', 'No drives')}
          </div>
        </button>

        {overview.battery ? (
          <div className="quick-tile">
            <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
              <span className="label">{tr('Батарея', 'Battery')}</span>
              {overview.battery.isCharging ? <BatteryCharging size={15} /> : <Battery size={15} />}
            </div>
            <div className="quick-tile-value" style={{ fontSize: 26 }}>
              {overview.battery.percent}%
            </div>
            <div className="quick-tile-label">
              {overview.battery.isCharging ? tr('Заряжается', 'Charging') : tr('От батареи', 'On battery')}
              {overview.battery.wearPercent !== undefined
                ? ` · ${tr('износ', 'wear')} ${overview.battery.wearPercent}%`
                : ''}
            </div>
          </div>
        ) : (
          <div className="quick-tile">
            <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
              <span className="label">{tr('Сеть (RX / TX)', 'Network (RX / TX)')}</span>
            </div>
            <div className="quick-tile-value" style={{ fontSize: 16, paddingTop: 6 }}>
              {formatNet(liveData?.network.rxSec ?? 0)}
            </div>
            <div className="quick-tile-label">
              {tr('Отдача', 'Upload')}: {formatNet(liveData?.network.txSec ?? 0)}
            </div>
          </div>
        )}
      </div>

      {/* Сводка основных комплектующих с возможностью копирования */}
      <section className="panel">
        <div className="panel-header">
          <span>{tr('Конфигурация оборудования', 'Hardware Summary')}</span>
          <div className="flex items-center gap-8">
            <button
              type="button"
              className="btn"
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => void handleCopySummary()}
            >
              {summaryCopied ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
              {summaryCopied ? tr('Скопировано', 'Copied') : tr('Копировать сводку ПК', 'Copy PC summary')}
            </button>
            <button
              type="button"
              className="label"
              style={{ color: 'var(--accent)' }}
              onClick={() => navigate('/hardware')}
            >
              {tr('Подробнее →', 'Details →')}
            </button>
          </div>
        </div>
        <div className="panel-body">
          <div className="kv-grid">
            <span className="kv-key">{tr('Процессор', 'Processor')}</span>
            <span className="kv-value">
              <CopyableValue
                value={overview.cpu.model}
                display={`${overview.cpu.model} (${overview.cpu.cores} ${tr('ядер', 'cores')} / ${overview.cpu.threads} ${tr('потоков', 'threads')})`}
              />
            </span>

            <span className="kv-key">{tr('Видеокарта', 'Graphics')}</span>
            <span className="kv-value">
              {overview.gpu.adapters && overview.gpu.adapters.length > 1 ? (
                <div className="flex-col gap-4">
                  {overview.gpu.adapters.map((a, idx) => (
                    <div key={`${a.model}-${idx}`} className="flex items-center gap-6" style={{ flexWrap: 'wrap' }}>
                      <StatusBadge
                        label={gpuKindText(a)}
                        variant={a.kind === 'discrete' || a.kindLabel === 'Дискретная' ? 'accent' : 'neutral'}
                      />
                      <CopyableValue
                        value={a.model}
                        display={`${a.model}${a.vramTotal > 0 ? ` — ${a.vramTotal} ${tr('МБ', 'MB')} VRAM` : ''}`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <CopyableValue
                  value={overview.gpu.model}
                  display={`${overview.gpu.model}${overview.gpu.vramTotal > 0 ? ` — ${overview.gpu.vramTotal} ${tr('МБ', 'MB')} VRAM` : ''}`}
                />
              )}
            </span>

            <span className="kv-key">{tr('Оперативная память', 'Memory (RAM)')}</span>
            <span className="kv-value">
              <CopyableValue
                value={`${formatGb(overview.memory.total)} ${overview.memory.type}${overview.memory.frequency > 0 ? ` @ ${overview.memory.frequency} ${tr('МГц', 'MHz')}` : ''}`}
                display={`${formatGb(overview.memory.used)} / ${formatGb(overview.memory.total)} (${overview.memory.type}${overview.memory.frequency > 0 ? ` @ ${overview.memory.frequency} ${tr('МГц', 'MHz')}` : ''})`}
              />
            </span>

            {overview.motherboard && (
              <>
                <span className="kv-key">{tr('Материнская плата', 'Motherboard')}</span>
                <span className="kv-value">
                  <CopyableValue value={overview.motherboard} />
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Логические диски (тома) */}
      {overview.volumes && overview.volumes.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <span>{tr('Логические разделы', 'Logical Volumes')} ({overview.volumes.length})</span>
          </div>
          <div className="panel-body volume-grid">
            {overview.volumes.map((v) => (
              <div key={v.mount} className="volume-card">
                <div className="flex justify-between items-center">
                  <CopyableValue value={v.mount} className="mono" />
                  <span className="label mono" style={{ fontSize: 11 }}>
                    {v.fsType}
                  </span>
                </div>
                <ProgressBar value={v.usePercent} size="sm" />
                <div className="flex justify-between label mono" style={{ fontSize: 11, gap: 8, flexWrap: 'wrap' }}>
                  <span className="nowrap">{tr('Занято', 'Used')}: {formatGb(v.used)}</span>
                  <span className="nowrap">{tr('Свободно', 'Free')}: {formatGb(v.available)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Компактные живые графики */}
      <div className="charts-row">
        <div className="panel">
          <div className="panel-body">
            <MiniChart
              data={cpuHistory}
              label={tr('Нагрузка CPU', 'CPU Load')}
              color="#0078d4"
              suffix="%"
              height={56}
            />
          </div>
        </div>

        <div className="panel">
          <div className="panel-body">
            <MiniChart
              data={gpuHistory}
              label={tr('Нагрузка GPU', 'GPU Load')}
              color="#16c60c"
              suffix="%"
              height={56}
            />
          </div>
        </div>

        <div className="panel">
          <div className="panel-body">
            <MiniChart
              data={memHistory}
              label={tr('Использование RAM', 'RAM Usage')}
              color="#8764b8"
              suffix="%"
              height={56}
            />
          </div>
        </div>

        <div className="panel">
          <div className="panel-body">
            <MiniChart
              data={netRxHistory}
              label={tr('Сеть (входящий)', 'Network (Download)')}
              color="#0099bc"
              suffix={` ${tr('КБ/с', 'KB/s')}`}
              domain={[0, 'auto']}
              height={56}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

export default OverviewPage
