// Компактный цветовой бейдж для статусов и категорий устройств
import React from 'react'

export type BadgeVariant = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent'

interface StatusBadgeProps {
  label: string
  variant?: BadgeVariant
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  variant = 'neutral'
}) => {
  return <span className={`badge badge-${variant}`}>{label}</span>
}
