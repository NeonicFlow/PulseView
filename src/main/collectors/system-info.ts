// Высокопроизводительный сборщик аппаратной и системной информации:
// - Мгновенный расчёт нагрузки CPU и RAM через нативные API Node.js (os.cpus / os.freemem) за < 1 мс
// - Агрессивное кэширование статических и медленных WMI/systeminformation данных с TTL и дедупликацией
import os from 'os'
import si from 'systeminformation'
import type {
  BatteryInfo,
  CpuInfo,
  CpuLoad,
  GpuAdapter,
  GpuInfo,
  LogicalVolume,
  MemoryInfo,
  MemorySlot,
  MotherboardInfo,
  NetworkInfo,
  OsInfo,
  PowerPlanInfo,
  ProcessItem,
  StorageDevice,
  TcpConnectionInfo,
  WifiInfo
} from '../../shared/types'
import { ensureArray, runPowerShellJson, runPowerShellText } from '../utils/powershell'

interface WmiChipsetItem {
  Name?: string
}

interface WmiDiskTempItem {
  Temperature?: number
  Wear?: number
  PowerOnHours?: number
  ReadErrorsTotal?: number
  WriteErrorsTotal?: number
}

// === Кэши и дедупликация параллельных запросов ===
let cachedCpuInfo: CpuInfo | null = null
let cachedMotherboardInfo: MotherboardInfo | null = null
let cachedOsStatic: Omit<OsInfo, 'uptime'> | null = null
let cachedUserAvatar: string | null = null
let cachedMemorySlots: MemorySlot[] | null = null
let cachedGpuInfo: { data: GpuInfo; ts: number } | null = null
let cachedStorage: { data: StorageDevice[]; ts: number } | null = null
let cachedVolumes: { data: LogicalVolume[]; ts: number } | null = null
let cachedNetworkAdapters: { data: NetworkInfo['adapters']; ts: number } | null = null
let cachedBattery: { data: BatteryInfo; ts: number } | null = null

interface NetByteSnapshot {
  ts: number
  bytesByName: Map<string, { rx: number; tx: number }>
}

interface DotNetNetRow {
  Name?: string
  Description?: string
  Status?: string
  Type?: string
  SpeedMbps?: number
  Mac?: string
  Ip4?: string
  Gateway?: string
  Dns?: string[]
  Rx?: number
  Tx?: number
}

let prevNetSnapshot: NetByteSnapshot | null = null
let lastNetStats: NetworkInfo['stats'] = []
let cachedNetExtras: {
  wifi: WifiInfo | null
  gateway: string
  dns: string[]
  ping: { gatewayMs: number | null; internetMs: number | null }
  connections: TcpConnectionInfo[]
  ts: number
} | null = null

const inflight = new Map<string, Promise<unknown>>()

function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined
  if (existing) return existing
  const promise = fn().finally(() => {
    inflight.delete(key)
  })
  inflight.set(key, promise)
  return promise
}

// === Сверхбыстрый расчёт нагрузки CPU по дельте os.cpus() (0.2 мс, без WMI!) ===
let prevCpuSnapshot = os.cpus()

export function getFastCpuLoad(): CpuLoad {
  const current = os.cpus()
  const coreLoads: number[] = []
  let totalIdleDiff = 0
  let totalTickDiff = 0

  for (let i = 0; i < current.length; i++) {
    const prev = prevCpuSnapshot[i]?.times
    const curr = current[i].times

    if (!prev) {
      coreLoads.push(0)
      continue
    }

    const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq
    const currTotal = curr.user + curr.nice + curr.sys + curr.idle + curr.irq

    const totalDiff = Math.max(1, currTotal - prevTotal)
    const idleDiff = Math.max(0, curr.idle - prev.idle)
    const load = Math.max(0, Math.min(100, ((totalDiff - idleDiff) / totalDiff) * 100))

    coreLoads.push(Number(load.toFixed(1)))
    totalIdleDiff += idleDiff
    totalTickDiff += totalDiff
  }

  prevCpuSnapshot = current
  const totalLoad =
    totalTickDiff > 0
      ? Number(Math.max(0, Math.min(100, ((totalTickDiff - totalIdleDiff) / totalTickDiff) * 100)).toFixed(1))
      : 0

  // Текущая частота в ГГц из os.cpus() (быстрая оценка без WMI)
  const avgMhz =
    current.length > 0 ? current.reduce((sum, c) => sum + (c.speed || 0), 0) / current.length : 0

  return {
    totalLoad,
    coreLoads,
    frequency: Number((avgMhz / 1000).toFixed(2))
  }
}

