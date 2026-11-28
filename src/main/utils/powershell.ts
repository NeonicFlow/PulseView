// Постоянный фоновый PowerShell-процесс (worker) и очередь запросов:
// Вместо запуска нового powershell.exe (600-1000 мс) на каждый WMI-запрос,
// держим один прогретый процесс и выполняем команды за ~15-40 мс.
import { ChildProcessWithoutNullStreams, spawn } from 'child_process'

interface PendingTask {
  id: string
  script: string
  timeoutMs: number
  resolve: (value: string) => void
  timer: NodeJS.Timeout
}

class PowerShellWorker {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private queue: PendingTask[] = []
  private current: PendingTask | null = null
  private taskSeq = 0
  private readonly markerPrefix = '__PV_END_'

  /** Запустить или перезапустить постоянный процесс PowerShell */
  private ensureProcess(): ChildProcessWithoutNullStreams | null {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc
    }

    try {
      const proc = spawn(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe']
        }
      )

      this.buffer = ''

      // Настраиваем UTF-8 вывод сразу после старта
      proc.stdin.write(
        '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $ProgressPreference = "SilentlyContinue"\n'
      )

      proc.stdout.on('data', (chunk: Buffer) => {
        this.buffer += chunk.toString('utf8')
        this.processBuffer()
      })

      proc.stderr.on('data', () => {
        // Игнорируем некритичные предупреждения stderr
      })

      proc.on('exit', () => {
        this.proc = null
        if (this.current) {
          clearTimeout(this.current.timer)
          this.current.resolve('')
          this.current = null
        }
        this.pumpQueue()
      })

      proc.on('error', () => {
        this.proc = null
        if (this.current) {
          clearTimeout(this.current.timer)
          this.current.resolve('')
          this.current = null
        }
        this.pumpQueue()
      })

      this.proc = proc
      return proc
    } catch {
      return null
    }
  }

  /** Разобрать буфер stdout и завершить текущую задачу при появлении маркера */
  private processBuffer(): void {
    if (!this.current) {
      this.buffer = ''
      return
    }
    const marker = `${this.markerPrefix}${this.current.id}__`
    const idx = this.buffer.indexOf(marker)
    if (idx === -1) return

    const output = this.buffer.slice(0, idx).trim()
    this.buffer = this.buffer.slice(idx + marker.length).replace(/^\r?\n/, '')

    const done = this.current
    this.current = null
    clearTimeout(done.timer)
    done.resolve(output)
    this.pumpQueue()
  }

  /** Взять следующую задачу из очереди */
  private pumpQueue(): void {
    if (this.current || this.queue.length === 0) return

    const next = this.queue.shift()!
    const proc = this.ensureProcess()
    if (!proc) {
      next.resolve('')
      this.pumpQueue()
      return
    }

    this.current = next
    next.timer = setTimeout(() => {
      if (this.current?.id === next.id) {
        this.current = null
        this.killProcess()
        next.resolve('')
        this.pumpQueue()
      }
    }, next.timeoutMs)

    const marker = `${this.markerPrefix}${next.id}__`
    const encoded = Buffer.from(next.script, 'utf16le').toString('base64')
    const line =
      `try { $s = [System.Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${encoded}')); ` +
      `Invoke-Expression $s } catch {} ; [Console]::WriteLine('${marker}')\n`

    try {
      proc.stdin.write(line)
    } catch {
      clearTimeout(next.timer)
      this.current = null
      this.killProcess()
      next.resolve('')
      this.pumpQueue()
    }
  }

  /** Принудительно завершить зависший процесс */
  private killProcess(): void {
    if (this.proc) {
      try {
        this.proc.kill()
      } catch {
        // ignore
      }
      this.proc = null
      this.buffer = ''
    }
  }

  /** Выполнить скрипт в очереди постоянного воркера */
  run(script: string, timeoutMs = 6000): Promise<string> {
    return new Promise((resolve) => {
      const id = String(++this.taskSeq)
      const dummyTimer = setTimeout(() => {}, 0)
      clearTimeout(dummyTimer)

      this.queue.push({
        id,
        script,
        timeoutMs,
        resolve,
        timer: dummyTimer
      })

      this.pumpQueue()
    })
  }

  /** Остановить воркер при завершении приложения */
  dispose(): void {
    for (const q of this.queue) {
      clearTimeout(q.timer)
      q.resolve('')
    }
    this.queue = []
    if (this.current) {
      clearTimeout(this.current.timer)
      this.current.resolve('')
      this.current = null
    }
    this.killProcess()
  }
}

const worker = new PowerShellWorker()

/** Выполнить команду PowerShell через постоянный воркер и распарсить JSON */
export async function runPowerShellJson<T>(script: string, timeoutMs = 6000): Promise<T | null> {
  try {
    const out = await worker.run(script, timeoutMs)
    if (!out) return null
    // Отсекаем возможный CLIXML-прогресс PowerShell перед JSON
    const cleaned = out.replace(/^#< CLIXML[\s\S]*?<\/Objs>\s*/i, '').trim()
    const startIdx = Math.min(
      cleaned.indexOf('{') === -1 ? Infinity : cleaned.indexOf('{'),
      cleaned.indexOf('[') === -1 ? Infinity : cleaned.indexOf('[')
    )
    const jsonText = startIdx !== Infinity ? cleaned.slice(startIdx) : cleaned
    return JSON.parse(jsonText) as T
  } catch {
    return null
  }
}

/** Выполнить произвольную PowerShell-команду через постоянный воркер и вернуть текст */
export async function runPowerShellText(script: string, timeoutMs = 6000): Promise<string> {
  return worker.run(script, timeoutMs)
}

/** Остановить фоновый PowerShell-воркер при выходе */
export function disposePowerShellWorker(): void {
  worker.dispose()
}

/** Нормализовать результат ConvertTo-Json */
export function ensureArray<T>(value: T | T[] | null | undefined): T[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}
