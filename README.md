# PulseView — Системный монитор ПК для Windows 10/11 (x64)

**Слоган:** *«Точный пульс вашего железа — без лишнего шума»*

## Сборка и запуск

1. Установите зависимости (требуется Node.js 18+ LTS):
   ```powershell
   npm install
   ```
2. Сгенерируйте многоразмерный `.ico` и иконки для трея из SVG-исходников:
   ```powershell
   npm run build:icon
   ```
3. Запуск в режиме разработки:
   ```powershell
   npm run dev
   ```
4. Проверка типов и сборка NSIS-установщика (`dist/`):
   ```powershell
   npm run typecheck
   npm run build:win
   ```

## Настройка LibreHardwareMonitor как службы Windows (для температур CPU без постоянного UAC)

На Windows чтение MSR-регистров и датчиков Super I/O требует драйвера уровня ядра (`WinRing0`), который недоступен без прав администратора. Чтобы PulseView оставался в безопасном режиме `requestedExecutionLevel: asInvoker` и не запрашивал UAC при каждом запуске:

1. Скачайте **LibreHardwareMonitor** и распакуйте в `C:\Program Files\LibreHardwareMonitor\`.
2. Установите его как службу Windows с помощью **NSSM** (или встроенного планировщика задач от имени `SYSTEM`):
   ```powershell
   # Вариант через Планировщик задач (запуск при старте системы с наивысшими правами без UAC-окна)
   $action = New-ScheduledTaskAction -Execute "C:\Program Files\LibreHardwareMonitor\LibreHardwareMonitor.exe" -Argument "/minimized"
   $trigger = New-ScheduledTaskTrigger -AtStartup
   $principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
   Register-ScheduledTask -TaskName "LibreHardwareMonitorService" -Action $action -Trigger $trigger -Principal $principal
   Start-ScheduledTask -TaskName "LibreHardwareMonitorService"
   ```
3. В самом LibreHardwareMonitor включите публикацию WMI (`Options → Remote Web Server` не обязателен; WMI-провайдер `root\LibreHardwareMonitor` активен автоматически).
4. PulseView автоматически обнаружит пространство имён `root\LibreHardwareMonitor` и начнёт считывать температуры ядер CPU, чипсета и скорости вентиляторов без повышения собственных прав.
