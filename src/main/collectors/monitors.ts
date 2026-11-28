// Точный сборщик информации о мониторах:
// 1. Объединяет WMI-классы строго по InstanceName (EDID, габариты, яркость, VideoOutputTechnology).
// 2. Сопоставляет каждый Electron Display с WMI-записью напрямую по EDID-имени (d.label)
//    и типу подключения (VideoOutputTechnology eDP/LVDS/Internal vs HDMI/DP), не опираясь на
//    нестабильные индексы или противоречивые координаты systeminformation.
import { screen } from 'electron'
import si from 'systeminformation'
import type { MonitorInfo } from '../../shared/types'
import { ensureArray, runPowerShellJson } from '../utils/powershell'

interface WmiMonitorIdRow {
  InstanceName?: string
  ManufacturerName?: number[]
  UserFriendlyName?: number[]
  SerialNumberID?: number[]
  YearOfManufacture?: number
}

interface WmiMonitorParamsRow {
  InstanceName?: string
  MaxHorizontalImageSize?: number
  MaxVerticalImageSize?: number
}

interface WmiMonitorBrightnessRow {
  InstanceName?: string
  CurrentBrightness?: number
}

interface WmiMonitorConnectionRow {
  InstanceName?: string
  VideoOutputTechnology?: number
}

interface CombinedMonitorWmi {
  id?: WmiMonitorIdRow[]
  params?: WmiMonitorParamsRow[]
  brightness?: WmiMonitorBrightnessRow[]
  connection?: WmiMonitorConnectionRow[]
}

interface MergedWmiMonitor {
  instanceKey: string
  manufacturer: string
  friendlyName: string
  panelCode: string
  serial: string
  yearOfManufacture: number
  diagonal: number
  brightness: number
  connection: string
  isInternal: boolean
}

let cachedMonitors: { data: MonitorInfo[]; ts: number } | null = null
let inflightMonitors: Promise<MonitorInfo[]> | null = null

export function invalidateMonitorsCache(): void {
  cachedMonitors = null
}

function decodeEdidChars(codes?: number[]): string {
  if (!Array.isArray(codes)) return ''
  return codes
    .filter((c) => c > 0)
    .map((c) => String.fromCharCode(c))
    .join('')
    .trim()
}

function normalizeInstanceKey(instanceName?: string | null): string {
  if (!instanceName) return ''
  return instanceName.trim().toLowerCase().replace(/_\d+$/, '')
}

function extractPanelCode(instanceName?: string): string {
  if (!instanceName) return ''
  const parts = instanceName.split('\\')
  return parts.length >= 2 ? parts[1].toUpperCase() : ''
}

function mapVideoTechnology(code?: number): { label: string; isInternal: boolean } {
  switch (code) {
    case 0:
      return { label: 'VGA', isInternal: false }
    case 4:
      return { label: 'DVI', isInternal: false }
    case 5:
      return { label: 'HDMI', isInternal: false }
    case 10:
      return { label: 'DisplayPort', isInternal: false }
    case 6:
      return { label: 'LVDS (Internal)', isInternal: true }
    case 11:
    case 2147483648: // 0x80000000 — встроенный интерфейс eDP/Internal
      return { label: 'Internal (eDP)', isInternal: true }
    default:
      return { label: '', isInternal: false }
  }
}

function cleanSerial(raw: string): string {
  if (!raw || /^0+$/.test(raw)) return 'N/A'
  return raw
}

