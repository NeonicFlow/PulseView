// Компактный график (sparkline / линейный график с сеткой и tooltip) на базе Recharts
import React from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  YAxis
} from 'recharts'

interface MiniChartProps {
  data: number[]
  color?: string
  height?: number
  showGrid?: boolean
  label?: string
  suffix?: string
  domain?: [number | 'auto', number | 'auto']
}

export const MiniChart: React.FC<MiniChartProps> = ({
  data,
  color = '#0078d4',
  height = 48,
  showGrid = true,
  label,
  suffix = '%',
  domain = [0, 100]
}) => {
  const chartData = (data.length > 0 ? data : [0]).map((value, index) => ({
    index,
    value
  }))

  const lastValue = data.length > 0 ? data[data.length - 1] : 0

  return (
    <div style={{ width: '100%' }}>
      {label && (
        <div className="flex justify-between items-center mb-4">
          <span className="label">{label}</span>
          <span className="mono" style={{ fontSize: 12, fontWeight: 600, color }}>
            {lastValue.toFixed(1)}
            {suffix}
          </span>
        </div>
      )}
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
            {showGrid && (
              <CartesianGrid
                stroke="var(--border-light)"
                strokeDasharray="2 2"
                vertical={false}
              />
            )}
            <YAxis domain={domain} hide />
            <Tooltip
              formatter={(val: number) => [`${Number(val).toFixed(1)}${suffix}`, label || 'Значение']}
              labelFormatter={() => ''}
              contentStyle={{
                backgroundColor: 'var(--bg-secondary)',
                borderColor: 'var(--border-color)',
                fontSize: 11,
                padding: '3px 8px'
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={color}
              strokeWidth={1.5}
              fill={color}
              fillOpacity={0.14}
              isAnimationActive={false}
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
