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

function formatBytesToGb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 ГБ'
  return `${(bytes / 1024 ** 3).toFixed(1)} ГБ`
}

function formatUptime(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds < 0) return 'N/A'
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const mins = Math.floor((totalSeconds % 3600) / 60)
  const parts: string[] = []
  if (days > 0) parts.push(`${days}д`)
  if (hours > 0 || days > 0) parts.push(`${hours}ч`)
  parts.push(`${mins}м`)
  return parts.join(' ')
}

function formatNetSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return '0 КБ/с'
  if (bytesPerSec >= 1024 * 1024) return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} МБ/с`
  return `${(bytesPerSec / 1024).toFixed(1)} КБ/с`
}

const OverviewPage: React.FC = () => {
  const navigate = useNavigate()
  const { temperatureUnit } = useThemeContext()
  const { overview, liveData, cpuHistory, gpuHistory, memHistory, netRxHistory, loading } =
    useSystemData()
  const [summaryCopied, setSummaryCopied] = useState(false)

  const formatTemp = (tempC: number): string => {
    if (!tempC || tempC <= 0) return 'N/A'
    return temperatureUnit === 'fahrenheit'
      ? `${Math.round(tempC * 1.8 + 32)}°F`
      : `${Math.round(tempC)}°C`
  }

  if (loading && !overview) {
    return <div className="loading">Сбор системных данных...</div>
  }

  if (!overview) {
    return <div className="empty-state">Не удалось загрузить обзор системы</div>
  }

  const gpuVramPercent =
    overview.gpu.vramTotal > 0
      ? Number(((overview.gpu.vramUsed / overview.gpu.vramTotal) * 100).toFixed(1))
      : 0

  const deviceName = [overview.os.deviceManufacturer, overview.os.deviceModel]
    .filter(Boolean)
    .join(' ')

  const handleCopySummary = async (): Promise<void> => {
    const lines = [
      `ПК: ${overview.os.hostname}${deviceName ? ` (${deviceName})` : ''} | Пользователь: ${overview.os.fullName} (${overview.os.username})`,
      `ОС: ${overview.os.name} ${overview.os.version}`,
      `CPU: ${overview.cpu.model} (${overview.cpu.cores} ядер / ${overview.cpu.threads} потоков)`,
      `GPU: ${
        overview.gpu.adapters && overview.gpu.adapters.length > 1
          ? overview.gpu.adapters
              .map((a) => `${a.kindLabel}: ${a.model}${a.vramTotal > 0 ? ` (${a.vramTotal} МБ)` : ''}`)
              .join(' · ')
          : `${overview.gpu.model}${overview.gpu.vramTotal > 0 ? ` (${overview.gpu.vramTotal} МБ VRAM)` : ''}`
      }`,
      `RAM: ${formatBytesToGb(overview.memory.total)} ${overview.memory.type}${overview.memory.frequency > 0 ? ` @ ${overview.memory.frequency} МГц` : ''}`,
      overview.motherboard ? `Мат. плата: ${overview.motherboard}` : '',
      `Накопители: ${overview.storage.map((d) => `${d.model} (${formatBytesToGb(d.size)})`).join('; ')}`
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
            <span>Загрузка ресурсов</span>
            <span className="mono label">
              {overview.cpu.frequency > 0 ? `${overview.cpu.frequency.toFixed(2)} ГГц` : '—'}
              {liveData?.temperatures?.cpu.powerWatts && liveData.temperatures.cpu.powerWatts > 0
                ? ` · ${liveData.temperatures.cpu.powerWatts} Вт`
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
                {formatBytesToGb(overview.memory.used)}
              </span>
            </div>

            <div className="load-bar-row">
              <span className="load-bar-label">VRAM</span>
              <div className="load-bar-chart">
                <ProgressBar value={gpuVramPercent} color="#0099bc" />
              </div>
              <span className="mono label" style={{ minWidth: 46, textAlign: 'right' }}>
                {overview.gpu.vramTotal > 0 ? `${Math.round(overview.gpu.vramUsed)} МБ` : '—'}
              </span>
            </div>
          </div>
        </section>

        {/* Пользователь и операционная система */}
        <section className="panel">
          <div className="panel-header">
            <span>Пользователь и компьютер</span>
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
                  <span className="kv-key">Устройство</span>
                  <span className="kv-value">
                    <CopyableValue value={deviceName} />
                  </span>
                </>
              )}
              <span className="kv-key">Пользователь</span>
              <span className="kv-value">
                <CopyableValue
                  value={`${overview.os.fullName} (${overview.os.username})`}
                />
              </span>
              <span className="kv-key">ОС</span>
              <span className="kv-value">
                <CopyableValue value={`${overview.os.name} ${overview.os.version}`} />
              </span>
              <span className="kv-key">Аптайм</span>
              <span className="kv-value">{formatUptime(overview.os.uptime)}</span>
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
          title="Перейти к списку USB-устройств"
        >
          <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
            <span className="label">USB-устройства</span>
            <Usb size={15} />
          </div>
          <div className="quick-tile-value" style={{ fontSize: 26 }}>
            {overview.usbCount}
          </div>
          <div className="quick-tile-label">подключено сейчас</div>
        </button>

        <button
          type="button"
          className="quick-tile"
          onClick={() => navigate('/monitors')}
          title="Перейти к конфигурации мониторов"
        >
          <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
            <span className="label">Мониторы</span>
            <Monitor size={15} />
          </div>
          <div className="quick-tile-value" style={{ fontSize: 26 }}>
            {overview.monitorCount}
          </div>
          <div className="quick-tile-label">активных дисплеев</div>
        </button>

        <button
          type="button"
          className="quick-tile"
          onClick={() => navigate('/hardware')}
          title="Перейти к накопителям"
        >
          <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
            <span className="label">Накопители</span>
            <HardDrive size={15} />
          </div>
          <div className="quick-tile-value" style={{ fontSize: 26 }}>
            {overview.storage.length}
          </div>
          <div className="quick-tile-label">
            {overview.storage.map((d) => d.type).join(' / ') || 'Нет дисков'}
          </div>
        </button>

        {overview.battery ? (
          <div className="quick-tile">
            <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
              <span className="label">Батарея</span>
              {overview.battery.isCharging ? <BatteryCharging size={15} /> : <Battery size={15} />}
            </div>
            <div className="quick-tile-value" style={{ fontSize: 26 }}>
              {overview.battery.percent}%
            </div>
            <div className="quick-tile-label">
              {overview.battery.isCharging ? 'Заряжается' : 'От батареи'}
              {overview.battery.wearPercent !== undefined
                ? ` · износ ${overview.battery.wearPercent}%`
                : ''}
            </div>
          </div>
        ) : (
          <div className="quick-tile">
            <div className="flex items-center justify-between mb-4" style={{ color: 'var(--text-secondary)' }}>
              <span className="label">Сеть (RX / TX)</span>
            </div>
            <div className="quick-tile-value" style={{ fontSize: 16, paddingTop: 6 }}>
              {formatNetSpeed(liveData?.network.rxSec ?? 0)}
            </div>
            <div className="quick-tile-label">
              Отдача: {formatNetSpeed(liveData?.network.txSec ?? 0)}
            </div>
          </div>
        )}
      </div>

      {/* Сводка основных комплектующих с возможностью копирования */}
      <section className="panel">
        <div className="panel-header">
          <span>Конфигурация оборудования</span>
          <div className="flex items-center gap-8">
            <button
              type="button"
              className="btn"
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => void handleCopySummary()}
            >
              {summaryCopied ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
              {summaryCopied ? 'Скопировано' : 'Копировать сводку ПК'}
            </button>
            <button
              type="button"
              className="label"
              style={{ color: 'var(--accent)' }}
              onClick={() => navigate('/hardware')}
            >
              Подробнее →
            </button>
          </div>
        </div>
        <div className="panel-body">
          <div className="kv-grid">
            <span className="kv-key">Процессор</span>
            <span className="kv-value">
              <CopyableValue
                value={overview.cpu.model}
                display={`${overview.cpu.model} (${overview.cpu.cores} ядер / ${overview.cpu.threads} потоков)`}
              />
            </span>

            <span className="kv-key">Видеокарта</span>
            <span className="kv-value">
              {overview.gpu.adapters && overview.gpu.adapters.length > 1 ? (
                <div className="flex-col gap-4">
                  {overview.gpu.adapters.map((a, idx) => (
                    <div key={`${a.model}-${idx}`} className="flex items-center gap-6" style={{ flexWrap: 'wrap' }}>
                      <StatusBadge
                        label={a.kindLabel}
                        variant={a.kindLabel === 'Дискретная' ? 'accent' : 'neutral'}
                      />
                      <CopyableValue
                        value={a.model}
                        display={`${a.model}${a.vramTotal > 0 ? ` — ${a.vramTotal} МБ VRAM` : ''}`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <CopyableValue
                  value={overview.gpu.model}
                  display={`${overview.gpu.model}${overview.gpu.vramTotal > 0 ? ` — ${overview.gpu.vramTotal} МБ VRAM` : ''}`}
                />
              )}
            </span>

            <span className="kv-key">Оперативная память</span>
            <span className="kv-value">
              <CopyableValue
                value={`${formatBytesToGb(overview.memory.total)} ${overview.memory.type}${overview.memory.frequency > 0 ? ` @ ${overview.memory.frequency} МГц` : ''}`}
                display={`${formatBytesToGb(overview.memory.used)} / ${formatBytesToGb(overview.memory.total)} (${overview.memory.type}${overview.memory.frequency > 0 ? ` @ ${overview.memory.frequency} МГц` : ''})`}
              />
            </span>

            {overview.motherboard && (
              <>
                <span className="kv-key">Материнская плата</span>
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
            <span>Логические разделы ({overview.volumes.length})</span>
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
                  <span className="nowrap">Занято: {formatBytesToGb(v.used)}</span>
                  <span className="nowrap">Свободно: {formatBytesToGb(v.available)}</span>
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
              label="Нагрузка CPU"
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
              label="Нагрузка GPU"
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
              label="Использование RAM"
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
              label="Сеть (входящий)"
              color="#0099bc"
              suffix=" КБ/с"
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
