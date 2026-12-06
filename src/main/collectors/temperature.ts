// Высокопроизводительный сборщик температурных датчиков, напряжений, частот и телеметрии GPU:
// 1. Встроенный мост PulseViewSensors.exe (127.0.0.1:47891, LibreHardwareMonitorLib + PawnIO)
// 2. Без-админный опрос NVIDIA GPU через nvidia-smi.exe (температура, нагрузка %, VRAM, частоты)
// 3. Резервные WMI-источники и проверка статуса драйвера PawnIO
import { execFile } from 'child_process'
import { existsSync } from 'fs'
import http from 'http'
import { promisify } from 'util'
import type { TemperatureData } from '../../shared/types'
import { runPowerShellJson, runPowerShellText } from '../utils/powershell'
import { getGpuInfo, getStorageInfo } from './system-info'

const execFileAsync = promisify(execFile)

export const SENSORS_BRIDGE_PORT = 47891

interface BridgePayload {
  pawnIoInstalled?: boolean
  fps?: number
  cpu?: {
    current?: number
    cores?: number[]
    coreClocks?: number[]
    powerWatts?: number
    voltage?: number
  }
  gpu?: {
    current?: number
    load?: number
    memoryUsed?: number
    memoryTotal?: number
    coreClock?: number
    memoryClock?: number
    powerWatts?: number
    fanPercent?: number
  }
  chipset?: { current?: number }
  disks?: Array<{
    name: string
    temp: number
    remainingLife?: number
    totalWrittenGb?: number
  }>
  fans?: Array<{ name: string; rpm: number }>
  voltages?: Array<{ name: string; value: number }>
  throttling?: string[]
}

interface CombinedWmiThermalResult {
  lhmActive?: boolean
  sensors?: Array<{
    Name?: string
    Value?: number
    Identifier?: string
    SensorType?: string
  }>
  acpiZones?: Array<{
    CurrentTemperature?: number
  }>
  perfZones?: Array<{
    Temperature?: number
  }>
  wmiFans?: Array<{
    Name?: string
    DesiredSpeed?: number
  }>
}

interface NvidiaSample {
  temp: number
  load: number
  memUsed: number
  memTotal: number
  coreClock: number
  memClock: number
  powerWatts: number
}

let cachedTemps: { data: TemperatureData; ts: number } | null = null
let inflightTemps: Promise<TemperatureData> | null = null
let lastBridgeActive = false
let lastWmiCheckTs = 0
let cachedWmiResult: CombinedWmiThermalResult | null = null
let nvidiaSmiMissing = false
let cachedNvidia: { data: NvidiaSample | null; ts: number } | null = null
let cachedPawnIoCheck: { installed: boolean; ts: number } | null = null

/** Проверить, установлен ли драйвер PawnIO в Windows (кэш 10 сек) */
export async function isPawnIoInstalled(force = false): Promise<boolean> {
  if (!force && cachedPawnIoCheck && Date.now() - cachedPawnIoCheck.ts < 10_000) {
    return cachedPawnIoCheck.installed
  }
  try {
    if (existsSync('C:\\Program Files\\PawnIO\\PawnIO.sys')) {
      cachedPawnIoCheck = { installed: true, ts: Date.now() }
      return true
    }
    const out = await runPowerShellText(
      `if (Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\PawnIO') { '1' } else { '0' }`,
      2500
    )
    const installed = out.trim() === '1'
    cachedPawnIoCheck = { installed, ts: Date.now() }
    return installed
  } catch {
    return false
  }
}

function queryLocalSensorsBridge(wantFps = false): Promise<BridgePayload | null> {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: SENSORS_BRIDGE_PORT,
        path: wantFps ? '/sensors?fps=1' : '/sensors',
        timeout: 700
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          resolve(null)
          return
        }
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          body += chunk
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(body) as BridgePayload)
          } catch {
            resolve(null)
          }
        })
      }
    )
    req.on('error', () => resolve(null))
    req.on('timeout', () => {
      req.destroy()
      resolve(null)
    })
  })
}

