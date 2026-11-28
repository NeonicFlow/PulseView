// Основной каркас окна: TitleBar сверху, Sidebar слева, рабочая область и строка статуса с управлением мониторингом
import React, { useEffect, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Outlet, useNavigate } from 'react-router-dom'
import type { LiveData } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { Sidebar } from './Sidebar'
import { TitleBar } from './TitleBar'

const Layout: React.FC = () => {
  const { tr } = useThemeContext()
  const navigate = useNavigate()
  const [live, setLive] = useState<LiveData | null>(null)
  const [monitoringEnabled, setMonitoringEnabled] = useState(true)

  useEffect(() => {
    window.api.monitoring
      .getState()
      .then(setMonitoringEnabled)
      .catch(() => {})

    const unsubNav = window.api.app.onNavigate((route) => {
      navigate(route)
    })
    const unsubLive = window.api.system.onLiveData((data) => {
      setLive(data)
    })
    const unsubState = window.api.monitoring.onStateChange((enabled) => {
      setMonitoringEnabled(enabled)
    })

    // Горячие клавиши: Ctrl+1..7 для разделов, Ctrl+P для паузы/возобновления
    const routes = ['/', '/hardware', '/temperatures', '/processes', '/usb', '/monitors', '/settings']
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return
      const idx = Number(e.key)
      if (idx >= 1 && idx <= routes.length) {
        e.preventDefault()
        navigate(routes[idx - 1])
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault()
        void window.api.monitoring
          .setEnabled(!monitoringEnabled)
          .then(setMonitoringEnabled)
          .catch(() => {})
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      unsubNav()
      unsubLive()
      unsubState()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [monitoringEnabled, navigate])

  const handleToggleMonitoring = async (): Promise<void> => {
    try {
      const next = await window.api.monitoring.setEnabled(!monitoringEnabled)
      setMonitoringEnabled(next)
    } catch {
      // ignore
    }
  }

  const formatNet = (bps: number): string => {
    const kb = tr('КБ/с', 'KB/s')
    const mb = tr('МБ/с', 'MB/s')
    if (!bps || bps <= 0) return `0 ${kb}`
    if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} ${mb}`
    return `${(bps / 1024).toFixed(0)} ${kb}`
  }

  return (
    <div className="app-layout">
      <TitleBar />
      <div className="app-body">
        <Sidebar />
        <main className="content-area">
          <Outlet />
        </main>
      </div>
      <footer className="statusbar">
        <div className="statusbar-group">
          <span className="statusbar-item">
            <span className={`statusbar-dot ${monitoringEnabled ? '' : 'paused'}`} />
            <span>
              {monitoringEnabled
                ? tr('Мониторинг активен', 'Monitoring active')
                : tr('Мониторинг на паузе', 'Monitoring paused')}
            </span>
          </span>
          <button
            type="button"
            className="statusbar-toggle-btn"
            onClick={() => void handleToggleMonitoring()}
            title={
              monitoringEnabled
                ? tr('Приостановить сбор данных', 'Pause telemetry polling')
                : tr('Возобновить сбор данных', 'Resume telemetry polling')
            }
          >
            {monitoringEnabled ? <Pause size={10} /> : <Play size={10} />}
            <span>{monitoringEnabled ? tr('Пауза', 'Pause') : tr('Включить', 'Resume')}</span>
          </button>
          {live?.temperatures?.lhmActive !== undefined && (
            <span className="statusbar-item label">
              {tr('Датчики:', 'Sensors:')} {live.temperatures.lhmActive ? 'LHM WMI' : 'Windows WMI'}
            </span>
          )}
        </div>
        <div className="statusbar-group mono">
          <span className="statusbar-item">
            CPU: {live ? `${live.cpu.load.toFixed(1)}%` : '—'}
            {live && live.cpu.temperature > 0 ? ` (${Math.round(live.cpu.temperature)}°C)` : ''}
          </span>
          <span className="statusbar-item">
            RAM: {live ? `${live.memory.usedPercent.toFixed(1)}%` : '—'}
          </span>
          <span className="statusbar-item">
            {tr('Сеть:', 'Net:')} ↓ {live ? formatNet(live.network.rxSec) : '—'} · ↑{' '}
            {live ? formatNet(live.network.txSec) : '—'}
          </span>
        </div>
      </footer>
    </div>
  )
}

export default Layout