/** Быстрое получение занятой/свободной ОЗУ через нативный Node.js (0.1 мс) */
export function getFastMemorySummary(): { total: number; used: number; free: number; percent: number } {
  const total = os.totalmem()
  const free = os.freemem()
  const used = Math.max(0, total - free)
  const percent = total > 0 ? Number(((used / total) * 100).toFixed(1)) : 0
  return { total, used, free, percent }
}

/** Получить статическую информацию о процессоре (кэшируется навсегда) */
export async function getCpuInfo(): Promise<CpuInfo> {
  if (cachedCpuInfo) return cachedCpuInfo
  return dedupe('cpuInfo', async () => {
    try {
      const cpu = await si.cpu()
      const osRawModel = (os.cpus()[0]?.model || '').replace(/\s*@\s*[\d.]+\s*[GM]Hz/i, '').trim()
      const siBrand = cpu.brand || cpu.manufacturer || ''
      const fullModel =
        osRawModel && /^\d+(st|nd|rd|th)\b/i.test(osRawModel) && siBrand && !/^\d+(st|nd|rd|th)\b/i.test(siBrand)
          ? `${osRawModel.match(/^\d+(st|nd|rd|th)/i)?.[0]} ${siBrand}`
          : siBrand || osRawModel || 'N/A'
      cachedCpuInfo = {
        model: fullModel,
        cores: cpu.cores || os.cpus().length || 0,
        physicalCores: cpu.physicalCores || cpu.cores || 0,
        speed: cpu.speed || 0,
        speedMin: cpu.speedMin || 0,
        speedMax: cpu.speedMax || 0,
        vendor: cpu.manufacturer || 'N/A',
        family: cpu.family || 'N/A',
        cache: {
          l1d: cpu.cache?.l1d ?? 0,
          l2: cpu.cache?.l2 ?? 0,
          l3: cpu.cache?.l3 ?? 0
        }
      }
      return cachedCpuInfo
    } catch {
      return {
        model: os.cpus()[0]?.model ?? 'N/A',
        cores: os.cpus().length || 0,
        physicalCores: 0,
        speed: 0,
        speedMin: 0,
        speedMax: 0,
        vendor: 'N/A',
        family: 'N/A',
        cache: { l1d: 0, l2: 0, l3: 0 }
      }
    }
  })
}

/** Получить текущую загрузку ЦП (быстрый нативный расчёт) */
export async function getCpuLoad(): Promise<CpuLoad> {
  return getFastCpuLoad()
}

function classifyGpuKind(
  model: string,
  vendor: string,
  vram: number,
  vramDynamic?: boolean
): { kind: GpuAdapter['kind']; kindLabel: GpuAdapter['kindLabel'] } {
  const full = `${vendor} ${model}`.toLowerCase()
  if (/parsec|virtual|microsoft basic|idd|spacedesk|deskscreen|citrix|vmware|vbox|mirage/i.test(full)) {
    return { kind: 'virtual', kindLabel: 'Виртуальная' }
  }
  if (
    /nvidia|geforce|quadro|\brtx\b|\bgtx\b|radeon rx|radeon pro|\barc a\d/i.test(full) ||
    (vramDynamic === false && vram >= 2048)
  ) {
    return { kind: 'discrete', kindLabel: 'Дискретная' }
  }
  if (
    /uhd graphics|iris|hd graphics|\bvega\b|radeon\(tm\) graphics|integrated/i.test(full) ||
    vramDynamic === true
  ) {
    return { kind: 'integrated', kindLabel: 'Встроенная' }
  }
  return vram >= 2048
    ? { kind: 'discrete', kindLabel: 'Дискретная' }
    : { kind: 'integrated', kindLabel: 'Встроенная' }
}

