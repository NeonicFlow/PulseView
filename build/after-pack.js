// Скрипт afterPack для electron-builder: принудительно встраивает build/icon.ico и метаданные в PulseView.exe через rcedit
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

function findRceditX64() {
  const localAppData = process.env.LOCALAPPDATA || ''
  const cacheRoot = path.join(localAppData, 'electron-builder', 'Cache', 'winCodeSign')
  if (!fs.existsSync(cacheRoot)) return null

  const dirs = fs.readdirSync(cacheRoot)
  for (const dir of dirs) {
    const candidate = path.join(cacheRoot, dir, 'rcedit-x64.exe')
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const projectRoot = path.resolve(__dirname, '..')
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`)
  const iconPath = path.join(projectRoot, 'build', 'icon.ico')
  const rceditPath = findRceditX64()

  if (!rceditPath || !fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[afterPack] Пропущено обновление иконки .exe:', { rceditPath, exePath, iconPath })
    return
  }

  const version = context.packager.appInfo.version || '1.1.0'
  execFileSync(
    rceditPath,
    [
      exePath,
      '--set-icon',
      iconPath,
      '--set-file-version',
      version,
      '--set-product-version',
      version,
      '--set-version-string',
      'ProductName',
      'PulseView',
      '--set-version-string',
      'FileDescription',
      'PulseView — PC Hardware Monitor',
      '--set-version-string',
      'CompanyName',
      'neonicflow'
    ],
    { stdio: 'inherit' }
  )
  console.log(`[afterPack] Встроена иконка и метаданные v${version} в ${exePath}`)
}
