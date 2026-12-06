// Быстрый сборщик подключённых USB-устройств через постоянный PowerShell-воркер и кэш
import type { UsbDevice } from '../../shared/types'
import { ensureArray, runPowerShellJson } from '../utils/powershell'

interface PnpUsbRow {
  FriendlyName?: string
  Name?: string
  BusDesc?: string
  Parent?: string
  Manufacturer?: string
  InstanceId?: string
  Class?: string
  Status?: string
  Service?: string
}

let previousDeviceMap = new Map<string, UsbDevice>()
let cachedUsb: { data: UsbDevice[]; ts: number } | null = null
let inflightUsb: Promise<UsbDevice[]> | null = null

const CATEGORY_PRIORITY: Record<UsbDevice['category'], number> = {
  storage: 6,
  video: 5,
  audio: 4,
  bluetooth: 3,
  hid: 2,
  hub: 1,
  other: 0
}

function cleanUsbDeviceName(raw: string): string {
  return raw
    .replace(/\(\s*\d+\s*(?:или|or|\/|-)?\s*\d*\s*(?:клавиш\w*|keys?)\s*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function isGenericDeviceName(name: string): boolean {
  const lower = name.trim().toLowerCase()
  if (!lower) return true
  return (
    lower === 'составное usb устройство' ||
    lower === 'usb composite device' ||
    lower === 'usb-устройство ввода' ||
    lower === 'usb input device' ||
    lower.startsWith('hid-совместимое') ||
    lower.startsWith('hid-compliant') ||
    lower === 'неизвестное usb-устройство' ||
    lower === 'unknown usb device' ||
    lower === 'usb device'
  )
}

function isGenericManufacturer(mfg: string): boolean {
  const lower = mfg.trim().toLowerCase()
  if (!lower) return true
  return (
    lower.includes('стандартн') ||
    lower.includes('standard') ||
    lower.includes('универсальное аудио') ||
    lower.includes('generic usb') ||
    lower === 'microsoft' ||
    lower === 'майкрософт'
  )
}

function isGenericHubOrPort(
  pnpClass: string,
  service: string,
  name: string,
  busDesc: string
): boolean {
  const svc = service.toLowerCase()
  if (
    svc === 'usbhub' ||
    svc === 'usbhub3' ||
    svc === 'usbxhci' ||
    svc === 'usbehci' ||
    svc === 'usbuhci' ||
    svc === 'usbohci'
  ) {
    return true
  }

  const combined = `${name} ${busDesc}`.toLowerCase()
  if (
    pnpClass.toLowerCase() === 'usb' &&
    (combined.includes('generic usb hub') ||
      combined.includes('generic superspeed usb hub') ||
      combined.includes('универсальный usb-концентратор') ||
      combined.includes('корневой usb-концентратор') ||
      combined.includes('usb root hub') ||
      combined.includes('usb2.0 hub') ||
      combined.includes('usb 2.0 hub') ||
      combined.includes('usb3.0 hub') ||
      combined.includes('usb 3.0 hub'))
  ) {
    return true
  }

  return false
}

function resolveUsbCategory(
  pnpClass: string,
  name: string,
  service: string
): UsbDevice['category'] {
  const cls = pnpClass.toLowerCase()
  const title = name.toLowerCase()
  const svc = service.toLowerCase()

  if (cls === 'diskdrive' || cls === 'usbstor' || svc === 'usbstor' || svc === 'uaspstor') {
    return 'storage'
  }
  if (
    cls === 'camera' ||
    cls === 'image' ||
    svc === 'usbvideo' ||
    title.includes('camera') ||
    title.includes('webcam')
  ) {
    return 'video'
  }
  if (
    cls === 'media' ||
    cls === 'audioendpoint' ||
    svc === 'usbaudio' ||
    svc === 'usbaudio2' ||
    title.includes('audio') ||
    title.includes('microphone') ||
    title.includes('headset')
  ) {
    return 'audio'
  }
  if (cls === 'bluetooth' || svc === 'bthusb' || title.includes('bluetooth')) {
    return 'bluetooth'
  }
  if (
    cls === 'hidclass' ||
    cls === 'keyboard' ||
    cls === 'mouse' ||
    svc === 'hidusb' ||
    title.includes('mouse') ||
    title.includes('keyboard') ||
    title.includes('hid')
  ) {
    return 'hid'
  }
  if (title.includes('hub') || title.includes('концентратор') || svc === 'usbhub3' || svc === 'usbhub') {
    return 'hub'
  }
  return 'other'
}

function resolveUsbSpeed(name: string, service: string, instanceId: string): string {
  const combined = `${name} ${service} ${instanceId}`.toLowerCase()
  if (combined.includes('3.2') || combined.includes('gen2x2') || combined.includes('20gbps')) {
    return 'USB 3.2'
  }
  if (combined.includes('3.1') || combined.includes('10gbps') || combined.includes('gen 2')) {
    return 'USB 3.1'
  }
  if (
    combined.includes('3.0') ||
    combined.includes('xhci') ||
    combined.includes('usbhub3') ||
    combined.includes('uasp') ||
    combined.includes('superspeed')
  ) {
    return 'USB 3.0'
  }
  if (combined.includes('ehci') || combined.includes('2.0') || combined.includes('usbhub')) {
    return 'USB 2.0'
  }
  return 'USB 2.0 / 3.0'
}

function pickBestName(candidates: string[]): string {
  const cleaned = candidates.map(cleanUsbDeviceName).filter(Boolean)
  const specific = cleaned.find((c) => !isGenericDeviceName(c))
  return specific || cleaned[0] || 'Неизвестное USB-устройство'
}

function getPhysicalDeviceKey(row: PnpUsbRow): string {
  const id = (row.InstanceId || '').toUpperCase()
  const parent = (row.Parent || '').toUpperCase()

  // Дочерние интерфейсы составного устройства (MI_00, MI_01...) объединяем с их родителем usbccgp
  if (/^USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}\\[^\\]+$/i.test(parent) && !parent.includes('&MI_')) {
    return parent
  }

  // Если Parent не получен, но InstanceId содержит &MI_xx — группируем по базовому VID:PID
  const miMatch = id.match(/^(USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4})&MI_[0-9A-F]{2}\\/i)
  if (miMatch) {
    return miMatch[1]
  }

  return id
}

/** Получить список всех активных физических USB-устройств (без дублей интерфейсов и системных портов) */
export async function getUsbDevices(force = false): Promise<UsbDevice[]> {
  if (!force && cachedUsb && Date.now() - cachedUsb.ts < 4000) {
    return cachedUsb.data
  }
  if (inflightUsb) return inflightUsb

  inflightUsb = (async () => {
    try {
      const script = `
        $devs = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object {
          $_.Status -eq 'OK' -and
          $_.InstanceId -match '^USB\\\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}' -and
          $_.InstanceId -notmatch 'VID_0000'
        })
        $byId = @{}
        if ($devs.Count -gt 0) {
          $props = @($devs | Get-PnpDeviceProperty -KeyName 'DEVPKEY_Device_BusReportedDeviceDesc','DEVPKEY_Device_Parent' -ErrorAction SilentlyContinue)
          foreach ($p in $props) {
            if (-not $p.InstanceId) { continue }
            $k = $p.InstanceId.ToUpperInvariant()
            if (-not $byId.ContainsKey($k)) { $byId[$k] = @{} }
            $byId[$k][$p.KeyName] = $p.Data
          }
        }
        @($devs | ForEach-Object {
          $m = $byId[$_.InstanceId.ToUpperInvariant()]
          [PSCustomObject]@{
            FriendlyName = $_.FriendlyName
            Name         = $_.Name
            BusDesc      = if ($m) { $m['DEVPKEY_Device_BusReportedDeviceDesc'] } else { $null }
            Parent       = if ($m) { $m['DEVPKEY_Device_Parent'] } else { $null }
            Manufacturer = $_.Manufacturer
            InstanceId   = $_.InstanceId
            Class        = $_.Class
            Status       = $_.Status
            Service      = $_.Service
          }
        }) | ConvertTo-Json -Depth 3
      `
      const raw = await runPowerShellJson<PnpUsbRow | PnpUsbRow[]>(script, 8000)
      const rows = ensureArray(raw)

      const grouped = new Map<
        string,
        {
          id: string
          vid: string
          pid: string
          nameCandidates: string[]
          manufacturers: string[]
          pnpClass: string
          category: UsbDevice['category']
          status: string
          speed: string
        }
      >()

      for (const row of rows) {
        const id = row.InstanceId || ''
        if (!id) continue

        const friendly = row.FriendlyName || ''
        const rawName = row.Name || ''
        const busDesc = row.BusDesc || ''
        const pnpClass = row.Class || 'USB'
        const service = row.Service || ''

        if (isGenericHubOrPort(pnpClass, service, friendly || rawName, busDesc)) {
          continue
        }

        const vidPidMatch = id.match(/VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i)
        if (!vidPidMatch) continue
        const vid = vidPidMatch[1].toUpperCase()
        const pid = vidPidMatch[2].toUpperCase()

        const key = getPhysicalDeviceKey(row)
        const candidates = [busDesc, friendly, rawName].filter(Boolean)
        const bestRowName = pickBestName(candidates)
        const category = resolveUsbCategory(pnpClass, `${bestRowName} ${busDesc}`, service)
        const speed = resolveUsbSpeed(`${bestRowName} ${busDesc}`, service, id)
        const mfg = row.Manufacturer || ''

        const existing = grouped.get(key)
        if (!existing) {
          grouped.set(key, {
            id: key,
            vid,
            pid,
            nameCandidates: candidates,
            manufacturers: mfg ? [mfg] : [],
            pnpClass,
            category,
            status: row.Status || 'OK',
            speed
          })
        } else {
          existing.nameCandidates.push(...candidates)
          if (mfg) existing.manufacturers.push(mfg)
          if (CATEGORY_PRIORITY[category] > CATEGORY_PRIORITY[existing.category]) {
            existing.category = category
            existing.pnpClass = pnpClass
          }
          if (existing.speed === 'USB 2.0 / 3.0' && speed !== 'USB 2.0 / 3.0') {
            existing.speed = speed
          }
        }
      }

      const devices: UsbDevice[] = []
      for (const group of grouped.values()) {
        const name = pickBestName(group.nameCandidates)
        const specificMfg = group.manufacturers.find((m) => !isGenericManufacturer(m))
        const manufacturer = specificMfg || group.manufacturers[0] || 'Стандартный (Microsoft)'

        devices.push({
          name,
          manufacturer,
          deviceId: group.id,
          vid: group.vid,
          pid: group.pid,
          pnpClass: group.pnpClass,
          category: group.category,
          status: group.status,
          speed: group.speed
        })
      }

      cachedUsb = { data: devices, ts: Date.now() }
      return devices
    } catch {
      return cachedUsb?.data || []
    } finally {
      inflightUsb = null
    }
  })()

  return inflightUsb
}

/** Сравнить текущий список USB с предыдущим и вернуть добавленные/удалённые устройства */
export function diffUsbDevices(current: UsbDevice[]): {
  added: UsbDevice[]
  removed: UsbDevice[]
} {
  const currentMap = new Map(current.map((d) => [d.deviceId, d]))

  if (previousDeviceMap.size === 0) {
    previousDeviceMap = currentMap
    return { added: [], removed: [] }
  }

  const added: UsbDevice[] = []
  const removed: UsbDevice[] = []

  for (const [id, dev] of currentMap) {
    if (!previousDeviceMap.has(id)) added.push(dev)
  }
  for (const [id, dev] of previousDeviceMap) {
    if (!currentMap.has(id)) removed.push(dev)
  }

  previousDeviceMap = currentMap
  return { added, removed }
}