/** Получить полный список подключённых мониторов с точным сопоставлением */
export async function getMonitors(force = false): Promise<MonitorInfo[]> {
  if (!force && cachedMonitors && Date.now() - cachedMonitors.ts < 30_000) {
    return cachedMonitors.data
  }
  if (inflightMonitors) return inflightMonitors

  inflightMonitors = (async () => {
    try {
      const displays = screen.getAllDisplays()
      const primaryId = screen.getPrimaryDisplay().id

      const wmiScript = `
        $out = [PSCustomObject]@{
          id = @(Get-CimInstance -Namespace 'root/wmi' -ClassName WmiMonitorID -ErrorAction SilentlyContinue | Select-Object InstanceName, ManufacturerName, UserFriendlyName, SerialNumberID, YearOfManufacture)
          params = @(Get-CimInstance -Namespace 'root/wmi' -ClassName WmiMonitorBasicDisplayParams -ErrorAction SilentlyContinue | Select-Object InstanceName, MaxHorizontalImageSize, MaxVerticalImageSize)
          brightness = @(Get-CimInstance -Namespace 'root/wmi' -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object InstanceName, CurrentBrightness)
          connection = @(Get-CimInstance -Namespace 'root/wmi' -ClassName WmiMonitorConnectionParams -ErrorAction SilentlyContinue | Select-Object InstanceName, VideoOutputTechnology)
        }
        $out | ConvertTo-Json -Depth 4
      `

      const [wmi, graphics] = await Promise.all([
        runPowerShellJson<CombinedMonitorWmi>(wmiScript, 5000),
        si.graphics().catch(() => null)
      ])

      // 1. Объединяем все WMI-таблицы строго по InstanceName
      const wmiMap = new Map<string, MergedWmiMonitor>()

      const ensureEntry = (rawInst?: string): MergedWmiMonitor | null => {
        const key = normalizeInstanceKey(rawInst)
        if (!key) return null
        let entry = wmiMap.get(key)
        if (!entry) {
          entry = {
            instanceKey: key,
            manufacturer: '',
            friendlyName: '',
            panelCode: extractPanelCode(rawInst),
            serial: 'N/A',
            yearOfManufacture: 0,
            diagonal: 0,
            brightness: -1,
            connection: '',
            isInternal: false
          }
          wmiMap.set(key, entry)
        }
        return entry
      }

      for (const row of ensureArray(wmi?.id)) {
        const entry = ensureEntry(row.InstanceName)
        if (!entry) continue
        entry.manufacturer = decodeEdidChars(row.ManufacturerName)
        entry.friendlyName = decodeEdidChars(row.UserFriendlyName)
        entry.serial = cleanSerial(decodeEdidChars(row.SerialNumberID))
        entry.yearOfManufacture = row.YearOfManufacture || 0
      }

      for (const row of ensureArray(wmi?.params)) {
        const entry = ensureEntry(row.InstanceName)
        if (!entry) continue
        const h = row.MaxHorizontalImageSize || 0
        const v = row.MaxVerticalImageSize || 0
        if (h > 0 && v > 0) {
          entry.diagonal = Number((Math.hypot(h, v) / 2.54).toFixed(1))
        }
      }

      for (const row of ensureArray(wmi?.brightness)) {
        const entry = ensureEntry(row.InstanceName)
        if (!entry) continue
        if (typeof row.CurrentBrightness === 'number') {
          entry.brightness = row.CurrentBrightness
          entry.isInternal = true
        }
      }

      for (const row of ensureArray(wmi?.connection)) {
        const entry = ensureEntry(row.InstanceName)
        if (!entry) continue
        const mapped = mapVideoTechnology(row.VideoOutputTechnology)
        if (mapped.label) {
          entry.connection = mapped.label
          if (mapped.isInternal) entry.isInternal = true
        }
      }

      // Подтягиваем недостающие данные (например sizeX/sizeY) из si.displays строго по displayId -> instanceKey
      const siByKey = new Map<string, (typeof graphics extends { displays: infer D } | null ? D : never)[number]>()
      for (const s of graphics?.displays || []) {
        const key = normalizeInstanceKey((s as { displayId?: string }).displayId)
        if (key) {
          siByKey.set(key, s)
          const w = wmiMap.get(key)
          if (w) {
            if (!w.connection && s.connection) w.connection = s.connection
            if (s.builtin) w.isInternal = true
            if (w.diagonal === 0 && s.sizeX && s.sizeY && s.sizeX > 0 && s.sizeY > 0) {
              w.diagonal = Number((Math.hypot(s.sizeX, s.sizeY) / 2.54).toFixed(1))
            }
          }
        }
      }

      const wmiList = Array.from(wmiMap.values())
      const usedKeys = new Set<string>()

      // 2. Сначала сопоставляем дисплеи, у которых совпало имя EDID (d.label === w.friendlyName),
      //    чтобы внешний монитор с названием (например "P27FBA-RX") гарантированно забрал свой EDID!
      const assignedWmi = new Map<number, MergedWmiMonitor>()

      for (const d of displays) {
        const label = (d.label || '').trim().toLowerCase()
        if (!label) continue
        const exact = wmiList.find(
          (w) =>
            !usedKeys.has(w.instanceKey) &&
            w.friendlyName &&
            (w.friendlyName.toLowerCase() === label || label.includes(w.friendlyName.toLowerCase()))
        )
        if (exact) {
          assignedWmi.set(d.id, exact)
          usedKeys.add(exact.instanceKey)
        }
      }

      // 3. Для оставшихся дисплеев подбираем WMI по совпадению internal vs external и свободности
      for (const d of displays) {
        if (assignedWmi.has(d.id)) continue
        const candidates = wmiList.filter((w) => !usedKeys.has(w.instanceKey))
        if (candidates.length === 0) continue

        // Если d.label пуст (типично для встроенной матрицы) — предпочитаем internal WMI
        const best =
          candidates.find((w) => w.isInternal === Boolean(d.internal)) ||
          candidates.find((w) => !w.friendlyName && w.isInternal) ||
          candidates[0]

        if (best) {
          assignedWmi.set(d.id, best)
          usedKeys.add(best.instanceKey)
        }
      }

      // 4. Формируем итоговый список мониторов (главный монитор ставим первым)
      const result: MonitorInfo[] = displays.map((d, idx) => {
        const isPrimary = d.id === primaryId
        const w = assignedWmi.get(d.id)
        const siMatch = w ? siByKey.get(w.instanceKey) : undefined

        const pixelWidth = Math.round(d.size.width * d.scaleFactor)
        const pixelHeight = Math.round(d.size.height * d.scaleFactor)

        let model = w?.friendlyName || d.label || ''
        if (!model) {
          if (w?.isInternal || d.internal) {
            model = w?.panelCode
              ? `Встроенный экран (${w.panelCode})`
              : 'Встроенный экран ноутбука'
          } else {
            model = w?.panelCode || siMatch?.model || `Дисплей ${idx + 1}`
          }
        }

        const manufacturer =
          w?.manufacturer ||
          (siMatch?.vendor && !siMatch.vendor.includes('Стандартные') ? siMatch.vendor : 'N/A')

        const connection =
          w?.connection ||
          siMatch?.connection ||
          (w?.isInternal || d.internal ? 'Internal (eDP)' : 'N/A')

        return {
          id: d.id,
          name: model,
          manufacturer,
          model,
          serial: w?.serial || 'N/A',
          width: pixelWidth || siMatch?.currentResX || siMatch?.resolutionX || 0,
          height: pixelHeight || siMatch?.currentResY || siMatch?.resolutionY || 0,
          refreshRate: d.displayFrequency || siMatch?.currentRefreshRate || 60,
          scaleFactor: d.scaleFactor || 1,
          bounds: {
            x: d.bounds.x,
            y: d.bounds.y,
            width: d.bounds.width,
            height: d.bounds.height
          },
          isPrimary,
          diagonal: w?.diagonal || 0,
          brightness: w ? w.brightness : -1,
          connection,
          yearOfManufacture: w?.yearOfManufacture || 0
        }
      })

      // Сортируем так, чтобы основной монитор всегда был #1
      result.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))

      cachedMonitors = { data: result, ts: Date.now() }
      return result
    } catch {
      return cachedMonitors?.data || []
    } finally {
      inflightMonitors = null
    }
  })()

  return inflightMonitors
}
