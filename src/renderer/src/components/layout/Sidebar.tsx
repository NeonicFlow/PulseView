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

import { useThemeContext } from '../../contexts/ThemeContext'

const STORAGE_KEY = 'pulseview:sidebar-collapsed'

export const Sidebar: React.FC = () => {
  const { tr } = useThemeContext()
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [version, setVersion] = useState<string>('1.2.0')

  const navItems = [
    { to: '/', label: tr('Обзор', 'Overview'), shortcut: 'Ctrl+1', icon: LayoutDashboard, end: true },
    { to: '/hardware', label: tr('Комплектующие', 'Hardware'), shortcut: 'Ctrl+2', icon: Cpu },
    { to: '/temperatures', label: tr('Температуры', 'Temperatures'), shortcut: 'Ctrl+3', icon: Thermometer },
    { to: '/processes', label: tr('Процессы', 'Processes'), shortcut: 'Ctrl+4', icon: Activity },
    { to: '/usb', label: 'USB', shortcut: 'Ctrl+5', icon: Usb },
    { to: '/monitors', label: tr('Мониторы', 'Monitors'), shortcut: 'Ctrl+6', icon: Monitor },
    { to: '/settings', label: tr('Настройки', 'Settings'), shortcut: 'Ctrl+7', icon: Settings }
  ]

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
        title={collapsed ? tr('Развернуть меню', 'Expand sidebar') : tr('Свернуть меню', 'Collapse sidebar')}
      >
        <Menu size={16} />
      </button>

      <nav className="sidebar-nav">
        {navItems.map((item) => {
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
          data-tooltip={tr('О программе', 'About')}
          className={({ isActive }) => `sidebar-item ${isActive ? 'active' : ''}`}
        >
          <Info size={18} />
          <span className="sidebar-item-label">{tr('О программе', 'About')}</span>
        </NavLink>
        <div className="sidebar-version">v{version}</div>
      </div>
    </aside>
  )
}
