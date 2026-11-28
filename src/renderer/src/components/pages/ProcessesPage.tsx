// Страница «Процессы» — группировка процессов одного приложения с суммарной памятью и управлением
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, FolderOpen, Layers, RefreshCw, Search, XCircle } from 'lucide-react'
import type { ProcessItem } from '../../../../shared/types'
import { useThemeContext } from '../../contexts/ThemeContext'
import { CopyBlockButton } from '../common/CopyBlockButton'
import { StatusBadge } from '../common/StatusBadge'

interface ProcessGroup {
  name: string
  items: ProcessItem[]
  totalMemoryMb: number
  totalCpuSeconds: number
  totalThreads: number
}

const ProcessesPage: React.FC = () => {
  const { language, tr } = useThemeContext()
  const [processes, setProcesses] = useState<ProcessItem[]>([])
  const [search, setSearch] = useState('')
  const [grouped, setGrouped] = useState(true)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [sortBy, setSortBy] = useState<'memory' | 'cpu' | 'name'>('memory')
  const [statusMsg, setStatusMsg] = useState('')
  const [confirmKey, setConfirmKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchProcesses = useCallback(async () => {
    try {
      const list = await window.api.system.getProcesses()
      setProcesses(list)
    } catch (err) {
      console.error('Ошибка загрузки процессов:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchProcesses()
    const unsubscribe = window.api.system.onLiveData(() => {
      void fetchProcesses()
    })
    return () => unsubscribe()
  }, [fetchProcesses])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return processes
    return processes.filter(
      (p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q)
    )
  }, [processes, search])

  const groups = useMemo<ProcessGroup[]>(() => {
    const map = new Map<string, ProcessItem[]>()
    for (const p of filtered) {
      const key = p.name
      const arr = map.get(key)
      if (arr) arr.push(p)
      else map.set(key, [p])
    }

    const list: ProcessGroup[] = Array.from(map.entries()).map(([name, items]) => ({
      name,
      items: [...items].sort((a, b) => b.memoryMb - a.memoryMb),
      totalMemoryMb: Number(items.reduce((s, x) => s + x.memoryMb, 0).toFixed(1)),
      totalCpuSeconds: Number(items.reduce((s, x) => s + x.cpuSeconds, 0).toFixed(1)),
      totalThreads: items.reduce((s, x) => s + x.threads, 0)
    }))

    return list.sort((a, b) => {
      if (sortBy === 'cpu') return b.totalCpuSeconds - a.totalCpuSeconds
      if (sortBy === 'name') return a.name.localeCompare(b.name, language)
      return b.totalMemoryMb - a.totalMemoryMb
    })
  }, [filtered, sortBy, language])

  const flatSorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortBy === 'cpu') return b.cpuSeconds - a.cpuSeconds
      if (sortBy === 'name') return a.name.localeCompare(b.name, language)
      return b.memoryMb - a.memoryMb
    })
  }, [filtered, sortBy, language])

  const toggleExpand = (name: string): void => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const handleKillSingle = async (proc: ProcessItem): Promise<void> => {
    const ok = await window.api.system.killProcess(proc.pid)
    setConfirmKey(null)
    setStatusMsg(
      ok
        ? tr(`Процесс ${proc.name} (PID ${proc.pid}) завершён.`, `Process ${proc.name} (PID ${proc.pid}) terminated.`)
        : tr(
            `Не удалось завершить ${proc.name} (требуются права администратора).`,
            `Failed to terminate ${proc.name} (administrator privileges required).`
          )
    )
    if (ok) void fetchProcesses()
  }

  const handleKillGroup = async (group: ProcessGroup): Promise<void> => {
    let killed = 0
    for (const p of group.items) {
      if (await window.api.system.killProcess(p.pid)) killed += 1
    }
    setConfirmKey(null)
    setStatusMsg(
      tr(
        `Завершено процессов ${group.name}: ${killed} из ${group.items.length}.`,
        `Terminated ${group.name} processes: ${killed} of ${group.items.length}.`
      )
    )
    void fetchProcesses()
  }

  if (loading && processes.length === 0) {
    return <div className="loading">{tr('Сбор списка активных процессов...', 'Loading active processes...')}</div>
  }

  return (
    <div className="fade-in flex-col gap-12">
      <div className="flex items-center justify-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="flex items-center gap-8">
          <h1 style={{ marginBottom: 0 }}>{tr('Процессы', 'Processes')}</h1>
          <StatusBadge
            label={
              grouped
                ? `${groups.length} ${tr('приложений', 'apps')} (${filtered.length} ${tr('проц.', 'proc.')})`
                : `${filtered.length} ${tr('проц.', 'proc.')}`
            }
            variant="info"
          />
        </div>

        <div className="flex items-center gap-8">
          <div className="search-input-wrap">
            <Search size={13} />
            <input
              type="text"
              className="input search-input"
              placeholder={tr('Поиск по имени или PID...', 'Search by name or PID...')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <button
            type="button"
            className={`btn ${grouped ? 'btn-accent' : ''}`}
            onClick={() => setGrouped((g) => !g)}
            title={tr('Объединять процессы одного приложения', 'Group processes by application')}
          >
            <Layers size={13} />
            {tr('Группировка', 'Group by app')}
          </button>

          <CopyBlockButton
            label={tr('Копировать список', 'Copy list')}
            getText={() =>
              grouped
                ? groups
                  .map(
                    (g) =>
                      `${g.name} (${g.items.length}) | ${g.totalMemoryMb} ${tr('МБ', 'MB')} | CPU ${g.totalCpuSeconds}${tr('с', 's')} | ${g.totalThreads} ${tr('потоков', 'threads')}`
                  )
                  .join('\n')
                : flatSorted
                  .map(
                    (p) =>
                      `${p.name} (PID ${p.pid}) | ${p.memoryMb} ${tr('МБ', 'MB')} | CPU ${p.cpuSeconds}${tr('с', 's')} | ${p.threads} ${tr('потоков', 'threads')}`
                  )
                  .join('\n')
            }
          />

          <button type="button" className="btn" onClick={() => void fetchProcesses()}>
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="label" style={{ color: 'var(--accent)' }}>
          {statusMsg}
        </div>
      )}

      <section className="panel">
        <div className="panel-body no-pad">
          <table className="data-table compact">
            <thead>
              <tr>
                <th style={{ cursor: 'pointer' }} onClick={() => setSortBy('name')}>
                  {tr('Приложение / Процесс', 'Application / Process')} {sortBy === 'name' ? '▼' : ''}
                </th>
                <th>PID</th>
                <th style={{ cursor: 'pointer' }} onClick={() => setSortBy('memory')}>
                  {tr('Память (RAM)', 'Memory (RAM)')} {sortBy === 'memory' ? '▼' : ''}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => setSortBy('cpu')}>
                  {tr('CPU время', 'CPU Time')} {sortBy === 'cpu' ? '▼' : ''}
                </th>
                <th>{tr('Потоки', 'Threads')}</th>
                <th className="text-right">{tr('Действия', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {grouped
                ? groups.map((g) => {
                  const isMulti = g.items.length > 1
                  const isOpen = expanded.has(g.name)
                  const firstPath = g.items.find((x) => x.path)?.path || ''
                  const rowConfirmKey = `group:${g.name}`

                  return (
                    <React.Fragment key={g.name}>
                      <tr
                        style={{ cursor: isMulti ? 'pointer' : 'default' }}
                        onClick={() => {
                          if (isMulti) toggleExpand(g.name)
                        }}
                      >
                        <td>
                          <div className="flex items-center gap-6">
                            {isMulti ? (
                              isOpen ? (
                                <ChevronDown size={13} />
                              ) : (
                                <ChevronRight size={13} />
                              )
                            ) : (
                              <span style={{ width: 13 }} />
                            )}
                            <span style={{ fontWeight: isMulti ? 600 : 400 }}>{g.name}</span>
                            {isMulti && <StatusBadge label={String(g.items.length)} variant="neutral" />}
                          </div>
                        </td>
                        <td>{isMulti ? tr('группа', 'group') : g.items[0].pid}</td>
                        <td className="nowrap">{g.totalMemoryMb.toFixed(1)} {tr('МБ', 'MB')}</td>
                        <td className="nowrap">{g.totalCpuSeconds.toFixed(1)} {tr('с', 's')}</td>
                        <td>{g.totalThreads}</td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-4" style={{ justifyContent: 'flex-end' }}>
                            {firstPath && (
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '1px 6px', fontSize: 11 }}
                                title={`${tr('Открыть папку:', 'Open location:')} ${firstPath}`}
                                onClick={() => void window.api.system.openProcessLocation(firstPath)}
                              >
                                <FolderOpen size={11} />
                              </button>
                            )}
                            {confirmKey === rowConfirmKey ? (
                              <button
                                type="button"
                                className="btn btn-danger"
                                style={{ padding: '1px 6px', fontSize: 11 }}
                                onClick={() =>
                                  void (isMulti ? handleKillGroup(g) : handleKillSingle(g.items[0]))
                                }
                              >
                                {isMulti
                                  ? `${tr('Завершить все', 'Kill all')} (${g.items.length})`
                                  : tr('Подтвердить', 'Confirm')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '1px 6px', fontSize: 11, color: 'var(--danger)' }}
                                title={
                                  isMulti
                                    ? tr('Завершить все процессы группы', 'End all processes in group')
                                    : tr('Завершить процесс', 'End process')
                                }
                                onClick={() => setConfirmKey(rowConfirmKey)}
                              >
                                <XCircle size={11} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {isMulti &&
                        isOpen &&
                        g.items.map((p) => {
                          const subKey = `pid:${p.pid}`
                          return (
                            <tr key={p.pid} className="process-child-row">
                              <td style={{ paddingLeft: 28, color: 'var(--text-secondary)' }}>
                                └ {p.name}
                              </td>
                              <td>{p.pid}</td>
                              <td className="nowrap">{p.memoryMb.toFixed(1)} {tr('МБ', 'MB')}</td>
                              <td className="nowrap">{p.cpuSeconds.toFixed(1)} {tr('с', 's')}</td>
                              <td>{p.threads}</td>
                              <td className="text-right">
                                {confirmKey === subKey ? (
                                  <button
                                    type="button"
                                    className="btn btn-danger"
                                    style={{ padding: '1px 6px', fontSize: 11 }}
                                    onClick={() => void handleKillSingle(p)}
                                  >
                                    {tr('Подтвердить', 'Confirm')}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn"
                                    style={{ padding: '1px 6px', fontSize: 11, color: 'var(--danger)' }}
                                    onClick={() => setConfirmKey(subKey)}
                                  >
                                    <XCircle size={11} />
                                  </button>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                    </React.Fragment>
                  )
                })
                : flatSorted.map((p) => {
                  const key = `pid:${p.pid}`
                  return (
                    <tr key={p.pid}>
                      <td>{p.name}</td>
                      <td>{p.pid}</td>
                      <td className="nowrap">{p.memoryMb.toFixed(1)} {tr('МБ', 'MB')}</td>
                      <td className="nowrap">{p.cpuSeconds.toFixed(1)} {tr('с', 's')}</td>
                      <td>{p.threads}</td>
                      <td className="text-right">
                        <div className="flex items-center gap-4" style={{ justifyContent: 'flex-end' }}>
                          {p.path && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '1px 6px', fontSize: 11 }}
                              onClick={() => void window.api.system.openProcessLocation(p.path)}
                            >
                              <FolderOpen size={11} />
                            </button>
                          )}
                          {confirmKey === key ? (
                            <button
                              type="button"
                              className="btn btn-danger"
                              style={{ padding: '1px 6px', fontSize: 11 }}
                              onClick={() => void handleKillSingle(p)}
                            >
                              {tr('Подтвердить', 'Confirm')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '1px 6px', fontSize: 11, color: 'var(--danger)' }}
                              onClick={() => setConfirmKey(key)}
                            >
                              <XCircle size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export default ProcessesPage
