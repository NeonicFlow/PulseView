// Быстрый сборщик периферии: единый запрос в постоянный PowerShell-воркер + кэш 20 сек
import type { PeripheralsData } from '../../shared/types'
import { ensureArray, runPowerShellJson } from '../utils/powershell'

interface CombinedPeripheralsWmi {
  keyboards?: Array<{ Name?: string; Description?: string; Status?: string }>
  mice?: Array<{ Name?: string; Manufacturer?: string; Description?: string; Status?: string }>
  printers?: Array<{
    Name?: string
    PortName?: string
    DriverName?: string
    Default?: boolean
    PrinterStatus?: number
  }>
  audio?: Array<{ Name?: string; Manufacturer?: string; Status?: string }>
  bluetooth?: Array<{ FriendlyName?: string; Manufacturer?: string; Status?: string }>
}

let cachedPeripherals: { data: PeripheralsData; ts: number } | null = null
let inflightPeripherals: Promise<PeripheralsData> | null = null

function mapPrinterStatus(code?: number): string {
  switch (code) {
    case 3:
      return 'Готов'
    case 4:
      return 'Печать'
    case 5:
      return 'Прогрев'
    case 1:
    case 2:
      return 'Неизвестно'
    default:
      return 'Офлайн / Ошибка'
  }
}

/** Собрать информацию обо всех периферийных устройствах за 1 WMI-вызов */
export async function getPeripherals(force = false): Promise<PeripheralsData> {
  if (!force && cachedPeripherals && Date.now() - cachedPeripherals.ts < 20_000) {
    return cachedPeripherals.data
  }
  if (inflightPeripherals) return inflightPeripherals

  inflightPeripherals = (async (): Promise<PeripheralsData> => {
    try {
      const script = `
        $out = [PSCustomObject]@{
          keyboards = @(Get-CimInstance Win32_Keyboard -ErrorAction SilentlyContinue | Select-Object Name, Description, Status)
          mice = @(Get-CimInstance Win32_PointingDevice -ErrorAction SilentlyContinue | Select-Object Name, Manufacturer, Description, Status)
          printers = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Select-Object Name, PortName, DriverName, Default, PrinterStatus)
          audio = @(Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | Select-Object Name, Manufacturer, Status)
          bluetooth = @(Get-PnpDevice -Class Bluetooth -PresentOnly -ErrorAction SilentlyContinue | Select-Object FriendlyName, Manufacturer, Status)
        }
        $out | ConvertTo-Json -Depth 4
      `
      const wmi = await runPowerShellJson<CombinedPeripheralsWmi>(script, 6000)

      const data: PeripheralsData = {
        keyboards: ensureArray(wmi?.keyboards).map((k) => ({
          name: k.Name || 'Клавиатура',
          description: k.Description || 'HID Keyboard',
          manufacturer: 'Microsoft / OEM',
          status: k.Status || 'OK'
        })),
        mice: ensureArray(wmi?.mice).map((m) => ({
          name: m.Name || 'Указательное устройство',
          description: m.Description || 'HID Mouse',
          manufacturer: m.Manufacturer || 'Microsoft / OEM',
          status: m.Status || 'OK'
        })),
        printers: ensureArray(wmi?.printers).map((p) => ({
          name: p.Name || 'Принтер',
          port: p.PortName || 'N/A',
          driver: p.DriverName || 'N/A',
          isDefault: Boolean(p.Default),
          status: mapPrinterStatus(p.PrinterStatus)
        })),
        audio: ensureArray(wmi?.audio).map((a) => ({
          name: a.Name || 'Аудиоустройство',
          manufacturer: a.Manufacturer || 'N/A',
          status: a.Status || 'OK'
        })),
        bluetooth: ensureArray(wmi?.bluetooth).map((b) => ({
          name: b.FriendlyName || 'Bluetooth-устройство',
          description: 'Bluetooth',
          manufacturer: b.Manufacturer || 'N/A',
          status: b.Status || 'OK'
        }))
      }

      cachedPeripherals = { data, ts: Date.now() }
      return data
    } catch {
      return (
        cachedPeripherals?.data || {
          keyboards: [],
          mice: [],
          printers: [],
          audio: [],
          bluetooth: []
        }
      )
    } finally {
      inflightPeripherals = null
    }
  })()

  return inflightPeripherals
}
