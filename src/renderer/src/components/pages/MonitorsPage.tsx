// Страница «Мониторы» — точная визуальная схема multi-display конфигурации и копирование сводки
import React, { useEffect, useMemo, useState } from 'react'
import type { MonitorInfo } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { CopyBlockButton } from '../common/CopyBlockButton'
import { DataTable, type Column } from '../common/DataTable'
import { StatusBadge } from '../common/StatusBadge'

const MonitorsPage: React.FC = () => {
  const { tr } = useThemeContext()
  const [monitors, setMonitors] = useState<MonitorInfo[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    window.api.system
      .getMonitors()
      .then(setMonitors)
      .catch((err) => console.error('Ошибка загрузки мониторов:', err))
      .finally(() => setLoading(false))
  }, [])

  const layoutGeometry = useMemo(() => {
    if (monitors.length === 0) return { items: [], width: 0, height: 0 }

    const minX = Math.min(...monitors.map((m) => m.bounds.x))
    const minY = Math.min(...monitors.map((m) => m.bounds.y))
    const maxX = Math.max(...monitors.map((m) => m.bounds.x + m.bounds.width))
    const maxY = Math.max(...monitors.map((m) => m.bounds.y + m.bounds.height))

    const totalW = Math.max(1, maxX - minX)
    const totalH = Math.max(1, maxY - minY)

    const maxContainerW = 640
    const maxContainerH = 190
    const scale = Math.min(maxContainerW / totalW, maxContainerH / totalH, 0.16)

    return {
      width: Math.round(totalW * scale),
      height: Math.round(totalH * scale),
      items: monitors.map((m, idx) => ({
        monitor: m,
        index: idx + 1,
        left: Math.round((m.bounds.x - minX) * scale),
        top: Math.round((m.bounds.y - minY) * scale),
        width: Math.max(84, Math.round(m.bounds.width * scale)),
        height: Math.max(54, Math.round(m.bounds.height * scale))
      }))
    }
  }, [monitors])

  const localizeModel = (name: string): string =>
    name.startsWith('Встроенный экран') ? name.replace('Встроенный экран', tr('Встроенный экран', 'Built-in display')) : name

  const formatMonitorLine = (m: MonitorInfo, idx: number): string =>
    `#${idx + 1} ${localizeModel(m.model)} (${m.manufacturer}) — ${m.width}×${m.height} @ ${m.refreshRate} ${tr('Гц', 'Hz')}` +
    `${m.diagonal > 0 ? `, ${m.diagonal}"` : ''}, ${tr('масштаб', 'scale')} ${Math.round(m.scaleFactor * 100)}%, ` +
    `${tr('подключение', 'connection')}: ${m.connection}${m.serial !== 'N/A' ? `, S/N: ${m.serial}` : ''}` +
    `${m.isPrimary ? ` [${tr('Основной', 'Primary')}]` : ''}`

  const columns: Column<MonitorInfo>[] = [
    {
      key: 'model',
      label: tr('Модель', 'Model'),
      render: (r, idx) => (
        <div className="flex items-center gap-8 nowrap">
          <span>
            #{idx + 1} {localizeModel(r.model)}
          </span>
          {r.isPrimary && <StatusBadge label={tr('Основной', 'Primary')} variant="accent" />}
        </div>
      )
    },
    { key: 'manufacturer', label: tr('Вендор', 'Vendor') },
    {
      key: 'width',
      label: tr('Разрешение', 'Resolution'),
      render: (r) => <span className="nowrap">{r.width} × {r.height}</span>
    },
    {
      key: 'refreshRate',
      label: tr('Частота', 'Refresh'),
      render: (r) => <span className="nowrap">{r.refreshRate} {tr('Гц', 'Hz')}</span>
    },
    {
      key: 'diagonal',
      label: tr('Диаг.', 'Size'),
      render: (r) => <span className="nowrap">{r.diagonal > 0 ? `${r.diagonal}"` : 'N/A'}</span>
    },
    {
      key: 'scaleFactor',
      label: tr('Масшт.', 'Scale'),
      render: (r) => `${Math.round(r.scaleFactor * 100)}%`
    },
    {
      key: 'brightness',
      label: tr('Яркость', 'Bright.'),
      render: (r) => (r.brightness >= 0 ? `${r.brightness}%` : '—')
    },
    { key: 'serial', label: 'S/N', render: (r) => (r.serial !== 'N/A' ? r.serial : '—') },
    { key: 'connection', label: tr('Порт', 'Port'), render: (r) => <span className="nowrap">{r.connection}</span> }
  ]

  if (loading) {
    return <div className="loading">{tr('Чтение параметров дисплеев и EDID...', 'Reading display parameters & EDID...')}</div>
  }

  return (
    <div className="fade-in flex-col gap-12">
      <h1>{tr('Мониторы и конфигурация экранов', 'Displays & Screen Layout')} ({monitors.length})</h1>

      <section className="monitor-visual">
        <div
          className="monitor-visual-container"
          style={{ width: layoutGeometry.width, height: layoutGeometry.height }}
        >
          {layoutGeometry.items.map(({ monitor, index, left, top, width, height }) => (
            <div
              key={monitor.id}
              className={`monitor-rect ${monitor.isPrimary ? 'primary' : ''}`}
              style={{ left, top, width, height, padding: '4px 8px' }}
              title={formatMonitorLine(monitor, index - 1)}
            >
              <div className="flex items-center gap-6">
                <span className="monitor-rect-number">{index}</span>
                {monitor.isPrimary && <StatusBadge label={tr('Основной', 'Primary')} variant="accent" />}
              </div>
              <div
                className="truncate"
                style={{
                  maxWidth: '100%',
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--text-primary)'
                }}
              >
                {localizeModel(monitor.model)}
              </div>
              <div className="monitor-rect-info">
                {monitor.width}×{monitor.height} · {monitor.refreshRate} {tr('Гц', 'Hz')}
                {monitor.diagonal > 0 ? ` · ${monitor.diagonal}"` : ''}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <span>{tr('Детальные параметры дисплеев', 'Detailed Display Parameters')}</span>
          <CopyBlockButton
            label={tr('Копировать всё', 'Copy all')}
            getText={() => monitors.map((m, idx) => formatMonitorLine(m, idx)).join('\n')}
          />
        </div>
        <div className="panel-body no-pad">
          <DataTable columns={columns} data={monitors} />
        </div>
      </section>
    </div>
  )
}

export default MonitorsPage