/** Получить сведения о видеокартах (TTL 30 сек — si.graphics на Windows тяжёлый) */
export async function getGpuInfo(): Promise<GpuInfo> {
  if (cachedGpuInfo && Date.now() - cachedGpuInfo.ts < 30_000) {
    return cachedGpuInfo.data
  }
  return dedupe('gpuInfo', async () => {
    try {
      const graphics = await si.graphics()
      const controllers = (graphics.controllers || []).filter((c) => c.model || c.name)

      const kindOrder: Record<GpuAdapter['kind'], number> = {
        discrete: 0,
        integrated: 1,
        virtual: 2
      }

      const adapters: GpuAdapter[] = controllers
        .map((c) => {
          const model = c.model || c.name || 'N/A'
          const vendor = c.vendor || ''
          const vramTotal = c.vram ?? 0
          const vramUsed = c.memoryUsed ?? 0
          const vramFree = c.memoryFree ?? (vramTotal > 0 ? Math.max(0, vramTotal - vramUsed) : 0)
          const { kind, kindLabel } = classifyGpuKind(model, vendor, vramTotal, c.vramDynamic)
          return {
            model,
            vendor,
            kind,
            kindLabel,
            vramTotal,
            vramUsed,
            vramFree,
            driverVersion: c.driverVersion || '—',
            bus: c.bus || '—',
            temperatureGpu: c.temperatureGpu ?? 0
          }
        })
        .sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || b.vramTotal - a.vramTotal)

      const primary = adapters[0]

      const data: GpuInfo = !primary
        ? {
            model: 'N/A',
            vramTotal: 0,
            vramUsed: 0,
            vramFree: 0,
            driverVersion: 'N/A',
            bus: 'N/A',
            temperatureGpu: 0,
            adapters: []
          }
        : {
            model: primary.model,
            vramTotal: primary.vramTotal,
            vramUsed: primary.vramUsed,
            vramFree: primary.vramFree,
            driverVersion: primary.driverVersion,
            bus: primary.bus,
            temperatureGpu: primary.temperatureGpu,
            adapters
          }

      cachedGpuInfo = { data, ts: Date.now() }
      return data
    } catch {
      return {
        model: 'N/A',
        vramTotal: 0,
        vramUsed: 0,
        vramFree: 0,
        driverVersion: 'N/A',
        bus: 'N/A',
        temperatureGpu: 0,
        adapters: []
      }
    }
  })
}

/** Получить детальную информацию об ОЗУ (слоты кэшируются 1 раз, объёмы живые) */
export async function getMemoryInfo(): Promise<MemoryInfo> {
  return dedupe('memoryInfo', async () => {
    try {
      const fast = getFastMemorySummary()
      if (!cachedMemorySlots) {
        const layout = await si.memLayout().catch(() => [])
        cachedMemorySlots = (layout || []).map((slot) => ({
          bank: slot.bank || 'N/A',
          size: slot.size || 0,
          type: slot.type || 'N/A',
          clockSpeed: slot.clockSpeed || 0,
          manufacturer: slot.manufacturer || 'N/A',
          formFactor: slot.formFactor || 'N/A',
          partNum: slot.partNum?.trim() || 'N/A'
        }))
      }

      const mem = await si.mem().catch(() => null)
      const firstValid = cachedMemorySlots.find((s) => s.type !== 'N/A' && s.type !== 'Unknown')

      return {
        total: mem?.total || fast.total,
        used: mem?.active || mem?.used || fast.used,
        free: mem?.free || fast.free,
        available: mem?.available || fast.free,
        swapTotal: mem?.swaptotal || 0,
        swapUsed: mem?.swapused || 0,
        type: firstValid?.type || 'N/A',
        frequency: firstValid?.clockSpeed || 0,
        slots: cachedMemorySlots
      }
    } catch {
      const fast = getFastMemorySummary()
      return {
        total: fast.total,
        used: fast.used,
        free: fast.free,
        available: fast.free,
        swapTotal: 0,
        swapUsed: 0,
        type: 'N/A',
        frequency: 0,
        slots: cachedMemorySlots || []
      }
    }
  })
}

/** Получить информацию о материнской плате, BIOS и чипсете (кэшируется навсегда) */
export async function getMotherboardInfo(): Promise<MotherboardInfo> {
  if (cachedMotherboardInfo) return cachedMotherboardInfo
  return dedupe('motherboard', async () => {
    try {
      const [board, bios, chipsetRaw] = await Promise.all([
        si.baseboard(),
        si.bios(),
        runPowerShellJson<WmiChipsetItem | WmiChipsetItem[]>(
          `Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match 'Chipset|LPC|PCI Express Root Complex|SMBus' } | Select-Object -First 1 Name | ConvertTo-Json`,
          4000
        )
      ])

      const chipsetItem = ensureArray(chipsetRaw)[0]

      cachedMotherboardInfo = {
        manufacturer: board.manufacturer || 'N/A',
        model: board.model || 'N/A',
        biosVendor: bios.vendor || 'N/A',
        biosVersion: bios.version || 'N/A',
        biosDate: bios.releaseDate || 'N/A',
        chipset: chipsetItem?.Name || 'N/A'
      }
      return cachedMotherboardInfo
    } catch {
      return {
        manufacturer: 'N/A',
        model: 'N/A',
        biosVendor: 'N/A',
        biosVersion: 'N/A',
        biosDate: 'N/A',
        chipset: 'N/A'
      }
    }
  })
}