/** Быстрый опрос NVIDIA GPU без прав администратора через штатный nvidia-smi.exe */
export async function queryNvidiaSmi(): Promise<NvidiaSample | null> {
  if (nvidiaSmiMissing) return null
  if (cachedNvidia && Date.now() - cachedNvidia.ts < 1400) {
    return cachedNvidia.data
  }

  const candidates = [
    'C:\\Windows\\System32\\nvidia-smi.exe',
    'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe'
  ]
  const exe = candidates.find((p) => existsSync(p))
  if (!exe) {
    nvidiaSmiMissing = true
    return null
  }

  try {
    const { stdout } = await execFileAsync(
      exe,
      [
        '--query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total,clocks.gr,clocks.mem,power.draw',
        '--format=csv,noheader,nounits'
      ],
      { timeout: 1500, windowsHide: true }
    )
    const firstLine = stdout.trim().split(/\r?\n/)[0]
    if (!firstLine) return null
    const parts = firstLine.split(',').map((s) => {
      const n = Number(s.trim())
      return Number.isFinite(n) ? n : 0
    })
    if (parts.length < 4) return null

    const data: NvidiaSample = {
      temp: parts[0],
      load: parts[1],
      memUsed: parts[2],
      memTotal: parts[3],
      coreClock: parts[4] ?? 0,
      memClock: parts[5] ?? 0,
      powerWatts: parts[6] ?? 0
    }
    cachedNvidia = { data, ts: Date.now() }
    return data
  } catch {
    cachedNvidia = { data: null, ts: Date.now() }
    return null
  }
}

export async function isLhmRunning(): Promise<boolean> {
  const bridge = await queryLocalSensorsBridge()
  if (bridge) {
    lastBridgeActive = true
    return true
  }
  await getTemperatures()
  return lastBridgeActive
}

