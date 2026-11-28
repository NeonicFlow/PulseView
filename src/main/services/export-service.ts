// Сервис экспорта системного отчёта в JSON и PDF
import { BrowserWindow, dialog } from 'electron'
import fs from 'fs/promises'

export class ExportService {
  /** Экспортировать полный снимок состояния системы в JSON-файл */
  static async exportJson(
    parentWindow: BrowserWindow,
    data: Record<string, unknown>
  ): Promise<{ success: boolean; filePath?: string }> {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const result = await dialog.showSaveDialog(parentWindow, {
        title: 'Экспорт системного отчёта (JSON)',
        defaultPath: `PulseView-Report-${timestamp}.json`,
        filters: [{ name: 'JSON файлы', extensions: ['json'] }]
      })

      if (result.canceled || !result.filePath) {
        return { success: false }
      }

      const payload = {
        exportedAt: new Date().toISOString(),
        generator: 'PulseView',
        ...data
      }

      await fs.writeFile(result.filePath, JSON.stringify(payload, null, 2), 'utf-8')
      return { success: true, filePath: result.filePath }
    } catch (err) {
      console.error('Ошибка экспорта JSON:', err)
      return { success: false }
    }
  }

  /** Экспортировать текущее представление окна или отчёт в PDF через Chromium printToPDF */
  static async exportPdf(
    parentWindow: BrowserWindow,
    reportHtml: string
  ): Promise<{ success: boolean; filePath?: string }> {
    let printWindow: BrowserWindow | null = null
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const result = await dialog.showSaveDialog(parentWindow, {
        title: 'Экспорт системного отчёта (PDF)',
        defaultPath: `PulseView-Report-${timestamp}.pdf`,
        filters: [{ name: 'PDF документы', extensions: ['pdf'] }]
      })

      if (result.canceled || !result.filePath) {
        return { success: false }
      }

      // Создаём скрытое окно для рендеринга печатной версии отчёта
      printWindow = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false
        }
      })

      await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(reportHtml)}`)
      const pdfBuffer = await printWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }
      })

      await fs.writeFile(result.filePath, pdfBuffer)
      return { success: true, filePath: result.filePath }
    } catch (err) {
      console.error('Ошибка экспорта PDF:', err)
      return { success: false }
    } finally {
      if (printWindow && !printWindow.isDestroyed()) {
        printWindow.close()
      }
    }
  }

  /** Сохранить CSV-лог телеметрии датчиков в файл */
  static async exportCsv(
    parentWindow: BrowserWindow,
    csvContent: string
  ): Promise<{ success: boolean; filePath?: string }> {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const result = await dialog.showSaveDialog(parentWindow, {
        title: 'Сохранить лог датчиков (CSV)',
        defaultPath: `PulseView-Sensors-${timestamp}.csv`,
        filters: [{ name: 'CSV таблицы', extensions: ['csv'] }]
      })

      if (result.canceled || !result.filePath) {
        return { success: false }
      }

      // Добавляем UTF-8 BOM, чтобы Excel корректно открывал кириллицу
      await fs.writeFile(result.filePath, '\uFEFF' + csvContent, 'utf-8')
      return { success: true, filePath: result.filePath }
    } catch (err) {
      console.error('Ошибка экспорта CSV:', err)
      return { success: false }
    }
  }
}