/** Получить скорости чтения и записи накопителей */
export async function getStorageIO(): Promise<{ readSpeed: number; writeSpeed: number }> {
  try {
    const io = await si.disksIO()
    return {
      readSpeed: Math.max(0, Math.round(io?.rIO_sec ?? 0)),
      writeSpeed: Math.max(0, Math.round(io?.wIO_sec ?? 0))
    }
  } catch {
    return { readSpeed: 0, writeSpeed: 0 }
  }
}

/** Получить список накопителей (TTL 20 сек) */
export async function getStorageInfo(): Promise<StorageDevice[]> {
  if (cachedStorage && Date.now() - cachedStorage.ts < 20_000) {
    return cachedStorage.data
  }
  return dedupe('storageInfo', async () => {
    try {
      const [disks, io, wmiTemps] = await Promise.all([
        si.diskLayout(),
        si.disksIO().catch(() => null),
        runPowerShellJson<WmiDiskTempItem | WmiDiskTempItem[]>(
          `Get-PhysicalDisk | ForEach-Object { $c = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue; [PSCustomObject]@{ Temperature = $c.Temperature; Wear = $c.Wear; PowerOnHours = $c.PowerOnHours; ReadErrorsTotal = $c.ReadErrorsTotal; WriteErrorsTotal = $c.WriteErrorsTotal } } | ConvertTo-Json`,
          5000
        )
      ])

      const tempItems = ensureArray(wmiTemps)
      const totalRead = Math.max(0, Math.round(io?.rIO_sec ?? 0))
      const totalWrite = Math.max(0, Math.round(io?.wIO_sec ?? 0))

      const data: StorageDevice[] = (disks || []).map((d, idx) => {
        const iface = (d.interfaceType || '').toUpperCase()
        const rawType = (d.type || '').toUpperCase()
        let normalizedType: 'SSD' | 'HDD' | 'NVMe' = 'SSD'
        if (iface.includes('NVME') || rawType.includes('NVME')) {
          normalizedType = 'NVMe'
        } else if (rawType === 'HD' || rawType.includes('HDD')) {
          normalizedType = 'HDD'
        }

        const wmiItem = tempItems[idx]
        const wmiTemp = wmiItem?.Temperature
        const temperature =
          typeof d.temperature === 'number' && d.temperature > 0
            ? d.temperature
            : typeof wmiTemp === 'number' && wmiTemp > 0
              ? wmiTemp
              : 0

        const wearRaw = wmiItem?.Wear
        const healthPercent =
          typeof wearRaw === 'number' && wearRaw >= 0 && wearRaw <= 100
            ? Math.max(0, 100 - wearRaw)
            : undefined
        const errorsCount =
          typeof wmiItem?.ReadErrorsTotal === 'number' || typeof wmiItem?.WriteErrorsTotal === 'number'
            ? (wmiItem?.ReadErrorsTotal ?? 0) + (wmiItem?.WriteErrorsTotal ?? 0)
            : undefined

        return {
          name: d.device || `Disk ${idx}`,
          model: d.name || 'N/A',
          size: d.size || 0,
          type: normalizedType,
          vendor: d.vendor || 'N/A',
          serial: d.serialNum || 'N/A',
          temperature,
          interfaceType: d.interfaceType || 'N/A',
          smartStatus: d.smartStatus || 'N/A',
          firmwareRevision: d.firmwareRevision || 'N/A',
          readSpeed: idx === 0 ? totalRead : 0,
          writeSpeed: idx === 0 ? totalWrite : 0,
          healthPercent,
          powerOnHours: typeof wmiItem?.PowerOnHours === 'number' ? wmiItem.PowerOnHours : undefined,
          errorsCount
        }
      })

      cachedStorage = { data, ts: Date.now() }
      return data
    } catch {
      return cachedStorage?.data || []
    }
  })
}

/** Получить логические разделы (тома C:\, D:\ и т.д.) с TTL 10 сек */
export async function getLogicalVolumes(): Promise<LogicalVolume[]> {
  if (cachedVolumes && Date.now() - cachedVolumes.ts < 10_000) {
    return cachedVolumes.data
  }
  return dedupe('logicalVolumes', async () => {
    try {
      const list = await si.fsSize()
      const data: LogicalVolume[] = (list || [])
        .filter((v) => (v.size || 0) > 0)
        .map((v) => ({
          mount: v.mount || v.fs || 'N/A',
          fsType: v.type || 'NTFS',
          size: v.size || 0,
          used: v.used || 0,
          available: v.available || Math.max(0, (v.size || 0) - (v.used || 0)),
          usePercent: Number((v.use ?? 0).toFixed(1))
        }))
      cachedVolumes = { data, ts: Date.now() }
      return data
    } catch {
      return cachedVolumes?.data || []
    }
  })
}

