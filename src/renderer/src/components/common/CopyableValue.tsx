// Компонент для отображения текстовых/технических значений с удобным копированием в буфер обмена
import React, { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useThemeContext } from '../../contexts/ThemeContext'

interface CopyableValueProps {
  value: string | number | undefined | null
  display?: React.ReactNode
  mono?: boolean
  title?: string
  className?: string
}

export const CopyableValue: React.FC<CopyableValueProps> = ({
  value,
  display,
  mono = true,
  title,
  className = ''
}) => {
  const { tr } = useThemeContext()
  const resolvedTitle = title ?? tr('Нажмите, чтобы скопировать', 'Click to copy')
  const [copied, setCopied] = useState(false)
  const textValue = value !== undefined && value !== null ? String(value) : 'N/A'
  const isCopyable = Boolean(textValue && textValue !== 'N/A' && textValue !== '—')

  const handleCopy = async (e: React.MouseEvent): Promise<void> => {
    e.stopPropagation()
    if (!isCopyable) return
    try {
      await navigator.clipboard.writeText(textValue)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      // Fallback через временный textarea при ограничении буфера
      const el = document.createElement('textarea')
      el.value = textValue
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      try {
        document.execCommand('copy')
        setCopied(true)
        setTimeout(() => setCopied(false), 1400)
      } finally {
        document.body.removeChild(el)
      }
    }
  }

  return (
    <span className={`copyable-wrap ${mono ? 'mono' : ''} ${className}`}>
      <span className="copyable-text">{display ?? textValue}</span>
      {isCopyable && (
        <button
          type="button"
          className={`copyable-btn ${copied ? 'copied' : ''}`}
          onClick={(e) => void handleCopy(e)}
          title={copied ? tr('Скопировано!', 'Copied!') : `${resolvedTitle}: ${textValue}`}
          aria-label={`${tr('Копировать', 'Copy')} ${textValue}`}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </button>
      )}
    </span>
  )
}
