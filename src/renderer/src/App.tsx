import React from 'react'
import { HashRouter, Routes, Route } from 'react-router-dom'
import { ThemeProvider } from './contexts/ThemeContext'
import Layout from './components/layout/Layout'
import OverviewPage from './components/pages/OverviewPage'
import HardwarePage from './components/pages/HardwarePage'
import TemperaturesPage from './components/pages/TemperaturesPage'
import ProcessesPage from './components/pages/ProcessesPage'
import USBPage from './components/pages/USBPage'
import MonitorsPage from './components/pages/MonitorsPage'
import SettingsPage from './components/pages/SettingsPage'
import AboutPage from './components/pages/AboutPage'
import OverlayPage from './components/pages/OverlayPage'

/* Корневой компонент приложения */
const App: React.FC = () => {
  return (
    <ThemeProvider>
      <HashRouter>
        <Routes>
          <Route path="/overlay" element={<OverlayPage />} />
          <Route element={<Layout />}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/hardware" element={<HardwarePage />} />
            <Route path="/temperatures" element={<TemperaturesPage />} />
            <Route path="/processes" element={<ProcessesPage />} />
            <Route path="/usb" element={<USBPage />} />
            <Route path="/monitors" element={<MonitorsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/about" element={<AboutPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </ThemeProvider>
  )
}

export default App