/** Собрать реальный сетевой трафик всех адаптеров через .NET NetworkInterface (корректно с кириллицей и VPN) */
async function sampleDotNetNetworkStats(): Promise<{
  adapters: NetworkInfo['adapters']
  stats: NetworkInfo['stats']
  gateway: string
  dns: string[]
}> {
  const script = `
    $ifaces = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
      Where-Object { $_.NetworkInterfaceType -ne 'Loopback' -and $_.NetworkInterfaceType -ne 'Tunnel' }
    $list = foreach ($n in $ifaces) {
      $st = $n.GetIPv4Statistics()
      $ipProps = $n.GetIPProperties()
      $ip4 = ($ipProps.UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1).Address.IPAddressToString
      $gw = ($ipProps.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1).Address.IPAddressToString
      $dnsList = @($ipProps.DnsAddresses | Where-Object { $_.AddressFamily -eq 'InterNetwork' } | ForEach-Object { $_.IPAddressToString })
      $macRaw = $n.GetPhysicalAddress().ToString()
      $mac = if ($macRaw.Length -eq 12) { ($macRaw -split '(.{2})' | Where-Object { $_ }) -join ':' } else { '—' }
      [PSCustomObject]@{
        Name = $n.Name
        Description = $n.Description
        Status = $n.OperationalStatus.ToString().ToLower()
        Type = $n.NetworkInterfaceType.ToString()
        SpeedMbps = if ($n.Speed -gt 0 -and $n.Speed -lt 1000000000000) { [math]::Round($n.Speed / 1000000, 1) } else { 0 }
        Mac = $mac
        Ip4 = if ($ip4) { $ip4 } else { '—' }
        Gateway = if ($gw) { $gw } else { '' }
        Dns = $dnsList
        Rx = [double]$st.BytesReceived
        Tx = [double]$st.BytesSent
      }
    }
    @($list) | ConvertTo-Json -Depth 4
  `
  const raw = await runPowerShellJson<DotNetNetRow | DotNetNetRow[]>(script, 4000)
  const rows = ensureArray(raw)
  const now = Date.now()
  const nextBytes = new Map<string, { rx: number; tx: number }>()
  const stats: NetworkInfo['stats'] = []

  const elapsedSec = prevNetSnapshot ? Math.max(0.25, (now - prevNetSnapshot.ts) / 1000) : 1
  let gateway = ''
  let gatewayVirtual = true
  const dnsSet = new Set<string>()

  for (const r of rows) {
    const name = r.Name || r.Description || 'Adapter'
    const rx = r.Rx ?? 0
    const tx = r.Tx ?? 0
    nextBytes.set(name, { rx, tx })

    const cleanGw = r.Gateway && r.Gateway !== '0.0.0.0' && r.Gateway !== '::' ? r.Gateway : ''
    const isVirtual = /vpn|radmin|hamachi|tunnel|virtual|tap-|tun|wintun/i.test(
      `${r.Name || ''} ${r.Description || ''}`
    )
    if (cleanGw && (!gateway || (!isVirtual && gatewayVirtual))) {
      gateway = cleanGw
      gatewayVirtual = isVirtual
    }
    for (const d of ensureArray(r.Dns)) {
      if (d && d !== '0.0.0.0' && d !== '::') dnsSet.add(d)
    }

    const prev = prevNetSnapshot?.bytesByName.get(name)
    const rxSec = prev ? Math.max(0, Math.round((rx - prev.rx) / elapsedSec)) : 0
    const txSec = prev ? Math.max(0, Math.round((tx - prev.tx) / elapsedSec)) : 0

    if (r.Status === 'up' || rxSec > 0 || txSec > 0) {
      stats.push({ iface: name, rxSec, txSec })
    }
  }

  prevNetSnapshot = { ts: now, bytesByName: nextBytes }
  lastNetStats = stats

  const adapters: NetworkInfo['adapters'] = rows
    .map((r) => ({
      iface: r.Description || r.Name || 'N/A',
      ip4: r.Ip4 || '—',
      ip6: '—',
      mac: r.Mac || '—',
      speed: r.SpeedMbps || 0,
      type: r.Type || 'N/A',
      dhcp: true,
      state: r.Status || 'down'
    }))
    .sort((a, b) => {
      const score = (x: NetworkInfo['adapters'][number]): number =>
        (x.state === 'up' ? 2 : 0) + (x.ip4 !== '—' ? 1 : 0)
      return score(b) - score(a)
    })

  return { adapters, stats, gateway, dns: Array.from(dnsSet) }
}

