// Страница «О программе» — фирменный логотип, сведения о разработчике neonicflow и стек технологий
import React, { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { useThemeContext } from '../../contexts/ThemeContext'
import { StatusBadge } from '../common/StatusBadge'

const AboutPage: React.FC = () => {
  const { effectiveTheme } = useThemeContext()
  const [version, setVersion] = useState('1.0.0')

  useEffect(() => {
    window.api.app
      .getVersion()
      .then(setVersion)
      .catch(() => { })
  }, [])

  const chipBody = effectiveTheme === 'dark' ? '#3a3a3a' : '#2d2d2d'
  const chipStroke = effectiveTheme === 'dark' ? '#555555' : '#444444'
  const pulseColor = effectiveTheme === 'dark' ? '#4ca6e8' : '#0078d4'

  const handleOpenWebsite = (): void => {
    void window.api.app.openExternal('https://neonicflow.ru')
  }

  return (
    <div className="about-container fade-in">
      {/* Фирменный SVG-логотип PulseView (микрочип + линия пульса) */}
      <svg
        className="about-logo"
        width="108"
        height="108"
        viewBox="0 0 256 256"
        aria-label="PulseView Logo"
      >
        <g fill={chipStroke}>
          <rect x="68" y="20" width="12" height="20" rx="3" />
          <rect x="104" y="20" width="12" height="20" rx="3" />
          <rect x="140" y="20" width="12" height="20" rx="3" />
          <rect x="176" y="20" width="12" height="20" rx="3" />
          <rect x="68" y="216" width="12" height="20" rx="3" />
          <rect x="104" y="216" width="12" height="20" rx="3" />
          <rect x="140" y="216" width="12" height="20" rx="3" />
          <rect x="176" y="216" width="12" height="20" rx="3" />
          <rect x="20" y="68" width="20" height="12" rx="3" />
          <rect x="20" y="104" width="20" height="12" rx="3" />
          <rect x="20" y="140" width="20" height="12" rx="3" />
          <rect x="20" y="176" width="20" height="12" rx="3" />
          <rect x="216" y="68" width="20" height="12" rx="3" />
          <rect x="216" y="104" width="20" height="12" rx="3" />
          <rect x="216" y="140" width="20" height="12" rx="3" />
          <rect x="216" y="176" width="20" height="12" rx="3" />
        </g>
        <rect
          x="38"
          y="38"
          width="180"
          height="180"
          rx="18"
          fill={chipBody}
          stroke={chipStroke}
          strokeWidth="4"
        />
        <rect
          x="54"
          y="54"
          width="148"
          height="148"
          rx="10"
          fill="none"
          stroke="#464646"
          strokeWidth="1.5"
        />
        <path
          d="M 48 128 L 90 128 L 112 72 L 144 184 L 166 128 L 208 128"
          fill="none"
          stroke={pulseColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="about-title">PulseView</div>
      <div className="about-version">Версия {version} (Windows 10/11 x64)</div>
      <div className="about-slogan">«Точный пульс вашего железа — без лишнего шума»</div>
      <div className="about-desc">
        Системный монитор для Windows: телеметрия процессора, видеокарты, памяти, накопителей,
        температурных датчиков, USB-шины и конфигурации мониторов в реальном времени.
      </div>

      {/* Информация об авторе и сайт разработчика */}
      <div className="about-author-box">
        <div className="label">
          Разработчик: <strong style={{ color: 'var(--text-primary)' }}>neonicflow</strong>
        </div>
        <button
          type="button"
          className="about-link-btn"
          onClick={handleOpenWebsite}
          title="Открыть https://neonicflow.ru в браузере"
        >
          <span>neonicflow.ru</span>
          <ExternalLink size={13} />
        </button>
      </div>

      <div className="about-tech">
        <StatusBadge label="Electron 28" variant="info" />
        <StatusBadge label="React + TypeScript" variant="neutral" />
        <StatusBadge label="systeminformation + WMI" variant="neutral" />
        <StatusBadge label="LibreHardwareMonitor Bridge" variant="accent" />
      </div>

      <div className="about-copyright">
        © {new Date().getFullYear()} neonicflow · PulseView
      </div>
    </div>
  )
}

export default AboutPage
