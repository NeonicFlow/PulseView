// Компактный настраиваемый плавающий оверлей поверх всех окон (FPS, CPU, GPU, RAM, Сеть, закрепление)
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Lock, X } from 'lucide-react'
import type { LiveData, OverlaySettings } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'

const DEFAULT_OV: OverlaySettings = {
  size: 'md',
  opacity: 90,
  locked: false,
  position: null,
  showCpu: true,
  showGpu: true,
  showRam: true,
  showFps: true,
  showNet: true,
  showTime: false
}

const OverlayPage: React.FC = () => {
  const { temperatureUnit, language, tr } = useThemeContext()
  const [live, setLive] = useState<LiveData | null>(null)
  const [ov, setOv] = useState<OverlaySettings>(DEFAULT_OV)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const lastSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 })
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString(language === 'en' ? 'en-US' : 'ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
  )

  useEffect(() => {
    document.body.style.background = 'transparent'
    window.api.settings
      .getAll()
      .then((s) => setOv(s.overlay))
      .catch(() => {})

    const unsubLive = window.api.system.onLiveData(setLive)
    const unsubOv = window.api.app.onOverlaySettingsChanged(setOv)
    const timer = setInterval(() => {
      setClock(
        new Date().toLocaleTimeString(language === 'en' ? 'en-US' : 'ru-RU', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        })
      )
    }, 10_000)

    return () => {
      document.body.style.background = ''
      unsubLive()
      unsubOv()
      clearInterval(timer)
    }
  }, [language])

  const formatNet = (bps: number): string => {
    const kb = tr('КБ/с', 'KB/s')
    const mb = tr('МБ/с', 'MB/s')
    if (!bps || bps <= 0) return `0 ${kb}`
    if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} ${mb}`
    return `${(bps / 1024).toFixed(0)} ${kb}`
  }

  const formatTemp = (c: number): string => {
    if (!c || c <= 0) return ''
    return temperatureUnit === 'fahrenheit' ? ` ${Math.round(c * 1.8 + 32)}°F` : ` ${Math.round(c)}°C`
  }

  const items: React.ReactNode[] = []

  if (ov.showCpu) {
    items.push(
      <span key="cpu">
        CPU <strong>{live ? `${live.cpu.load.toFixed(0)}%` : '—'}</strong>
        {live ? formatTemp(live.cpu.temperature) : ''}
      </span>
    )
  }
  if (ov.showGpu) {
    items.push(
      <span key="gpu">
        GPU <strong>{live ? `${live.gpu.load.toFixed(0)}%` : '—'}</strong>
        {live ? formatTemp(live.gpu.temperature) : ''}
      </span>
    )
  }
  if (ov.showRam) {
    items.push(
      <span key="ram">
        RAM <strong>{live ? `${live.memory.usedPercent.toFixed(0)}%` : '—'}</strong>
      </span>
    )
  }
  if (ov.showFps) {
    const fps = live?.fps ?? 0
    items.push(
      <span key="fps">
        FPS <strong style={{ color: fps > 0 ? '#16c60c' : undefined }}>{fps > 0 ? fps : '—'}</strong>
      </span>
    )
  }
  if (ov.showNet) {
    items.push(
      <span key="net">
        ↓ {live ? formatNet(live.network.rxSec) : '—'}
      </span>
    )
  }
  if (ov.showTime) {
    items.push(
      <span key="time">
        <strong>{clock}</strong>
      </span>
    )
  }

  const alpha = Math.max(0.3, Math.min(1, ov.opacity / 100))

  useLayoutEffect(() => {
    const el = pillRef.current
    if (!el) return

    const syncSize = (): void => {
      const rect = el.getBoundingClientRect()
      const w = Math.ceil(rect.width)
      const h = Math.ceil(rect.height)
      if (w > 0 && h > 0 && (w !== lastSizeRef.current.w || h !== lastSizeRef.current.h)) {
        lastSizeRef.current = { w, h }
        void window.api.app.resizeOverlay(w, h)
      }
    }

    syncSize()
    const observer = new ResizeObserver(syncSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ov, live, clock, language, temperatureUnit])

  const displayItems =
    items.length > 0 ? items : [<span key="brand">PulseView</span>]

  return (
    <div
      ref={pillRef}
      className={`overlay-pill size-${ov.size} ${ov.locked ? 'locked' : ''}`}
      style={{ backgroundColor: `rgba(22, 22, 24, ${alpha})` }}
    >
      <div className="overlay-drag mono">
        <span className="overlay-dot" />
        {displayItems.map((node, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="overlay-sep">|</span>}
            {node}
          </React.Fragment>
        ))}
      </div>

      {!ov.locked && (
        <div className="overlay-controls">
          <button
            type="button"
            className="overlay-action"
            onClick={() => void window.api.app.setOverlayLocked(true)}
            title={tr('Закрепить на экране (включить сквозные клики)', 'Lock on screen (enable click-through)')}
          >
            <Lock size={11} />
          </button>
          <button
            type="button"
            className="overlay-close"
            onClick={() => void window.api.app.toggleOverlay()}
            title={tr('Скрыть мини-оверлей', 'Hide mini overlay')}
          >
            <X size={12} />
          </button>
        </div>
      )}
    </div>
  )
}

export default OverlayPage