/** Собрать Wi-Fi, пинг и активные TCP-подключения (кэш 8 сек) */
async function getNetworkExtras(
  gateway: string,
  forcePing = false
): Promise<{
  wifi: WifiInfo | null
  ping: { gatewayMs: number | null; internetMs: number | null }
  connections: TcpConnectionInfo[]
}> {
  if (!forcePing && cachedNetExtras && Date.now() - cachedNetExtras.ts < 8000) {
    return {
      wifi: cachedNetExtras.wifi,
      ping: cachedNetExtras.ping,
      connections: cachedNetExtras.connections
    }
  }

  const gwArg = gateway ? `'${gateway.replace(/'/g, '')}'` : "''"
  const script = `
    $wlanText = (netsh wlan show interfaces 2>$null) -join "\`n"
    $gwPing = $null
    $inetPing = $null
    $p = New-Object System.Net.NetworkInformation.Ping
    if (${gwArg} -ne '') {
      try { $r = $p.Send(${gwArg}, 500); if ($r.Status -eq 'Success') { $gwPing = [int]$r.RoundtripTime } } catch {}
    }
    try { $r2 = $p.Send('1.1.1.1', 700); if ($r2.Status -eq 'Success') { $inetPing = [int]$r2.RoundtripTime } } catch {}
    $p.Dispose()

    $procs = @{}
    Get-Process -ErrorAction SilentlyContinue | ForEach-Object { $procs[$_.Id] = $_.ProcessName }
    $conns = @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue |
      Where-Object { $_.RemoteAddress -ne '127.0.0.1' -and $_.RemoteAddress -ne '::1' } |
      Select-Object -First 25 LocalAddress, LocalPort, RemoteAddress, RemotePort, State, OwningProcess |
      ForEach-Object {
        [PSCustomObject]@{
          localAddress = $_.LocalAddress
          localPort = $_.LocalPort
          remoteAddress = $_.RemoteAddress
          remotePort = $_.RemotePort
          state = $_.State.ToString()
          pid = $_.OwningProcess
          processName = if ($procs.ContainsKey([int]$_.OwningProcess)) { $procs[[int]$_.OwningProcess] } else { 'System' }
        }
      })

    [PSCustomObject]@{
      wlanText = $wlanText
      gwPing = $gwPing
      inetPing = $inetPing
      conns = $conns
    } | ConvertTo-Json -Depth 4
  `

  interface RawExtras {
    wlanText?: string
    gwPing?: number | null
    inetPing?: number | null
    conns?: TcpConnectionInfo[]
  }

  const raw = await runPowerShellJson<RawExtras>(script, 5000)
  let wifi: WifiInfo | null = null

  if (raw?.wlanText && /state\s*:\s*connected/i.test(raw.wlanText)) {
    const extract = (re: RegExp): string => raw.wlanText?.match(re)?.[1]?.trim() || ''
    const ssid = extract(/^\s*SSID\s*:\s*(.+)$/im)
    if (ssid) {
      wifi = {
        ssid,
        signal: Number(extract(/Signal\s*:\s*(\d+)%/i)) || 0,
        band: extract(/Band\s*:\s*(.+)$/im) || '—',
        channel: Number(extract(/Channel\s*:\s*(\d+)/i)) || 0,
        radioType: extract(/Radio type\s*:\s*(.+)$/im) || '—',
        rxMbps: Number(extract(/Receive rate \(Mbps\)\s*:\s*([\d.]+)/i)) || 0,
        txMbps: Number(extract(/Transmit rate \(Mbps\)\s*:\s*([\d.]+)/i)) || 0
      }
    }
  }

  const res = {
    wifi,
    ping: {
      gatewayMs: typeof raw?.gwPing === 'number' ? raw.gwPing : null,
      internetMs: typeof raw?.inetPing === 'number' ? raw.inetPing : null
    },
    connections: ensureArray(raw?.conns)
  }

  cachedNetExtras = {
    ...res,
    gateway,
    dns: [],
    ts: Date.now()
  }
  return res
}

/** Выполнить принудительный замер пинга */
export async function checkNetworkPing(): Promise<{
  gatewayMs: number | null
  internetMs: number | null
}> {
  const { gateway } = await sampleDotNetNetworkStats()
  const extras = await getNetworkExtras(gateway, true)
  return extras.ping
}

