// Быстрый сборщик периферии: единый запрос в постоянный PowerShell-воркер + кэш 20 сек
import type { PeripheralsData } from '../../shared/types'
import { ensureArray, runPowerShellJson } from '../utils/powershell'

interface CombinedPeripheralsWmi {
  keyboards?: Array<{ Name?: string; Description?: string; PNPDeviceID?: string; Status?: string }>
  mice?: Array<{
    Name?: string
    Manufacturer?: string
    Description?: string
    PNPDeviceID?: string
    Status?: string
  }>
  printers?: Array<{
    Name?: string
    PortName?: string
    DriverName?: string
    Default?: boolean
    PrinterStatus?: number
  }>
  audio?: Array<{ Name?: string; Manufacturer?: string; Status?: string }>
  bluetooth?: Array<{ FriendlyName?: string; Manufacturer?: string; Status?: string }>
  usbNames?: Record<string, string>
}

let cachedPeripherals: { data: PeripheralsData; ts: number } | null = null
let inflightPeripherals: Promise<PeripheralsData> | null = null

function cleanKeyboardName(raw: string): string {
  const cleaned = raw
    .replace(/\(\s*\d+\s*(?:или|or|\/|-)?\s*\d*\s*(?:клавиш\w*|keys?)\s*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || 'Клавиатура'
}

function extractVidPid(pnpId?: string): string | null {
  if (!pnpId) return null
  const m = pnpId.match(/VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i)
  return m ? `${m[1].toUpperCase()}:${m[2].toUpperCase()}` : null
}

function isGenericPeripheralName(name: string): boolean {
  const lower = name.trim().toLowerCase()
  return (
    !lower ||
    lower === 'usb-устройство ввода' ||
    lower === 'usb input device' ||
    lower === 'составное usb устройство' ||
    lower === 'usb composite device' ||
    lower.startsWith('расширенная клавиатура') ||
    lower.startsWith('enhanced') ||
    lower.startsWith('hid keyboard') ||
    lower.startsWith('клавиатура hid') ||
    lower.startsWith('hid-совместимая') ||
    lower.startsWith('hid-compliant')
  )
}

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
        $usbMap = @{}
        $usbDevs = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object {
          $_.Status -eq 'OK' -and $_.InstanceId -match '^USB\\\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}'
        })
        if ($usbDevs.Count -gt 0) {
          $busProps = @($usbDevs | Get-PnpDeviceProperty -KeyName 'DEVPKEY_Device_BusReportedDeviceDesc' -ErrorAction SilentlyContinue)
          foreach ($p in $busProps) {
            if ($p.Data -and $p.InstanceId -match 'VID_([0-9A-F]{4})&PID_([0-9A-F]{4})') {
              $vp = ($Matches[1].ToUpperInvariant() + ':' + $Matches[2].ToUpperInvariant())
              if (-not $usbMap.ContainsKey($vp)) {
                $usbMap[$vp] = ([string]$p.Data).Trim()
              }
            }
          }
        }
        $out = [PSCustomObject]@{
          keyboards = @(Get-CimInstance Win32_Keyboard -ErrorAction SilentlyContinue | Select-Object Name, Description, PNPDeviceID, Status)
          mice = @(Get-CimInstance Win32_PointingDevice -ErrorAction SilentlyContinue | Select-Object Name, Manufacturer, Description, PNPDeviceID, Status)
          printers = @(Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Select-Object Name, PortName, DriverName, Default, PrinterStatus)
          audio = @(Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | Select-Object Name, Manufacturer, Status)
          bluetooth = @(Get-PnpDevice -Class Bluetooth -PresentOnly -ErrorAction SilentlyContinue | Select-Object FriendlyName, Manufacturer, Status)
          usbNames = $usbMap
        }
        $out | ConvertTo-Json -Depth 4
      `
      const wmi = await runPowerShellJson<CombinedPeripheralsWmi>(script, 7000)
      const usbNames = wmi?.usbNames || {}

      const seenKeyboards = new Set<string>()
      const keyboards = ensureArray(wmi?.keyboards)
        .filter((k) => !k.Status || k.Status === 'OK')
        .map((k) => {
          const vp = extractVidPid(k.PNPDeviceID)
          const rawName = cleanKeyboardName(k.Name || 'Клавиатура')
          const resolvedName =
            vp && usbNames[vp] && isGenericPeripheralName(rawName) ? cleanKeyboardName(usbNames[vp]) : rawName
          const desc = cleanKeyboardName(k.Description || 'HID Keyboard')
          return {
            dedupKey: vp || `${resolvedName.toLowerCase()}|${desc.toLowerCase()}`,
            item: {
              name: resolvedName,
              description: desc,
              manufacturer: 'Microsoft / OEM',
              status: k.Status || 'OK'
            }
          }
        })
        .filter(({ dedupKey }) => {
          if (seenKeyboards.has(dedupKey)) return false
          seenKeyboards.add(dedupKey)
          return true
        })
        .map(({ item }) => item)

      const seenMice = new Set<string>()
      const mice = ensureArray(wmi?.mice)
        .filter((m) => !m.Status || m.Status === 'OK')
        .map((m) => {
          const vp = extractVidPid(m.PNPDeviceID)
          const rawName = (m.Name || 'Указательное устройство').trim()
          const resolvedName = vp && usbNames[vp] && isGenericPeripheralName(rawName) ? usbNames[vp] : rawName
          const desc = (m.Description || 'HID Mouse').trim()
          return {
            dedupKey: vp || `${resolvedName.toLowerCase()}|${desc.toLowerCase()}`,
            item: {
              name: resolvedName,
              description: desc,
              manufacturer: m.Manufacturer || 'Microsoft / OEM',
              status: m.Status || 'OK'
            }
          }
        })
        .filter(({ dedupKey }) => {
          if (seenMice.has(dedupKey)) return false
          seenMice.add(dedupKey)
          return true
        })
        .map(({ item }) => item)

      const seenAudio = new Set<string>()
      const audio = ensureArray(wmi?.audio)
        .filter((a) => !a.Status || a.Status === 'OK')
        .map((a) => ({
          name: (a.Name || 'Аудиоустройство').trim(),
          manufacturer: a.Manufacturer || 'N/A',
          status: a.Status || 'OK'
        }))
        .filter((a) => {
          const k = a.name.toLowerCase()
          if (seenAudio.has(k)) return false
          seenAudio.add(k)
          return true
        })

      const seenBt = new Set<string>()
      const bluetooth = ensureArray(wmi?.bluetooth)
        .filter((b) => !b.Status || b.Status === 'OK')
        .map((b) => ({
          name: (b.FriendlyName || 'Bluetooth-устройство').trim(),
          description: 'Bluetooth',
          manufacturer: b.Manufacturer || 'N/A',
          status: b.Status || 'OK'
        }))
        .filter((b) => {
          const k = b.name.toLowerCase()
          if (seenBt.has(k)) return false
          seenBt.add(k)
          return true
        })

      const data: PeripheralsData = {
        keyboards,
        mice,
        printers: ensureArray(wmi?.printers).map((p) => ({
          name: p.Name || 'Принтер',
          port: p.PortName || 'N/A',
          driver: p.DriverName || 'N/A',
          isDefault: Boolean(p.Default),
          status: mapPrinterStatus(p.PrinterStatus)
        })),
        audio,
        bluetooth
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