export async function getTemperatures(force = false, wantFps = false): Promise<TemperatureData> {
  if (!force && !wantFps && cachedTemps && Date.now() - cachedTemps.ts < 1300) {
    return cachedTemps.data
  }
  if (inflightTemps) return inflightTemps

  inflightTemps = (async (): Promise<TemperatureData> => {
    const result: TemperatureData = {
      cpu: { current: 0, max: 0, min: 0, cores: [], coreClocks: [], powerWatts: 0, voltage: 0 },
      gpu: {
        current: 0,
        load: 0,
        memoryUsed: 0,
        memoryTotal: 0,
        coreClock: 0,
        memoryClock: 0,
        powerWatts: 0,
        fanPercent: 0
      },
      disks: [],
      chipset: { current: 0 },
      fans: [],
      voltages: [],
      throttling: [],
      fps: 0,
      lhmActive: false,
      pawnIoInstalled: false
    }

    try {
      const [bridge, pawnIo] = await Promise.all([
        queryLocalSensorsBridge(wantFps),
        isPawnIoInstalled(force)
      ])
      result.pawnIoInstalled = pawnIo

      if (bridge) {
        lastBridgeActive = true
        result.lhmActive = true
        result.fps = bridge.fps ?? 0
        if (typeof bridge.pawnIoInstalled === 'boolean') {
          result.pawnIoInstalled = bridge.pawnIoInstalled
        }
        result.cpu.current = Number((bridge.cpu?.current ?? 0).toFixed(1))
        result.cpu.cores = bridge.cpu?.cores ?? []
        result.cpu.coreClocks = bridge.cpu?.coreClocks ?? []
        result.cpu.powerWatts = Number((bridge.cpu?.powerWatts ?? 0).toFixed(1))
        result.cpu.voltage = Number((bridge.cpu?.voltage ?? 0).toFixed(3))

        result.gpu.current = Number((bridge.gpu?.current ?? 0).toFixed(1))
        result.gpu.load = Number((bridge.gpu?.load ?? 0).toFixed(1))
        result.gpu.memoryUsed = bridge.gpu?.memoryUsed ?? 0
        result.gpu.memoryTotal = bridge.gpu?.memoryTotal ?? 0
        result.gpu.coreClock = bridge.gpu?.coreClock ?? 0
        result.gpu.memoryClock = bridge.gpu?.memoryClock ?? 0
        result.gpu.powerWatts = Number((bridge.gpu?.powerWatts ?? 0).toFixed(1))
        result.gpu.fanPercent = bridge.gpu?.fanPercent ?? 0

        result.chipset.current = Number((bridge.chipset?.current ?? 0).toFixed(1))
        result.disks = bridge.disks ?? []
        result.fans = bridge.fans ?? []
        result.voltages = bridge.voltages ?? []
        result.throttling = bridge.throttling ?? []
      }

      // Если мост не запущен (или PawnIO не стоит и CPU = 0) — читаем без-админные счётчики ThermalZone + nvidia-smi + диски
      if (!bridge || result.cpu.current === 0) {
        const [nv, wmi, gpu, disks] = await Promise.all([
          queryNvidiaSmi(),
          Date.now() - lastWmiCheckTs > 4_000
            ? runPowerShellJson<CombinedWmiThermalResult>(
                `
                $out = [PSCustomObject]@{ lhmActive = $false; sensors = @(); acpiZones = @(); perfZones = @(); wmiFans = @() }
                $lhm = Get-CimInstance -Namespace 'root/LibreHardwareMonitor' -ClassName Sensor -ErrorAction SilentlyContinue |
                       Where-Object { $_.SensorType -eq 'Temperature' -or $_.SensorType -eq 'Fan' } |
                       Select-Object Name, Value, Identifier, SensorType
                if ($lhm) {
                  $out.lhmActive = $true
                  $out.sensors = @($lhm)
                } else {
                  $out.perfZones = @(Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation -ErrorAction SilentlyContinue | Select-Object Temperature)
                  $out.acpiZones = @(Get-CimInstance -Namespace 'root/wmi' -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object CurrentTemperature)
                  $out.wmiFans = @(Get-CimInstance Win32_Fan -ErrorAction SilentlyContinue | Select-Object Name, DesiredSpeed)
                }
                $out | ConvertTo-Json -Depth 4
                `,
                4000
              ).then((r) => {
                lastWmiCheckTs = Date.now()
                cachedWmiResult = r
                return r
              })
            : Promise.resolve(cachedWmiResult),
          getGpuInfo().catch(() => null),
          getStorageInfo().catch(() => [])
        ])

        if (!bridge) {
          lastBridgeActive = Boolean(wmi?.lhmActive)
          result.lhmActive = lastBridgeActive
        }

        if (wmi?.sensors && wmi.sensors.length > 0 && !bridge) {
          const cpuCores: number[] = []
          for (const s of wmi.sensors) {
            const id = (s.Identifier || '').toLowerCase()
            const name = s.Name || 'Датчик'
            const val = typeof s.Value === 'number' ? Number(s.Value.toFixed(1)) : 0

            if (s.SensorType === 'Temperature' && val > 0 && val < 150) {
              if (id.includes('cpu')) {
                if (name.toLowerCase().includes('package') || name.toLowerCase().includes('tctl')) {
                  result.cpu.current = val
                } else if (name.toLowerCase().includes('core')) {
                  cpuCores.push(val)
                } else if (result.cpu.current === 0) {
                  result.cpu.current = val
                }
              } else if (id.includes('gpu')) {
                if (name.toLowerCase().includes('core') || result.gpu.current === 0) {
                  result.gpu.current = val
                }
              } else if (id.includes('nvme') || id.includes('hdd') || id.includes('ssd')) {
                result.disks.push({ name, temp: val })
              } else if (id.includes('lpc') || name.toLowerCase().includes('chipset')) {
                result.chipset.current = val
              }
            } else if (s.SensorType === 'Fan' && val >= 0) {
              result.fans.push({ name, rpm: Math.round(val) })
            }
          }
          if (cpuCores.length > 0) {
            result.cpu.cores = cpuCores
            if (result.cpu.current === 0) {
              result.cpu.current = Number(
                (cpuCores.reduce((a, b) => a + b, 0) / cpuCores.length).toFixed(1)
              )
            }
          }
        }

        // Без-админная тепловая зона Windows (ThermalZoneInformation: градусы Кельвина)
        if (result.cpu.current === 0 && wmi?.perfZones) {
          for (const pz of wmi.perfZones) {
            if (typeof pz.Temperature === 'number' && pz.Temperature > 273 && pz.Temperature < 410) {
              result.cpu.current = Number((pz.Temperature - 273.15).toFixed(1))
              break
            }
          }
        }

        if (result.cpu.current === 0 && wmi?.acpiZones) {
          for (const z of wmi.acpiZones) {
            if (typeof z.CurrentTemperature === 'number' && z.CurrentTemperature > 2000) {
              const celsius = Number(((z.CurrentTemperature - 2732) / 10).toFixed(1))
              if (celsius > 0 && celsius < 130) {
                result.cpu.current = celsius
                break
              }
            }
          }
        }

        if (nv) {
          if (result.gpu.current === 0) result.gpu.current = nv.temp
          if ((result.gpu.load ?? 0) === 0) result.gpu.load = nv.load
          if ((result.gpu.memoryUsed ?? 0) === 0) result.gpu.memoryUsed = nv.memUsed
          if ((result.gpu.memoryTotal ?? 0) === 0) result.gpu.memoryTotal = nv.memTotal
          if ((result.gpu.coreClock ?? 0) === 0) result.gpu.coreClock = nv.coreClock
          if ((result.gpu.memoryClock ?? 0) === 0) result.gpu.memoryClock = nv.memClock
          if ((result.gpu.powerWatts ?? 0) === 0) result.gpu.powerWatts = nv.powerWatts
        } else if (result.gpu.current === 0 && gpu && gpu.temperatureGpu > 0) {
          result.gpu.current = Number(gpu.temperatureGpu.toFixed(1))
        }

        if (result.fans.length === 0 && wmi?.wmiFans) {
          for (const f of wmi.wmiFans) {
            if (f.Name && typeof f.DesiredSpeed === 'number' && f.DesiredSpeed > 0) {
              result.fans.push({ name: f.Name, rpm: f.DesiredSpeed })
            }
          }
        }

        if (result.disks.length === 0 && disks.length > 0) {
          for (const d of disks) {
            if (d.temperature > 0) {
              result.disks.push({ name: d.model || d.name, temp: d.temperature })
            }
          }
        }
      }

      // Дополняем данные NVIDIA GPU через nvidia-smi, если LHM не отдал частоты/нагрузку
      if (result.gpu.current === 0 || (result.gpu.coreClock ?? 0) === 0 || (result.gpu.memoryTotal ?? 0) === 0) {
        const nv = await queryNvidiaSmi()
        if (nv) {
          if (result.gpu.current === 0) result.gpu.current = nv.temp
          if ((result.gpu.load ?? 0) === 0) result.gpu.load = nv.load
          if ((result.gpu.memoryUsed ?? 0) === 0) result.gpu.memoryUsed = nv.memUsed
          if ((result.gpu.memoryTotal ?? 0) === 0) result.gpu.memoryTotal = nv.memTotal
          if ((result.gpu.coreClock ?? 0) === 0) result.gpu.coreClock = nv.coreClock
          if ((result.gpu.memoryClock ?? 0) === 0) result.gpu.memoryClock = nv.memClock
          if ((result.gpu.powerWatts ?? 0) === 0) result.gpu.powerWatts = nv.powerWatts
        }
      }

      const allCpu = [result.cpu.current, ...result.cpu.cores].filter((t) => t > 0)
      if (allCpu.length > 0) {
        result.cpu.min = Math.min(...allCpu)
        result.cpu.max = Math.max(...allCpu)
      }

      cachedTemps = { data: result, ts: Date.now() }
      return result
    } catch {
      return cachedTemps?.data || result
    } finally {
      inflightTemps = null
    }
  })()

  return inflightTemps
}
