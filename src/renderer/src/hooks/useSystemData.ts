// Хук получения системной информации и подписки на поток телеметрии в реальном времени
import { useCallback, useEffect, useState } from 'react'
import type { LiveData, OverviewData } from '../../../shared/types'

const MAX_HISTORY_POINTS = 60

export function useSystemData() {
  const [overview, setOverview] = useState<OverviewData | null>(null)
  const [liveData, setLiveData] = useState<LiveData | null>(null)
  const [cpuHistory, setCpuHistory] = useState<number[]>([])
  const [gpuHistory, setGpuHistory] = useState<number[]>([])
  const [memHistory, setMemHistory] = useState<number[]>([])
  const [netRxHistory, setNetRxHistory] = useState<number[]>([])
  const [netTxHistory, setNetTxHistory] = useState<number[]>([])
  const [loading, setLoading] = useState(true)

  const fetchOverview = useCallback(async () => {
    try {
      const data = await window.api.system.getOverview()
      setOverview(data)
    } catch (err) {
      console.error('Ошибка загрузки обзора системы:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchOverview()

    const unsubscribeLive = window.api.system.onLiveData((data) => {
      setLiveData(data)

      setCpuHistory((prev) => [...prev.slice(-(MAX_HISTORY_POINTS - 1)), data.cpu.load])
      setGpuHistory((prev) => [...prev.slice(-(MAX_HISTORY_POINTS - 1)), data.gpu.load])
      setMemHistory((prev) => [...prev.slice(-(MAX_HISTORY_POINTS - 1)), data.memory.usedPercent])
      setNetRxHistory((prev) => [
        ...prev.slice(-(MAX_HISTORY_POINTS - 1)),
        Number((data.network.rxSec / 1024).toFixed(1))
      ])
      setNetTxHistory((prev) => [
        ...prev.slice(-(MAX_HISTORY_POINTS - 1)),
        Number((data.network.txSec / 1024).toFixed(1))
      ])

      // Синхронизируем ключевые живые поля в overview без полного пересбора WMI
      setOverview((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          cpu: {
            ...prev.cpu,
            load: data.cpu.load,
            frequency: data.cpu.frequency || prev.cpu.frequency,
            temperature: data.cpu.temperature || prev.cpu.temperature
          },
          gpu: {
            ...prev.gpu,
            load: data.gpu.load ?? prev.gpu.load,
            temperature: data.gpu.temperature || prev.gpu.temperature,
            vramUsed: data.gpu.memoryUsed || prev.gpu.vramUsed
          },
          memory: {
            ...prev.memory,
            used: data.memory.used,
            total: data.memory.total,
            percent: data.memory.usedPercent
          }
        }
      })
    })

    // Обновляем счётчик USB при подключении/отключении устройств
    const unsubscribeUsb = window.api.system.onUsbEvent(() => {
      void fetchOverview()
    })

    return () => {
      unsubscribeLive()
      unsubscribeUsb()
    }
  }, [fetchOverview])

  return {
    overview,
    liveData,
    cpuHistory,
    gpuHistory,
    memHistory,
    netRxHistory,
    netTxHistory,
    loading,
    refreshOverview: fetchOverview
  }
}
