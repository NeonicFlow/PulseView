// Быстрый сборщик подключённых USB-устройств через постоянный PowerShell-воркер и кэш
import type { UsbDevice } from '../../shared/types'
import { ensureArray, runPowerShellJson } from '../utils/powershell'

interface PnpUsbRow {
  FriendlyName?: string
  Name?: string
  Manufacturer?: string
  InstanceId?: string
  Class?: string
  Status?: string
  Service?: string
}

let previousDeviceMap = new Map<string, UsbDevice>()
let cachedUsb: { data: UsbDevice[]; ts: number } | null = null
let inflightUsb: Promise<UsbDevice[]> | null = null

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
    cls === 'hidclass' ||
    cls === 'keyboard' ||
    cls === 'mouse' ||
    title.includes('mouse') ||
    title.includes('keyboard') ||
    title.includes('hid')
  ) {
    return 'hid'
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
  if (cls === 'camera' || cls === 'image' || title.includes('camera') || title.includes('webcam')) {
    return 'video'
  }
  if (cls === 'bluetooth' || title.includes('bluetooth')) {
    return 'bluetooth'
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

/** Получить список всех активных USB-устройств (с кэшем 4 сек и дедупликацией) */
export async function getUsbDevices(force = false): Promise<UsbDevice[]> {
  if (!force && cachedUsb && Date.now() - cachedUsb.ts < 4000) {
    return cachedUsb.data
  }
  if (inflightUsb) return inflightUsb

  inflightUsb = (async () => {
    try {
      const script = `
        Get-PnpDevice -PresentOnly |
        Where-Object { $_.InstanceId -like 'USB*' -and $_.InstanceId -notlike 'USB\\ROOT_HUB*' } |
        Select-Object FriendlyName, Name, Manufacturer, InstanceId, Class, Status, Service |
        ConvertTo-Json
      `
      const raw = await runPowerShellJson<PnpUsbRow | PnpUsbRow[]>(script, 6000)
      const rows = ensureArray(raw)

      const seenIds = new Set<string>()
      const devices: UsbDevice[] = []

      for (const row of rows) {
        const id = row.InstanceId || ''
        if (!id || seenIds.has(id)) continue
        seenIds.add(id)

        const vidPidMatch = id.match(/VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i)
        const vid = vidPidMatch ? vidPidMatch[1].toUpperCase() : '—'
        const pid = vidPidMatch ? vidPidMatch[2].toUpperCase() : '—'

        const displayName = row.FriendlyName || row.Name || 'Неизвестное USB-устройство'
        const pnpClass = row.Class || 'USB'
        const service = row.Service || ''

        devices.push({
          name: displayName,
          manufacturer: row.Manufacturer || 'Стандартный (Microsoft)',
          deviceId: id,
          vid,
          pid,
          pnpClass,
          category: resolveUsbCategory(pnpClass, displayName, service),
          status: row.Status || 'OK',
          speed: resolveUsbSpeed(displayName, service, id)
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
