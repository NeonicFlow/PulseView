// Страница «Температуры» — датчики CPU/GPU/дисков, частоты, напряжения, троттлинг, запись CSV и PawnIO
import React, { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  FileSpreadsheet,
  RotateCcw,
  ShieldAlert,
  Square
} from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import type { TemperatureData } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { CopyBlockButton } from '../common/CopyBlockButton'
import { DataTable } from '../common/DataTable'
import { StatusBadge } from '../common/StatusBadge'

interface TempPoint {
  time: string
  cpu: number | null
  gpu: number | null
  chipset: number | null
}

function getTempClass(tempC: number): string {
  if (tempC >= 90) return 'temp-critical'
  if (tempC >= 80) return 'temp-hot'
  if (tempC >= 60) return 'temp-warm'
  return 'temp-cool'
}

function formatTempValue(tempC: number, unit: 'celsius' | 'fahrenheit'): string {
  if (tempC <= 0) return 'N/A'
  if (unit === 'fahrenheit') {
    return `${(tempC * 1.8 + 32).toFixed(1)}°F`
  }
  return `${tempC}°C`
}

const TemperaturesPage: React.FC = () => {
  const { temperatureUnit, language, tr } = useThemeContext()
  const [temps, setTemps] = useState<TemperatureData | null>(null)
  const [history, setHistory] = useState<TempPoint[]>([])
  const [sessionMinMax, setSessionMinMax] = useState<{ min: number; max: number }>({
    min: 0,
    max: 0
  })
  const [elevateMsg, setElevateMsg] = useState<string>('')
  const [recording, setRecording] = useState(false)
  const [csvCount, setCsvCount] = useState(0)
  const csvRowsRef = useRef<string[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true

    const applySample = (data: TemperatureData, cpuLoadPct = 0, gpuLoadPct = 0): void => {
      setTemps(data)
      if (data.cpu.current > 0) {
        setSessionMinMax((prev) => ({
          min: prev.min === 0 ? data.cpu.current : Math.min(prev.min, data.cpu.current),
          max: Math.max(prev.max, data.cpu.current)
        }))
      }
      const timeLabel = new Date().toLocaleTimeString(language === 'en' ? 'en-US' : 'ru-RU', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
      setHistory((prev) => [
        ...prev.slice(-119),
        {
          time: timeLabel,
          cpu: data.cpu.current > 0 ? data.cpu.current : null,
          gpu: data.gpu.current > 0 ? data.gpu.current : null,
          chipset: data.chipset.current > 0 ? data.chipset.current : null
        }
      ])

      if (recording) {
        csvRowsRef.current.push(
          [
            new Date().toISOString(),
            data.cpu.current || '',
            cpuLoadPct || '',
            data.cpu.powerWatts || '',
            data.gpu.current || '',
            gpuLoadPct || data.gpu.load || '',
            data.chipset.current || ''
          ].join(';')
        )
        setCsvCount(csvRowsRef.current.length)
      }
      setLoading(false)
    }

    window.api.system
      .getTemperatures()
      .then((data) => {
        if (mounted) applySample(data)
      })
      .catch((err) => {
        console.error('Ошибка чтения датчиков температуры:', err)
        if (mounted) setLoading(false)
      })

    const unsubscribe = window.api.system.onLiveData((live) => {
      if (mounted && live.temperatures) {
        applySample(live.temperatures, live.cpu.load, live.gpu.load)
      }
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [recording, language])

  const handleSetupSensors = async (): Promise<void> => {
    setElevateMsg(
      tr(
        'Настройка встроенного драйвера PawnIO и службы датчиков (подтвердите UAC)...',
        'Setting up built-in PawnIO driver and sensor bridge (confirm UAC prompt)...'
      )
    )
    try {
      const res = await window.api.app.setupSensorsOneClick()
      if (res.status === 'ok') {
        setElevateMsg(
          tr(
            'Датчики настроены и запущены! Температуры CPU и вентиляторы обновятся через 1–2 секунды.',
            'Sensors configured and started! CPU core temperatures will update in 1–2 seconds.'
          )
        )
      } else if (res.status === 'not-found') {
        setElevateMsg(tr('Файлы сенсорного модуля не найдены в assets/lhm.', 'Sensor module files not found in assets/lhm.'))
      } else {
        setElevateMsg(tr('Настройка отменена пользователем.', 'Setup canceled by user.'))
      }
    } catch {
      setElevateMsg(tr('Не удалось настроить сенсорный модуль.', 'Failed to configure sensor module.'))
    }
  }

  const handleToggleCsv = async (): Promise<void> => {
    if (!recording) {
      csvRowsRef.current = []
      setCsvCount(0)
      setRecording(true)
      setElevateMsg(tr('Запись лога датчиков в реальном времени запущена...', 'Real-time sensor CSV logging started...'))
      return
    }

    setRecording(false)
    if (csvRowsRef.current.length === 0) {
      setElevateMsg(tr('Нет записанных строк для сохранения.', 'No recorded samples to save.'))
      return
    }
    const header = 'Timestamp;CPU_Temp_C;CPU_Load_%;CPU_Power_W;GPU_Temp_C;GPU_Load_%;Chipset_Temp_C'
    const csv = [header, ...csvRowsRef.current].join('\n')
    const res = await window.api.app.exportCsv(csv)
    setElevateMsg(
      res.success
        ? `${tr('CSV-лог сохранён:', 'CSV log saved:')} ${res.filePath}`
        : tr('Сохранение CSV отменено пользователем.', 'CSV export canceled by user.')
    )
  }

  const handleResetPeaks = (): void => {
    const current = temps?.cpu.current || 0
    setSessionMinMax({ min: current, max: current })
  }

  if (loading && !temps) {
    return <div className="loading">{tr('Опрос температурных датчиков...', 'Polling temperature sensors...')}</div>
  }

  const needsFullSetup = !temps?.lhmActive || !temps?.pawnIoInstalled
  const unitSuffix = temperatureUnit === 'fahrenheit' ? '°F' : '°C'
  const toChartTemp = (c: number | null): number | null =>
    c === null ? null : temperatureUnit === 'fahrenheit' ? Number((c * 1.8 + 32).toFixed(1)) : c
  const chartHistory = history.map((pt) => ({
    time: pt.time,
    cpu: toChartTemp(pt.cpu),
    gpu: toChartTemp(pt.gpu),
    chipset: toChartTemp(pt.chipset)
  }))

  return (
    <div className="fade-in flex-col gap-12">
      <div className="flex items-center justify-between">
        <h1 style={{ marginBottom: 0 }}>
          {tr('Температурные датчики и вентиляторы', 'Temperature Sensors & Fans')}
        </h1>
        <div className="flex items-center gap-8">
          <button
            type="button"
            className={`btn ${recording ? 'btn-danger' : ''}`}
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => void handleToggleCsv()}
            title={tr('Записать показания датчиков в CSV-файл', 'Record sensor readings to CSV')}
          >
            {recording ? <Square size={11} /> : <FileSpreadsheet size={12} />}
            {recording ? `${tr('Стоп и CSV', 'Stop & CSV')} (${csvCount})` : tr('Запись CSV', 'Record CSV')}
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={handleResetPeaks}
            title={tr('Сбросить минимальное и максимальное значения за сессию', 'Reset session min/max peaks')}
          >
            <RotateCcw size={12} />
            {tr('Сброс мин/макс', 'Reset Min/Max')}
          </button>
          <CopyBlockButton
            label={tr('Копировать датчики', 'Copy sensors')}
            getText={() => {
              if (!temps) return ''
              return [
                `CPU: ${formatTempValue(temps.cpu.current, temperatureUnit)} (${tr('мин', 'min')} ${formatTempValue(sessionMinMax.min, temperatureUnit)}, ${tr('макс', 'max')} ${formatTempValue(sessionMinMax.max, temperatureUnit)})`,
                temps.cpu.powerWatts ? `${tr('Мощность CPU', 'CPU Power')}: ${temps.cpu.powerWatts} ${tr('Вт', 'W')}` : '',
                `GPU: ${formatTempValue(temps.gpu.current, temperatureUnit)} (${temps.gpu.load ?? 0}% | ${temps.gpu.coreClock ?? 0} ${tr('МГц', 'MHz')})`,
                temps.chipset.current > 0
                  ? `${tr('Чипсет', 'Chipset')}: ${formatTempValue(temps.chipset.current, temperatureUnit)}`
                  : '',
                ...temps.disks.map((d) => `${tr('Диск', 'Drive')} ${d.name}: ${formatTempValue(d.temp, temperatureUnit)}`),
                ...temps.fans.map((f) => `${tr('Вентилятор', 'Fan')} ${f.name}: ${f.rpm} RPM`)
              ]
                .filter(Boolean)
                .join('\n')
            }}
          />
        </div>
      </div>

      {needsFullSetup && (
        <div className="temp-warning justify-between" style={{ flexWrap: 'wrap' }}>
          <div className="flex items-center gap-8" style={{ flex: 1, minWidth: 260 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>
              {!temps?.pawnIoInstalled
                ? tr(
                    'Сейчас отображается общая тепловая зона Windows. Для поядерных температур CPU и оборотов вентиляторов выполните 1-кратную настройку встроенного модуля датчиков.',
                    'Currently showing basic Windows thermal zone. Complete one-time built-in sensor setup for per-core CPU temps and fans.'
                  )
                : tr(
                    'Служба встроенных датчиков не запущена. Нажмите кнопку справа для автоматического запуска.',
                    'Built-in sensor service is not running. Click the button on the right to start it.'
                  )}
            </span>
          </div>
          <button type="button" className="btn btn-accent" onClick={() => void handleSetupSensors()}>
            <ShieldAlert size={14} />
            {tr('Настроить датчики (1 клик)', 'Setup Sensors (1-Click)')}
          </button>
        </div>
      )}

      {temps?.throttling && temps.throttling.length > 0 && (
        <div className="temp-warning" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          <AlertTriangle size={16} />
          <span>{tr('Обнаружен троттлинг / лимит:', 'Throttling / Limit detected:')} {temps.throttling.join(', ')}</span>
        </div>
      )}

      {elevateMsg && (
        <div className="label" style={{ color: 'var(--accent)' }}>
          {elevateMsg}
        </div>
      )}

      <div className="sensor-grid">
        <div className="sensor-card">
          <div className="sensor-name">{tr('Процессор (CPU)', 'Processor (CPU)')}</div>
          <div
            className={`sensor-value ${temps && temps.cpu.current > 0 ? getTempClass(temps.cpu.current) : ''
              }`}
          >
            {temps ? formatTempValue(temps.cpu.current, temperatureUnit) : 'N/A'}
          </div>
          {sessionMinMax.max > 0 && (
            <div className="label" style={{ fontSize: 10, marginTop: 2 }}>
              {tr('мин', 'min')} {formatTempValue(sessionMinMax.min, temperatureUnit)} / {tr('макс', 'max')}{' '}
              {formatTempValue(sessionMinMax.max, temperatureUnit)}
            </div>
          )}
        </div>

        <div className="sensor-card">
          <div className="sensor-name">{tr('Видеокарта (GPU)', 'Graphics (GPU)')}</div>
          <div
            className={`sensor-value ${temps && temps.gpu.current > 0 ? getTempClass(temps.gpu.current) : ''
              }`}
          >
            {temps ? formatTempValue(temps.gpu.current, temperatureUnit) : 'N/A'}
          </div>
          <div className="label" style={{ fontSize: 10, marginTop: 2 }}>
            {temps?.gpu.load !== undefined ? `${temps.gpu.load}%` : ''}
            {temps?.gpu.coreClock ? ` · ${temps.gpu.coreClock} ${tr('МГц', 'MHz')}` : ''}
            {temps?.gpu.powerWatts ? ` · ${temps.gpu.powerWatts} ${tr('Вт', 'W')}` : ''}
          </div>
        </div>

        {temps && temps.chipset.current > 0 && (
          <div className="sensor-card">
            <div className="sensor-name">{tr('Чипсет / Плата', 'Chipset / Board')}</div>
            <div className={`sensor-value ${getTempClass(temps.chipset.current)}`}>
              {formatTempValue(temps.chipset.current, temperatureUnit)}
            </div>
          </div>
        )}

        {temps?.cpu.powerWatts !== undefined && temps.cpu.powerWatts > 0 && (
          <div className="sensor-card">
            <div className="sensor-name">{tr('Мощность CPU', 'CPU Power')}</div>
            <div className="sensor-value" style={{ color: 'var(--accent)' }}>
              {temps.cpu.powerWatts} {tr('Вт', 'W')}
            </div>
            {temps.cpu.voltage ? (
              <div className="label" style={{ fontSize: 10, marginTop: 2 }}>
                {temps.cpu.voltage} {tr('В', 'V')}
              </div>
            ) : null}
          </div>
        )}

        {temps?.disks.map((disk, idx) => (
          <div key={idx} className="sensor-card">
            <div className="sensor-name" title={disk.name}>
              {disk.name}
            </div>
            <div className={`sensor-value ${getTempClass(disk.temp)}`}>
              {formatTempValue(disk.temp, temperatureUnit)}
            </div>
            {disk.remainingLife !== undefined && (
              <div className="label" style={{ fontSize: 10, marginTop: 2 }}>
                {tr('Ресурс', 'Health')}: {disk.remainingLife}%
              </div>
            )}
          </div>
        ))}

        {temps?.cpu.cores.map((coreTemp, idx) => (
          <div key={`core-${idx}`} className="sensor-card">
            <div className="sensor-name">CPU Core #{idx + 1}</div>
            <div className={`sensor-value ${getTempClass(coreTemp)}`}>
              {formatTempValue(coreTemp, temperatureUnit)}
            </div>
            {temps.cpu.coreClocks?.[idx] ? (
              <div className="label" style={{ fontSize: 10, marginTop: 2 }}>
                {temps.cpu.coreClocks[idx]} {tr('МГц', 'MHz')}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <section className="panel">
        <div className="panel-header">
          <span>{tr('Динамика температур в реальном времени', 'Real-Time Temperature History')}</span>
          <div className="flex items-center gap-8">
            <StatusBadge
              label={`PawnIO: ${temps?.pawnIoInstalled ? tr('установлен', 'installed') : tr('не установлен', 'not installed')}`}
              variant={temps?.pawnIoInstalled ? 'success' : 'warning'}
            />
            <span className="label">
              {tr('Последние', 'Last')} {history.length} {tr('замеров', 'samples')}
            </span>
          </div>
        </div>
        <div className="panel-body">
          <div className="temp-chart-container" style={{ border: 'none', padding: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartHistory} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid stroke="var(--border-light)" strokeDasharray="3 3" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <YAxis
                  domain={temperatureUnit === 'fahrenheit' ? [68, 225] : [20, 105]}
                  unit={unitSuffix}
                  tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-secondary)',
                    borderColor: 'var(--border-color)',
                    fontSize: 12
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="cpu"
                  name={`CPU (${unitSuffix})`}
                  stroke="#0078d4"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="gpu"
                  name={`GPU (${unitSuffix})`}
                  stroke="#16c60c"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                {(temps?.chipset.current || history.some((p) => p.chipset !== null)) ? (
                  <Line
                    type="monotone"
                    dataKey="chipset"
                    name={`${tr('Чипсет', 'Chipset')} (${unitSuffix})`}
                    stroke="#f7630c"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                    connectNulls
                  />
                ) : null}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <div className="overview-grid">
        <section className="panel">
          <div className="panel-header">
            <span>{tr('Вентиляторы', 'Fans')} ({temps?.fans.length ?? 0})</span>
          </div>
          <div className="panel-body no-pad">
            <DataTable
              columns={[
                { key: 'name', label: tr('Вентилятор / Канал', 'Fan / Channel') },
                { key: 'rpm', label: tr('Скорость (RPM)', 'Speed (RPM)'), render: (r) => `${r.rpm} ${tr('об/мин', 'RPM')}` }
              ]}
              data={temps?.fans ?? []}
              compact
              emptyText={
                temps?.lhmActive && temps?.pawnIoInstalled
                  ? tr(
                      'Аппаратные тахометры вентиляторов не обнаружены (контроллер ноутбука скрывает их от системы)',
                      'No hardware fan tachometers detected (laptop EC hides fan speeds from OS)'
                    )
                  : tr(
                      'Обороты вентиляторов станут доступны после включения датчиков (PawnIO + UAC)',
                      'Fan speeds become available after enabling sensors (PawnIO + UAC)'
                    )
              }
            />
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <span>{tr('Напряжения', 'Voltages')} ({temps?.voltages?.length ?? 0})</span>
          </div>
          <div className="panel-body no-pad">
            <DataTable
              columns={[
                { key: 'name', label: tr('Линия', 'Rail') },
                { key: 'value', label: tr('Напряжение', 'Voltage'), render: (r) => `${r.value} ${tr('В', 'V')}` }
              ]}
              data={temps?.voltages ?? []}
              compact
              emptyText={tr('Напряжения появятся при активных расширенных датчиках', 'Voltages appear when advanced sensors are active')}
            />
          </div>
        </section>
      </div>
    </div>
  )
}

export default TemperaturesPage
