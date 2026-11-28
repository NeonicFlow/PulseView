// Компактная кнопка копирования целого блока или таблицы (скопом) в шапке панели
import React, { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useThemeContext } from '../../contexts/ThemeContext'

interface CopyBlockButtonProps {
  getText: () => string
  label?: string
  copiedLabel?: string
}

export const CopyBlockButton: React.FC<CopyBlockButtonProps> = ({
  getText,
  label,
  copiedLabel
}) => {
  const { tr } = useThemeContext()
  const resolvedLabel = label ?? tr('Копировать всё', 'Copy all')
  const resolvedCopied = copiedLabel ?? tr('Скопировано', 'Copied')
  const [copied, setCopied] = useState(false)

  const handleCopy = async (): Promise<void> => {
    const text = getText()
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const el = document.createElement('textarea')
      el.value = text
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      try {
        document.execCommand('copy')
      } finally {
        document.body.removeChild(el)
      }
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <button
      type="button"
      className="btn"
      style={{ padding: '2px 8px', fontSize: 11 }}
      onClick={() => void handleCopy()}
      title={tr('Скопировать весь раздел в буфер обмена', 'Copy entire section to clipboard')}
    >
      {copied ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
      <span>{copied ? resolvedCopied : resolvedLabel}</span>
    </button>
  )
}
