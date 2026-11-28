// Аватар пользователя Windows с аккуратной профессиональной заглушкой (инициалы + силуэт), если фото не задано
import React, { useState } from 'react'

interface UserAvatarProps {
  avatarUrl?: string
  fullName?: string
  username?: string
  size?: number
}

function getInitials(fullName?: string, username?: string): string {
  const source = (fullName || username || 'PC').trim()
  const words = source.split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  fullName,
  username,
  size = 48
}) => {
  const [imgFailed, setImgFailed] = useState(false)
  const hasValidPhoto = Boolean(avatarUrl && !imgFailed)
  const initials = getInitials(fullName, username)

  if (hasValidPhoto) {
    return (
      <img
        src={avatarUrl}
        alt={fullName || username || 'User'}
        className="user-avatar-img"
        style={{ width: size, height: size }}
        onError={() => setImgFailed(true)}
      />
    )
  }

  return (
    <div
      className="user-avatar-placeholder"
      style={{ width: size, height: size }}
      title={fullName || username}
      aria-label={`Аватар ${fullName || username || 'пользователя'}`}
    >
      <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id="pvAvatarBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="rgba(0, 120, 212, 0.20)" />
            <stop offset="100%" stopColor="rgba(0, 120, 212, 0.06)" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="6" fill="url(#pvAvatarBg)" />
        {/* Едва заметный силуэт профиля на фоне монограммы */}
        <circle cx="24" cy="17" r="7" fill="rgba(0, 120, 212, 0.14)" />
        <path
          d="M11 41c0-6.5 5.8-11 13-11s13 4.5 13 11"
          fill="rgba(0, 120, 212, 0.14)"
        />
        <text
          x="24"
          y="29"
          textAnchor="middle"
          fill="var(--accent)"
          fontSize="15"
          fontWeight="700"
          fontFamily="var(--font-ui)"
          letterSpacing="0.5"
        >
          {initials}
        </text>
      </svg>
    </div>
  )
}
