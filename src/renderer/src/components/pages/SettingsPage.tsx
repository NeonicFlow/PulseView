// Страница «Настройки» — автозагрузка, трей, частота опроса, тема, уведомления и экспорт
import React, { useEffect, useState } from 'react'
import { Download, FileText, FolderOpen, Layers, RotateCcw } from 'lucide-react'
import type { OverlaySettings } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { useSettings } from '../../hooks/useSettings'
import { Toggle } from '../common/Toggle'

const SettingsPage: React.FC = () => {
  const { settings, loading, updateSetting, resetSettings, reloadSettings } = useSettings()
  const { setThemePreference, setLanguage, refreshThemeFromSettings, tr } = useThemeContext()
  const [exportStatus, setExportStatus] = useState<string>('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [overlayVisible, setOverlayVisible] = useState(false)

  useEffect(() => {
    window.api.app
      .getOverlayState()
      .then(setOverlayVisible)
      .catch(() => {})

    const unsubOvState = window.api.app.onOverlayStateChanged(setOverlayVisible)
    const unsubOvSettings = window.api.app.onOverlaySettingsChanged(() => {
      void reloadSettings()
    })
    return () => {
      unsubOvState()
      unsubOvSettings()
    }
  }, [reloadSettings])

  const updateOverlay = <K extends keyof OverlaySettings>(key: K, val: OverlaySettings[K]): void => {
    void updateSetting('overlay', { ...settings.overlay, [key]: val })
  }

  if (loading) {
    return <div className="loading">{tr('Загрузка настроек...', 'Loading settings...')}</div>
  }

  const handleExportJson = async (): Promise<void> => {
    setExportStatus(tr('Формирование JSON-отчёта...', 'Generating JSON report...'))
    const res = await window.api.app.exportJson()
    setExportStatus(
      res.success
        ? `${tr('Отчёт сохранён:', 'Report saved:')} ${res.filePath}`
        : tr('Экспорт отменён пользователем.', 'Export canceled by user.')
    )
  }

  const handleExportPdf = async (): Promise<void> => {
    setExportStatus(tr('Генерация PDF-отчёта...', 'Generating PDF report...'))
    const res = await window.api.app.exportPdf()
    setExportStatus(
      res.success
        ? `${tr('PDF сохранён:', 'PDF saved:')} ${res.filePath}`
        : tr('Экспорт PDF отменён пользователем.', 'PDF export canceled by user.')
    )
  }

  const handleReset = async (): Promise<void> => {
    await resetSettings()
    await refreshThemeFromSettings()
    setConfirmReset(false)
    setExportStatus(tr('Настройки сброшены к значениям по умолчанию.', 'Settings reset to defaults.'))
  }

  return (
    <div className="fade-in flex-col gap-12" style={{ maxWidth: 760 }}>
      <h1>{tr('Настройки', 'Settings')}</h1>

      {/* Общие */}
      <section className="panel settings-section">
        <div className="panel-header">{tr('Общие и поведение в трее', 'General & System Tray')}</div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Автозагрузка при старте Windows', 'Launch at Windows startup')}</div>
              <div className="settings-sublabel">
                {tr('Добавляет PulseView в параметры автозапуска текущего пользователя', 'Adds PulseView to current user startup apps')}
              </div>
            </div>
            <Toggle
              checked={settings.autostart}
              onChange={(val) => void updateSetting('autostart', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Запуск свёрнутым в трей', 'Start minimized to tray')}</div>
              <div className="settings-sublabel">
                {tr('Не открывать главное окно при автоматическом запуске', 'Keep main window hidden on launch')}
              </div>
            </div>
            <Toggle
              checked={settings.startMinimized}
              onChange={(val) => void updateSetting('startMinimized', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Иконка в системном трее', 'System tray icon')}</div>
              <div className="settings-sublabel">
                {tr('Отображать логотип либо живую цифру температуры / нагрузки CPU прямо в трее', 'Show app logo or live CPU temperature / load badge in tray')}
              </div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['icon', tr('Логотип', 'Logo')],
                  ['cpuTemp', tr('Темп. CPU', 'CPU Temp')],
                  ['cpuLoad', tr('Загрузка CPU %', 'CPU Load %')]
                ] as const
              ).map(([mode, label]) => (
                <label key={mode} className="radio-option">
                  <input
                    type="radio"
                    name="trayMode"
                    checked={settings.trayMode === mode}
                    onChange={() => void updateSetting('trayMode', mode)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Действие при закрытии окна', 'On window close')}</div>
              <div className="settings-sublabel">
                {tr('Сворачивать приложение в область уведомлений или завершать работу', 'Minimize to tray or exit completely')}
              </div>
            </div>
            <div className="radio-group">
              <label className="radio-option">
                <input
                  type="radio"
                  name="closeToTray"
                  checked={settings.closeToTray}
                  onChange={() => void updateSetting('closeToTray', true)}
                />
                {tr('Свернуть в трей', 'Minimize to tray')}
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="closeToTray"
                  checked={!settings.closeToTray}
                  onChange={() => void updateSetting('closeToTray', false)}
                />
                {tr('Выход', 'Quit')}
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* Мониторинг и внешний вид */}
      <section className="panel settings-section">
        <div className="panel-header">{tr('Мониторинг и оформление', 'Monitoring & Appearance')}</div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Язык интерфейса / Language', 'Interface Language')}</div>
              <div className="settings-sublabel">
                {tr('Выбор языка всех разделов, меню трея и отчётов', 'Select language for UI, tray menu, and reports')}
              </div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['ru', 'Русский'],
                  ['en', 'English']
                ] as const
              ).map(([lng, label]) => (
                <label key={lng} className="radio-option">
                  <input
                    type="radio"
                    name="language"
                    checked={(settings.language || 'ru') === lng}
                    onChange={() => {
                      void updateSetting('language', lng)
                      void setLanguage(lng)
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Интервал опроса датчиков', 'Sensor polling interval')}</div>
              <div className="settings-sublabel">{tr('Частота обновления графиков и трея', 'Chart and tray update rate')}</div>
            </div>
            <div className="radio-group">
              {([1, 2, 5] as const).map((sec) => (
                <label key={sec} className="radio-option">
                  <input
                    type="radio"
                    name="pollInterval"
                    checked={settings.pollInterval === sec}
                    onChange={() => void updateSetting('pollInterval', sec)}
                  />
                  {sec} {tr('сек', 'sec')}
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Единицы температуры', 'Temperature units')}</div>
              <div className="settings-sublabel">{tr('Отображение показаний датчиков в °C или °F', 'Display sensor readings in °C or °F')}</div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['celsius', tr('Цельсий (°C)', 'Celsius (°C)')],
                  ['fahrenheit', tr('Фаренгейт (°F)', 'Fahrenheit (°F)')]
                ] as const
              ).map(([unit, label]) => (
                <label key={unit} className="radio-option">
                  <input
                    type="radio"
                    name="temperatureUnit"
                    checked={settings.temperatureUnit === unit}
                    onChange={() => {
                      void updateSetting('temperatureUnit', unit).then(() =>
                        refreshThemeFromSettings()
                      )
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Тема интерфейса', 'UI Theme')}</div>
              <div className="settings-sublabel">{tr('Следовать настройке Windows 10/11 или выбрать вручную', 'Follow Windows 10/11 theme or choose manually')}</div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['system', tr('Системная', 'System')],
                  ['dark', tr('Тёмная', 'Dark')],
                  ['light', tr('Светлая', 'Light')]
                ] as const
              ).map(([val, label]) => (
                <label key={val} className="radio-option">
                  <input
                    type="radio"
                    name="theme"
                    checked={settings.theme === val}
                    onChange={() => {
                      void updateSetting('theme', val)
                      void setThemePreference(val)
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Плавающий оверлей */}
      <section className="panel settings-section">
        <div className="panel-header">
          <span>{tr('Плавающий мини-оверлей', 'Floating Mini Overlay')}</span>
          <button
            type="button"
            className={`btn ${overlayVisible ? 'btn-accent' : ''}`}
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => void window.api.app.toggleOverlay().then(setOverlayVisible)}
          >
            <Layers size={12} />
            {overlayVisible ? tr('Скрыть оверлей', 'Hide overlay') : tr('Показать оверлей', 'Show overlay')}
          </button>
        </div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Закрепить на экране (сквозные клики)', 'Lock on screen (click-through)')}</div>
              <div className="settings-sublabel">
                {tr(
                  'Фиксирует позицию оверлея и пропускает клики мыши сквозь него в игры/окна',
                  'Locks overlay position and passes mouse clicks through to apps and games'
                )}
              </div>
            </div>
            <Toggle
              checked={settings.overlay.locked}
              onChange={(val) => updateOverlay('locked', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Размер оверлея', 'Overlay size')}</div>
              <div className="settings-sublabel">{tr('Масштаб шрифта и панели оверлея', 'Overlay font and bar scale')}</div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['sm', tr('Компактный (S)', 'Small (S)')],
                  ['md', tr('Обычный (M)', 'Medium (M)')],
                  ['lg', tr('Крупный (L)', 'Large (L)')]
                ] as const
              ).map(([sz, label]) => (
                <label key={sz} className="radio-option">
                  <input
                    type="radio"
                    name="overlaySize"
                    checked={settings.overlay.size === sz}
                    onChange={() => updateOverlay('size', sz)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Прозрачность фона', 'Background opacity')}</div>
              <div className="settings-sublabel">
                {tr('Текущая плотность:', 'Current opacity:')} {settings.overlay.opacity}%
              </div>
            </div>
            <div className="flex items-center gap-8">
              <input
                type="range"
                min={30}
                max={100}
                step={5}
                value={settings.overlay.opacity}
                onChange={(e) => updateOverlay('opacity', Number(e.target.value))}
                style={{ width: 150, accentColor: 'var(--accent)' }}
              />
              <span className="mono label" style={{ minWidth: 38, textAlign: 'right' }}>
                {settings.overlay.opacity}%
              </span>
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Отображаемые метрики', 'Visible metrics')}</div>
              <div className="settings-sublabel">{tr('Выберите показатели, которые видны в оверлее', 'Choose stats displayed inside overlay')}</div>
            </div>
            <div className="checkbox-grid">
              {(
                [
                  ['showCpu', 'CPU'],
                  ['showGpu', 'GPU'],
                  ['showRam', 'RAM'],
                  ['showFps', 'FPS'],
                  ['showNet', tr('Сеть', 'Net')],
                  ['showTime', tr('Время', 'Time')]
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="radio-option">
                  <input
                    type="checkbox"
                    checked={settings.overlay[key]}
                    onChange={(e) => updateOverlay(key, e.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Быстрая позиция на экране', 'Quick screen position')}</div>
              <div className="settings-sublabel">{tr('Привязать оверлей к краю или углу монитора', 'Snap overlay to monitor edge or corner')}</div>
            </div>
            <div className="flex gap-4" style={{ flexWrap: 'wrap' }}>
              {(
                [
                  ['top-left', tr('Верх-лево', 'Top-Left')],
                  ['top-center', tr('Верх-центр', 'Top-Center')],
                  ['top-right', tr('Верх-право', 'Top-Right')],
                  ['bottom-left', tr('Низ-лево', 'Bottom-Left')],
                  ['bottom-right', tr('Низ-право', 'Bottom-Right')]
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  className="btn"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => void window.api.app.setOverlayPreset(preset)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Уведомления о перегреве */}
      <section className="panel settings-section">
        <div className="panel-header">{tr('Оповещения о перегреве', 'Overheat Alerts')}</div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Уведомлять при перегреве', 'Notify on overheat')}</div>
              <div className="settings-sublabel">{tr('Системное уведомление Windows при превышении порога', 'Windows toast alert when temperature exceeds threshold')}</div>
            </div>
            <Toggle
              checked={settings.overheatNotifications}
              onChange={(val) => void updateSetting('overheatNotifications', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">{tr('Порог температуры (°C)', 'Temperature threshold (°C)')}</div>
              <div className="settings-sublabel">{tr('Диапазон допустимых значений: 40–115 °C', 'Valid range: 40–115 °C')}</div>
            </div>
            <div className="flex items-center gap-8">
              <input
                type="number"
                className="input mono"
                style={{ width: 80 }}
                min={40}
                max={115}
                value={settings.overheatThreshold}
                onChange={(e) => {
                  const num = Number(e.target.value)
                  if (num >= 40 && num <= 115) {
                    void updateSetting('overheatThreshold', num)
                  }
                }}
              />
              <span className="label">°C</span>
            </div>
          </div>
        </div>
      </section>

      {/* Экспорт и сброс */}
      <section className="panel">
        <div className="panel-header">{tr('Отчёты и обслуживание', 'Reports & Maintenance')}</div>
        <div className="panel-body flex-col gap-12">
          <div className="flex items-center justify-between">
            <div>
              <div className="settings-label">{tr('Экспорт полной сводки системы', 'Export full system report')}</div>
              <div className="settings-sublabel">{tr('Сохранить конфигурацию, датчики, USB и мониторы', 'Save hardware config, sensors, USB, and displays')}</div>
            </div>
            <div className="flex gap-8">
              <button type="button" className="btn" onClick={() => void handleExportJson()}>
                <Download size={14} />
                {tr('Экспорт JSON', 'Export JSON')}
              </button>
              <button type="button" className="btn btn-accent" onClick={() => void handleExportPdf()}>
                <FileText size={14} />
                {tr('Экспорт PDF', 'Export PDF')}
              </button>
            </div>
          </div>

          {exportStatus && (
            <div className="label mono" style={{ color: 'var(--accent)' }}>
              {exportStatus}
            </div>
          )}

          <div className="settings-divider" style={{ margin: '6px 0' }} />

          <div className="flex items-center justify-between">
            <div>
              <div className="settings-label">{tr('Папка конфигурации', 'Configuration folder')}</div>
              <div className="settings-sublabel">
                {tr('Открыть файл настроек %APPDATA%\\pulseview в Проводнике', 'Open %APPDATA%\\pulseview settings in Explorer')}
              </div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => void window.api.app.openConfigDir()}
            >
              <FolderOpen size={14} />
              {tr('Открыть папку', 'Open folder')}
            </button>
          </div>

          <div className="settings-divider" style={{ margin: '6px 0' }} />

          <div className="flex items-center justify-between">
            <div>
              <div className="settings-label">{tr('Сброс параметров', 'Reset settings')}</div>
              <div className="settings-sublabel">{tr('Вернуть все настройки к исходным значениям', 'Restore all settings to defaults')}</div>
            </div>
            {confirmReset ? (
              <div className="flex gap-8">
                <button type="button" className="btn btn-danger" onClick={() => void handleReset()}>
                  {tr('Подтвердить сброс', 'Confirm reset')}
                </button>
                <button type="button" className="btn" onClick={() => setConfirmReset(false)}>
                  {tr('Отмена', 'Cancel')}
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={14} />
                {tr('Сбросить настройки', 'Reset settings')}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

export default SettingsPage
