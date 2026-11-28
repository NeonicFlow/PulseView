// Универсальная плотная таблица данных с сортировкой и моноширинными значениями
import React, { useMemo, useState } from 'react'
import { useThemeContext } from '../../contexts/ThemeContext'

export interface Column<T> {
  key: string
  label: string
  width?: string | number
  align?: 'left' | 'center' | 'right'
  sortable?: boolean
  render?: (row: T, index: number) => React.ReactNode
}

interface DataTableProps<T> {
  columns: Column<T>[]
  data: T[]
  compact?: boolean
  emptyText?: string
  rowKey?: (row: T, index: number) => string
  rowClassName?: (row: T, index: number) => string
}

export function DataTable<T extends object>({
  columns,
  data,
  compact = false,
  emptyText,
  rowKey,
  rowClassName
}: DataTableProps<T>) {
  const { language, tr } = useThemeContext()
  const resolvedEmpty = emptyText ?? tr('Нет данных для отображения', 'No data to display')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortAsc, setSortAsc] = useState(true)

  const handleSort = (key: string, sortable?: boolean): void => {
    if (!sortable) return
    if (sortKey === key) {
      setSortAsc((prev) => !prev)
    } else {
      setSortKey(key)
      setSortAsc(true)
    }
  }

  const sortedData = useMemo(() => {
    if (!sortKey) return data
    return [...data].sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortKey]
      const bv = (b as unknown as Record<string, unknown>)[sortKey]
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av
      }
      return sortAsc
        ? String(av ?? '').localeCompare(String(bv ?? ''), language)
        : String(bv ?? '').localeCompare(String(av ?? ''), language)
    })
  }, [data, sortKey, sortAsc, language])

  if (data.length === 0) {
    return <div className="data-table-empty">{resolvedEmpty}</div>
  }

  return (
    <div className="data-table-wrap">
      <table className={`data-table ${compact ? 'compact' : ''}`}>
      <thead>
        <tr>
          {columns.map((col) => (
            <th
              key={col.key}
              style={{
                width: col.width,
                textAlign: col.align ?? 'left',
                cursor: col.sortable ? 'pointer' : 'default'
              }}
              onClick={() => handleSort(col.key, col.sortable)}
            >
              {col.label}
              {sortKey === col.key ? (sortAsc ? ' ▲' : ' ▼') : ''}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sortedData.map((row, idx) => (
          <tr
            key={rowKey ? rowKey(row, idx) : idx}
            className={rowClassName ? rowClassName(row, idx) : undefined}
          >
            {columns.map((col) => {
              const rawValue = (row as unknown as Record<string, unknown>)[col.key]
              return (
                <td
                  key={col.key}
                  style={{ textAlign: col.align ?? 'left' }}
                >
                  {col.render ? col.render(row, idx) : String(rawValue ?? 'N/A')}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
      </table>
    </div>
  )
}
