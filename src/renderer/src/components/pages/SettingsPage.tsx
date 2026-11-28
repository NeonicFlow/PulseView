// Страница «Настройки» — автозагрузка, трей, частота опроса, тема, уведомления и экспорт
import React, { useEffect, useState } from 'react'
import { Download, FileText, FolderOpen, Layers, RotateCcw } from 'lucide-react'
import type { OverlaySettings } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { useSettings } from '../../hooks/useSettings'
import { Toggle } from '../common/Toggle'

const SettingsPage: React.FC = () => {
  const { settings, loading, updateSetting, resetSettings } = useSettings()
  const { setThemePreference, refreshThemeFromSettings } = useThemeContext()
  const [exportStatus, setExportStatus] = useState<string>('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [overlayVisible, setOverlayVisible] = useState(false)

  useEffect(() => {
    window.api.app
      .getOverlayState()
      .then(setOverlayVisible)
      .catch(() => {})
  }, [])

  const updateOverlay = <K extends keyof OverlaySettings>(key: K, val: OverlaySettings[K]): void => {
    void updateSetting('overlay', { ...settings.overlay, [key]: val })
  }

  if (loading) {
    return <div className="loading">Загрузка настроек...</div>
  }

  const handleExportJson = async (): Promise<void> => {
    setExportStatus('Формирование JSON-отчёта...')
    const res = await window.api.app.exportJson()
    setExportStatus(
      res.success ? `Отчёт сохранён: ${res.filePath}` : 'Экспорт отменён пользователем.'
    )
  }

  const handleExportPdf = async (): Promise<void> => {
    setExportStatus('Генерация PDF-отчёта...')
    const res = await window.api.app.exportPdf()
    setExportStatus(
      res.success ? `PDF сохранён: ${res.filePath}` : 'Экспорт PDF отменён пользователем.'
    )
  }

  const handleReset = async (): Promise<void> => {
    await resetSettings()
    await refreshThemeFromSettings()
    setConfirmReset(false)
    setExportStatus('Настройки сброшены к значениям по умолчанию.')
  }

  return (
    <div className="fade-in flex-col gap-12" style={{ maxWidth: 760 }}>
      <h1>Настройки</h1>

      {/* Общие */}
      <section className="panel settings-section">
        <div className="panel-header">Общие и поведение в трее</div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">Автозагрузка при старте Windows</div>
              <div className="settings-sublabel">
                Добавляет PulseView в параметры автозапуска текущего пользователя
              </div>
            </div>
            <Toggle
              checked={settings.autostart}
              onChange={(val) => void updateSetting('autostart', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Запуск свёрнутым в трей</div>
              <div className="settings-sublabel">
                Не открывать главное окно при автоматическом запуске
              </div>
            </div>
            <Toggle
              checked={settings.startMinimized}
              onChange={(val) => void updateSetting('startMinimized', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Иконка в системном трее</div>
              <div className="settings-sublabel">
                Отображать логотип либо живую цифру температуры / нагрузки CPU прямо в трее
              </div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['icon', 'Логотип'],
                  ['cpuTemp', 'Темп. CPU'],
                  ['cpuLoad', 'Загрузка CPU %']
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
              <div className="settings-label">Действие при закрытии окна</div>
              <div className="settings-sublabel">
                Сворачивать приложение в область уведомлений или завершать работу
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
                Свернуть в трей
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="closeToTray"
                  checked={!settings.closeToTray}
                  onChange={() => void updateSetting('closeToTray', false)}
                />
                Выход
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* Мониторинг и внешний вид */}
      <section className="panel settings-section">
        <div className="panel-header">Мониторинг и оформление</div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">Интервал опроса датчиков</div>
              <div className="settings-sublabel">Частота обновления графиков и трея</div>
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
                  {sec} сек
                </label>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Единицы температуры</div>
              <div className="settings-sublabel">Отображение показаний датчиков в °C или °F</div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['celsius', 'Цельсий (°C)'],
                  ['fahrenheit', 'Фаренгейт (°F)']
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
              <div className="settings-label">Тема интерфейса</div>
              <div className="settings-sublabel">Следовать настройке Windows 10/11 или выбрать вручную</div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['system', 'Системная'],
                  ['dark', 'Тёмная'],
                  ['light', 'Светлая']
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
          <span>Плавающий мини-оверлей</span>
          <button
            type="button"
            className={`btn ${overlayVisible ? 'btn-accent' : ''}`}
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => void window.api.app.toggleOverlay().then(setOverlayVisible)}
          >
            <Layers size={12} />
            {overlayVisible ? 'Скрыть оверлей' : 'Показать оверлей'}
          </button>
        </div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">Закрепить на экране (сквозные клики)</div>
              <div className="settings-sublabel">
                Фиксирует позицию оверлея и пропускает клики мыши сквозь него в игры/окна
              </div>
            </div>
            <Toggle
              checked={settings.overlay.locked}
              onChange={(val) => updateOverlay('locked', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Размер оверлея</div>
              <div className="settings-sublabel">Масштаб шрифта и панели оверлея</div>
            </div>
            <div className="radio-group">
              {(
                [
                  ['sm', 'Компактный (S)'],
                  ['md', 'Обычный (M)'],
                  ['lg', 'Крупный (L)']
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
              <div className="settings-label">Прозрачность фона</div>
              <div className="settings-sublabel">Текущая плотность: {settings.overlay.opacity}%</div>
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
              <div className="settings-label">Отображаемые метрики</div>
              <div className="settings-sublabel">Выберите показатели, которые видны в оверлее</div>
            </div>
            <div className="checkbox-grid">
              {(
                [
                  ['showCpu', 'CPU'],
                  ['showGpu', 'GPU'],
                  ['showRam', 'RAM'],
                  ['showFps', 'FPS'],
                  ['showNet', 'Сеть'],
                  ['showTime', 'Время']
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
              <div className="settings-label">Быстрая позиция на экране</div>
              <div className="settings-sublabel">Привязать оверлей к краю или углу монитора</div>
            </div>
            <div className="flex gap-4" style={{ flexWrap: 'wrap' }}>
              {(
                [
                  ['top-left', 'Верх-лево'],
                  ['top-center', 'Верх-центр'],
                  ['top-right', 'Верх-право'],
                  ['bottom-left', 'Низ-лево'],
                  ['bottom-right', 'Низ-право']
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
        <div className="panel-header">Оповещения о перегреве</div>
        <div className="panel-body">
          <div className="settings-row">
            <div>
              <div className="settings-label">Уведомлять при перегреве</div>
              <div className="settings-sublabel">Системное уведомление Windows при превышении порога</div>
            </div>
            <Toggle
              checked={settings.overheatNotifications}
              onChange={(val) => void updateSetting('overheatNotifications', val)}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Порог температуры (°C)</div>
              <div className="settings-sublabel">Диапазон допустимых значений: 40–115 °C</div>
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
        <div className="panel-header">Отчёты и обслуживание</div>
        <div className="panel-body flex-col gap-12">
          <div className="flex items-center justify-between">
            <div>
              <div className="settings-label">Экспорт полной сводки системы</div>
              <div className="settings-sublabel">Сохранить конфигурацию, датчики, USB и мониторы</div>
            </div>
            <div className="flex gap-8">
              <button type="button" className="btn" onClick={() => void handleExportJson()}>
                <Download size={14} />
                Экспорт JSON
              </button>
              <button type="button" className="btn btn-accent" onClick={() => void handleExportPdf()}>
                <FileText size={14} />
                Экспорт PDF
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
              <div className="settings-label">Папка конфигурации</div>
              <div className="settings-sublabel">Открыть файл настроек %APPDATA%\pulseview в Проводнике</div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => void window.api.app.openConfigDir()}
            >
              <FolderOpen size={14} />
              Открыть папку
            </button>
          </div>

          <div className="settings-divider" style={{ margin: '6px 0' }} />

          <div className="flex items-center justify-between">
            <div>
              <div className="settings-label">Сброс параметров</div>
              <div className="settings-sublabel">Вернуть все настройки к исходным значениям</div>
            </div>
            {confirmReset ? (
              <div className="flex gap-8">
                <button type="button" className="btn btn-danger" onClick={() => void handleReset()}>
                  Подтвердить сброс
                </button>
                <button type="button" className="btn" onClick={() => setConfirmReset(false)}>
                  Отмена
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={14} />
                Сбросить настройки
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

export default SettingsPage
