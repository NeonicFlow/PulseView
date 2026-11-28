; Пользовательский макрос NSIS для автоматической установки драйвера PawnIO и регистрации службы датчиков при установке PulseView
!macro customInstall
  ; Проверяем, установлен ли уже подписанный драйвер PawnIO
  IfFileExists "$PROGRAMFILES64\PawnIO\PawnIO.sys" skipPawnIo 0
    IfFileExists "$INSTDIR\resources\assets\lhm\PawnIO_setup.exe" 0 skipPawnIo
      ExecWait '"$INSTDIR\resources\assets\lhm\PawnIO_setup.exe" -install'
  skipPawnIo:

  ; Регистрируем задачу автозапуска встроенного сенсорного моста без повторных запросов UAC
  IfFileExists "$INSTDIR\resources\assets\lhm\PulseViewSensors.exe" 0 skipSensorsTask
    nsExec::ExecToLog 'schtasks.exe /Create /TN "PulseViewSensorsBridge" /SC ONLOGON /RL HIGHEST /TR "\"$INSTDIR\resources\assets\lhm\PulseViewSensors.exe\" --port 47891 --service" /F'
    nsExec::ExecToLog 'schtasks.exe /Run /TN "PulseViewSensorsBridge"'
  skipSensorsTask:
  ; Обновляем кэш иконок Проводника Windows для ярлыка на рабочем столе
  nsExec::ExecToLog 'ie4uinit.exe -show'
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -Command "try { Invoke-RestMethod -Uri http://127.0.0.1:47891/shutdown -Method Post -TimeoutSec 1 } catch {}"'
  nsExec::ExecToLog 'taskkill.exe /F /IM PresentMon.exe'
  nsExec::ExecToLog 'taskkill.exe /F /IM PulseViewSensors.exe'
  nsExec::ExecToLog 'schtasks.exe /Delete /TN "PulseViewSensorsBridge" /F'
!macroend