/** Получить список сетевых адаптеров, Wi-Fi, пинг, TCP и живую статистику трафика */
export async function getNetworkInfo(): Promise<NetworkInfo> {
  return dedupe('networkInfo', async () => {
    try {
      const { adapters, stats, gateway, dns } = await sampleDotNetNetworkStats()
      const extras = await getNetworkExtras(gateway, false)
      if (adapters.length > 0) {
        cachedNetworkAdapters = { data: adapters, ts: Date.now() }
      }
      return {
        adapters: adapters.length > 0 ? adapters : cachedNetworkAdapters?.data || [],
        stats,
        wifi: extras.wifi,
        gateway: gateway || '—',
        dns,
        ping: extras.ping,
        connections: extras.connections
      }
    } catch {
      return { adapters: cachedNetworkAdapters?.data || [], stats: lastNetStats }
    }
  })
}

/** Быстрая статистика сетевого трафика для live-цикла (без учёта виртуального дублирования VPN поверх Wi-Fi) */
export async function getFastNetworkStats(): Promise<{ rxSec: number; txSec: number }> {
  try {
    const { stats } = await sampleDotNetNetworkStats()
    if (stats.length === 0) return { rxSec: 0, txSec: 0 }

    // Выбираем интерфейс с максимальным реальным трафиком (обычно Wi-Fi/Ethernet или активный туннель),
    // чтобы избежать двойного сложения физического Wi-Fi + VPN поверх него
    const bestRx = Math.max(...stats.map((s) => s.rxSec), 0)
    const bestTx = Math.max(...stats.map((s) => s.txSec), 0)
    return { rxSec: bestRx, txSec: bestTx }
  } catch {
    return { rxSec: 0, txSec: 0 }
  }
}

/** Получить информацию об ОС, имени хоста, модели устройства, uptime и пользователе (статика кэшируется 1 раз) */
export async function getOsInfo(): Promise<OsInfo> {
  if (cachedOsStatic) {
    return { ...cachedOsStatic, uptime: Math.floor(os.uptime()) }
  }
  return dedupe('osInfo', async () => {
    try {
      const userInfo = os.userInfo()
      const [osInfo, sysMeta] = await Promise.all([
        si.osInfo(),
        runPowerShellJson<{ fullName?: string; mfg?: string; model?: string }>(
          `
          $u = (Get-CimInstance Win32_UserAccount -Filter "Name='$env:USERNAME'" -ErrorAction SilentlyContinue).FullName
          $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue | Select-Object -First 1 Manufacturer, Model
          [PSCustomObject]@{
            fullName = $u
            mfg = if ($cs) { $cs.Manufacturer } else { '' }
            model = if ($cs) { $cs.Model } else { '' }
          } | ConvertTo-Json
          `,
          3000
        )
      ])

      cachedOsStatic = {
        platform: osInfo.platform || process.platform,
        distro: osInfo.distro || 'Windows',
        release: osInfo.release || 'N/A',
        build: osInfo.build || 'N/A',
        hostname: osInfo.hostname || os.hostname(),
        deviceManufacturer: sysMeta?.mfg?.trim() || undefined,
        deviceModel: sysMeta?.model?.trim() || undefined,
        username: userInfo.username || process.env.USERNAME || 'N/A',
        fullName: sysMeta?.fullName || userInfo.username || 'N/A',
        arch: osInfo.arch || process.arch
      }
      return { ...cachedOsStatic, uptime: Math.floor(os.uptime()) }
    } catch {
      const userInfo = os.userInfo()
      return {
        platform: process.platform,
        distro: 'Windows',
        release: os.release(),
        build: 'N/A',
        hostname: os.hostname(),
        username: userInfo.username || 'N/A',
        fullName: userInfo.username || 'N/A',
        uptime: Math.floor(os.uptime()),
        arch: process.arch
      }
    }
  })
}

/** Получить data URI аватара текущего пользователя Windows (кэшируется 1 раз) */
export async function getUserAvatarDataUrl(): Promise<string> {
  if (cachedUserAvatar !== null) return cachedUserAvatar
  return dedupe('avatar', async () => {
    try {
      const base64 = await runPowerShellText(
        `
        $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $regPath = "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\AccountPicture\\Users\\$sid"
        if (Test-Path $regPath) {
          $img = (Get-ItemProperty $regPath).'Image96'
          if ($img -and (Test-Path $img)) {
            [Convert]::ToBase64String([IO.File]::ReadAllBytes($img))
          }
        }
        `,
        3000
      )
      cachedUserAvatar = base64 ? `data:image/jpeg;base64,${base64}` : ''
      return cachedUserAvatar
    } catch {
      cachedUserAvatar = ''
      return ''
    }
  })
}

