// Страница «USB» — счётчик подключённых USB-устройств, поиск, категории и массовое копирование списка
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Search, Usb } from 'lucide-react'
import type { UsbDevice } from '../../../../shared/types'
import { CopyBlockButton } from '../common/CopyBlockButton'
import { DataTable, type Column } from '../common/DataTable'
import { StatusBadge, type BadgeVariant } from '../common/StatusBadge'

type CategoryFilter = 'all' | 'storage' | 'hid' | 'audio' | 'other'

const CATEGORY_LABELS: Record<UsbDevice['category'], string> = {
  storage: 'Накопитель',
  hid: 'HID',
  audio: 'Аудио',
  video: 'Видео',
  hub: 'Хаб',
  bluetooth: 'Bluetooth',
  other: 'Прочее'
}

const CATEGORY_VARIANTS: Record<UsbDevice['category'], BadgeVariant> = {
  storage: 'accent',
  hid: 'info',
  audio: 'success',
  video: 'warning',
  hub: 'neutral',
  bluetooth: 'info',
  other: 'neutral'
}

const USBPage: React.FC = () => {
  const [devices, setDevices] = useState<UsbDevice[]>([])
  const [filter, setFilter] = useState<CategoryFilter>('all')
  const [search, setSearch] = useState('')
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set())
  const [lastEventMsg, setLastEventMsg] = useState<string>('')
  const [loading, setLoading] = useState(true)

  const loadUsb = useCallback(async () => {
    try {
      const list = await window.api.system.getUsb()
      setDevices(list)
    } catch (err) {
      console.error('Ошибка загрузки USB-устройств:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadUsb()

    const unsubscribe = window.api.system.onUsbEvent((evt) => {
      void loadUsb()

      if (evt.added.length > 0) {
        const addedSet = new Set(evt.added.map((d) => d.deviceId))
        setHighlightedIds(addedSet)
        setLastEventMsg(`Подключено: ${evt.added.map((d) => d.name).join(', ')}`)
        setTimeout(() => setHighlightedIds(new Set()), 4000)
      } else if (evt.removed.length > 0) {
        setLastEventMsg(`Отключено: ${evt.removed.map((d) => d.name).join(', ')}`)
      }
    })

    return () => unsubscribe()
  }, [loadUsb])

  const filteredDevices = useMemo(() => {
    const query = search.trim().toLowerCase()
    return devices.filter((d) => {
      const matchCategory =
        filter === 'all'
          ? true
          : filter === 'other'
            ? d.category === 'other' ||
              d.category === 'hub' ||
              d.category === 'video' ||
              d.category === 'bluetooth'
            : d.category === filter

      if (!matchCategory) return false
      if (!query) return true

      return (
        d.name.toLowerCase().includes(query) ||
        d.manufacturer.toLowerCase().includes(query) ||
        `${d.vid}:${d.pid}`.toLowerCase().includes(query)
      )
    })
  }, [devices, filter, search])

  const columns: Column<UsbDevice>[] = [
    { key: 'name', label: 'Устройство', sortable: true },
    { key: 'manufacturer', label: 'Производитель', sortable: true },
    {
      key: 'vid',
      label: 'VID:PID',
      render: (r) => <span className="nowrap">{r.vid}:{r.pid}</span>
    },
    {
      key: 'category',
      label: 'Категория',
      sortable: true,
      render: (r) => (
        <StatusBadge label={CATEGORY_LABELS[r.category]} variant={CATEGORY_VARIANTS[r.category]} />
      )
    },
    { key: 'speed', label: 'Скорость', sortable: true, render: (r) => <span className="nowrap">{r.speed}</span> },
    {
      key: 'status',
      label: 'Статус',
      render: (r) => (
        <StatusBadge label={r.status} variant={r.status === 'OK' ? 'success' : 'warning'} />
      )
    }
  ]

  if (loading) {
    return <div className="loading">Сканирование USB-шины...</div>
  }

  return (
    <div className="fade-in flex-col gap-12">
      <div className="usb-header justify-between">
        <div className="flex items-center gap-12">
          <h1 style={{ marginBottom: 0 }}>USB-устройства</h1>
          <StatusBadge label={`${devices.length} подключено`} variant="accent" />
        </div>

        <div className="flex items-center gap-8">
          <div className="search-input-wrap">
            <Search size={13} />
            <input
              type="text"
              className="input search-input"
              placeholder="Поиск по названию или VID:PID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <CopyBlockButton
            label="Копировать список"
            getText={() =>
              filteredDevices
                .map(
                  (d) =>
                    `${d.name} | ${d.manufacturer} | ${d.vid}:${d.pid} | ${CATEGORY_LABELS[d.category]} | ${d.speed}`
                )
                .join('\n')
            }
          />
          <button type="button" className="btn" onClick={() => void loadUsb()}>
            <Usb size={14} />
            Обновить
          </button>
        </div>
      </div>

      {lastEventMsg && (
        <div
          className="panel"
          style={{
            borderColor: 'var(--success)',
            padding: '6px 12px',
            fontSize: 12,
            color: 'var(--success)'
          }}
        >
          {lastEventMsg}
        </div>
      )}

      <div className="tabs">
        {(
          [
            ['all', `Все (${devices.length})`],
            ['storage', 'Накопители'],
            ['hid', 'HID (мыши/клав.)'],
            ['audio', 'Аудио'],
            ['other', 'Прочее']
          ] as Array<[CategoryFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`tab ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="panel">
        <div className="panel-body no-pad">
          <DataTable
            columns={columns}
            data={filteredDevices}
            rowKey={(r) => r.deviceId}
            rowClassName={(r) => (highlightedIds.has(r.deviceId) ? 'badge-success' : '')}
            emptyText="USB-устройства по заданному фильтру не найдены"
          />
        </div>
      </section>
    </div>
  )
}

export default USBPage
