// Компактная полоса загрузки с цветовой индикацией порогов
import React from 'react'

interface ProgressBarProps {
  value: number
  label?: string
  color?: string
  size?: 'sm' | 'md'
  showValue?: boolean
}

function getAutoColor(value: number): string {
  if (value >= 90) return 'var(--danger)'
  if (value >= 75) return 'var(--warning)'
  if (value >= 55) return '#d9a404'
  return 'var(--accent)'
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  label,
  color,
  size = 'md',
  showValue = true
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const barColor = color || getAutoColor(clamped)

  return (
    <div className="progress-bar-wrapper">
      {label && <span className="progress-bar-label">{label}</span>}
      <div className={`progress-bar ${size === 'sm' ? 'sm' : ''}`}>
        <div
          className="progress-bar-fill"
          style={{
            width: `${clamped}%`,
            backgroundColor: barColor
          }}
        />
      </div>
      {showValue && <span className="progress-bar-value">{clamped.toFixed(1)}%</span>}
    </div>
  )
}