/** Получить данные о состоянии батареи, износе и схеме электропитания (TTL 10 сек) */
export async function getBatteryInfo(force = false): Promise<BatteryInfo> {
  if (!force && cachedBattery && Date.now() - cachedBattery.ts < 10_000) {
    return cachedBattery.data
  }
  return dedupe('battery', async () => {
    try {
      const [b, wmiExtra] = await Promise.all([
        si.battery(),
        runPowerShellJson<{
          chargeRate?: number
          dischargeRate?: number
          powercfgText?: string
        }>(
          `
          $st = Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -ErrorAction SilentlyContinue | Select-Object -First 1
          $pc = (powercfg /list) -join "\`n"
          [PSCustomObject]@{
            chargeRate = if ($st) { $st.ChargeRate } else { 0 }
            dischargeRate = if ($st) { $st.DischargeRate } else { 0 }
            powercfgText = $pc
          } | ConvertTo-Json -Depth 3
          `,
          3000
        )
      ])

      const designed = b.designedCapacity || 0
      const maxCap = b.maxCapacity || 0
      const wearPercent =
        designed > 0 && maxCap > 0 && maxCap <= designed
          ? Number((100 - (maxCap / designed) * 100).toFixed(1))
          : undefined

      const rateMw = Math.max(wmiExtra?.chargeRate ?? 0, wmiExtra?.dischargeRate ?? 0)
      const powerWatts = rateMw > 0 && rateMw < 500_000 ? Number((rateMw / 1000).toFixed(1)) : 0

      const plans: PowerPlanInfo[] = []
      let activePlanName = ''
      if (wmiExtra?.powercfgText) {
        const lines = wmiExtra.powercfgText.split(/\r?\n/)
        for (const line of lines) {
          const m = line.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s+\((.+?)\)(\s+\*)?/i)
          if (m) {
            const active = Boolean(m[3])
            if (active) activePlanName = m[2].trim()
            plans.push({ guid: m[1], name: m[2].trim(), active })
          }
        }
      }

      const data: BatteryInfo = {
        hasBattery: Boolean(b.hasBattery),
        isCharging: Boolean(b.isCharging),
        percent: b.percent ?? 0,
        timeRemaining: b.timeRemaining ?? 0,
        voltage: b.voltage ?? 0,
        model: b.model || 'N/A',
        cycleCount: b.cycleCount ?? 0,
        designedCapacity: designed || undefined,
        maxCapacity: maxCap || undefined,
        wearPercent,
        powerWatts,
        powerPlan: activePlanName || undefined,
        availablePowerPlans: plans.length > 0 ? plans : undefined
      }
      cachedBattery = { data, ts: Date.now() }
      return data
    } catch {
      return {
        hasBattery: false,
        isCharging: false,
        percent: 0,
        timeRemaining: 0,
        voltage: 0,
        model: 'N/A',
        cycleCount: 0
      }
    }
  })
}

/** Переключить активную схему электропитания Windows */
export async function setWindowsPowerPlan(guid: string): Promise<boolean> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(guid)) {
    return false
  }
  await runPowerShellText(`powercfg /setactive ${guid}`, 3000)
  cachedBattery = null
  return true
}

/** Получить топ процессов по потреблению RAM и CPU */
export async function getProcessesList(): Promise<ProcessItem[]> {
  try {
    const raw = await runPowerShellJson<ProcessItem | ProcessItem[]>(
      `
      Get-Process -ErrorAction SilentlyContinue |
        Where-Object { $_.Id -ne 0 } |
        Sort-Object WorkingSet64 -Descending |
        Select-Object -First 40 |
        ForEach-Object {
          $pPath = ''
          try { $pPath = $_.Path } catch {}
          [PSCustomObject]@{
            pid = [int]$_.Id
            name = $_.ProcessName
            cpuSeconds = [math]::Round(($_.CPU -as [double]), 1)
            memoryMb = [math]::Round($_.WorkingSet64 / 1MB, 1)
            threads = $_.Threads.Count
            path = if ($pPath) { $pPath } else { '' }
          }
        } | ConvertTo-Json -Depth 3
      `,
      5000
    )
    return ensureArray(raw)
  } catch {
    return []
  }
}

/** Завершить процесс по PID */
export async function killProcessByPid(pid: number): Promise<boolean> {
  if (!Number.isInteger(pid) || pid <= 4) return false
  const out = await runPowerShellText(
    `try { Stop-Process -Id ${pid} -Force -ErrorAction Stop; '1' } catch { '0' }`,
    3000
  )
  return out.trim() === '1'
}
