// Левая боковая панель навигации с поддержкой сворачивания
import React, { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  Activity,
  Cpu,
  Info,
  LayoutDashboard,
  Menu,
  Monitor,
  Settings,
  Thermometer,
  Usb
} from 'lucide-react'

const STORAGE_KEY = 'pulseview:sidebar-collapsed'

const NAV_ITEMS = [
  { to: '/', label: 'Обзор', shortcut: 'Ctrl+1', icon: LayoutDashboard, end: true },
  { to: '/hardware', label: 'Комплектующие', shortcut: 'Ctrl+2', icon: Cpu },
  { to: '/temperatures', label: 'Температуры', shortcut: 'Ctrl+3', icon: Thermometer },
  { to: '/processes', label: 'Процессы', shortcut: 'Ctrl+4', icon: Activity },
  { to: '/usb', label: 'USB', shortcut: 'Ctrl+5', icon: Usb },
  { to: '/monitors', label: 'Мониторы', shortcut: 'Ctrl+6', icon: Monitor },
  { to: '/settings', label: 'Настройки', shortcut: 'Ctrl+7', icon: Settings }
]

export const Sidebar: React.FC = () => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [version, setVersion] = useState<string>('1.0.0')

  useEffect(() => {
    window.api.app
      .getVersion()
      .then(setVersion)
      .catch(() => {})
  }, [])

  const toggleCollapsed = (): void => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(STORAGE_KEY, String(next))
      } catch {
        // Игнорируем ошибку localStorage
      }
      return next
    })
  }

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <button
        type="button"
        className="sidebar-toggle"
        onClick={toggleCollapsed}
        title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
      >
        <Menu size={16} />
      </button>

      <nav className="sidebar-nav">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-tooltip={`${item.label} (${item.shortcut})`}
              title={`${item.label} (${item.shortcut})`}
              className={({ isActive }) => `sidebar-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span className="sidebar-item-label">{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div className="sidebar-bottom">
        <NavLink
          to="/about"
          data-tooltip="О программе"
          className={({ isActive }) => `sidebar-item ${isActive ? 'active' : ''}`}
        >
          <Info size={18} />
          <span className="sidebar-item-label">О программе</span>
        </NavLink>
        <div className="sidebar-version">v{version}</div>
      </div>
    </aside>
  )
}
