'use client'

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

/**
 * Ingreso confirmado vs. proyectado, con el gasto publicitario debajo.
 *
 * Un solo eje: las tres series son pesos, así que comparten escala. (Dos ejes
 * distintos en la misma gráfica es la forma más rápida de hacer que dos cosas
 * incomparables parezcan cruzarse.)
 *
 * La lectura que importa: la separación entre la línea verde (lo que cobraste)
 * y la azul (lo que Meta cree que vendiste) ES tu problema de entregas. Si las
 * dos líneas se abren, estás escalando sobre un número que no existe.
 *
 * Paleta validada para superficie oscura #14171d — banda de luminosidad, croma,
 * separación CVD (ΔE 25.7 deutan) y contraste ≥3:1.
 */

const SERIES = {
  confirmado: { color: '#1aa86c', label: 'Ingreso confirmado' },
  proyectado: { color: '#4f7cff', label: 'Ingreso proyectado (Meta)' },
  gasto: { color: '#bb8028', label: 'Gasto en anuncios' },
} as const

export interface ProfitPoint {
  date: string
  confirmado: number
  proyectado: number
  gasto: number
}

const compact = new Intl.NumberFormat('es-MX', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const full = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
})

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: { dataKey?: string | number; value?: number }[]
  label?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-line bg-surface-2 px-3 py-2 shadow-lg">
      <div className="mb-1 text-[11px] font-medium text-ink-dim">{label}</div>
      {payload.map((entry) => {
        const key = String(entry.dataKey) as keyof typeof SERIES
        const series = SERIES[key]
        if (!series) return null
        return (
          <div key={key} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-ink-dim">
              <span
                className="size-2 rounded-[2px]"
                style={{ background: series.color }}
                aria-hidden
              />
              {series.label}
            </span>
            <span className="numeric font-medium text-ink">{full.format(entry.value ?? 0)}</span>
          </div>
        )
      })}
    </div>
  )
}

export function ProfitChart({ data }: { data: ProfitPoint[] }) {
  return (
    <div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid stroke="#262c37" strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: '#656e7d', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: '#262c37' }}
              minTickGap={24}
            />
            <YAxis
              tick={{ fill: '#656e7d', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={52}
              tickFormatter={(v: number) => compact.format(v)}
            />
            <Tooltip
              content={<ChartTooltip />}
              cursor={{ stroke: '#3a4250', strokeWidth: 1 }}
            />
            <Legend
              verticalAlign="top"
              align="left"
              height={28}
              iconType="square"
              iconSize={8}
              formatter={(value: string) => (
                <span className="text-[11px] text-ink-dim">
                  {SERIES[value as keyof typeof SERIES]?.label ?? value}
                </span>
              )}
            />

            {/* El gasto va como área al fondo: es el suelo contra el que se leen
                los ingresos, no una serie que compita por atención. */}
            <Area
              type="monotone"
              dataKey="gasto"
              stroke={SERIES.gasto.color}
              strokeWidth={1.5}
              fill={SERIES.gasto.color}
              fillOpacity={0.12}
              activeDot={{ r: 4, strokeWidth: 2, stroke: '#14171d' }}
            />
            <Line
              type="monotone"
              dataKey="proyectado"
              stroke={SERIES.proyectado.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: '#14171d' }}
            />
            <Line
              type="monotone"
              dataKey="confirmado"
              stroke={SERIES.confirmado.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: '#14171d' }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Vista de tabla: identidad de serie sin depender del color, y lectura
          posible con lector de pantalla. */}
      <details className="mt-3 group">
        <summary className="cursor-pointer text-[11px] text-ink-faint hover:text-ink-dim">
          Ver los datos como tabla
        </summary>
        <div className="mt-2 max-h-56 overflow-auto rounded border border-line-soft">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface-2 text-ink-dim">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Día</th>
                <th className="px-2 py-1.5 text-right font-medium">Confirmado</th>
                <th className="px-2 py-1.5 text-right font-medium">Proyectado</th>
                <th className="px-2 py-1.5 text-right font-medium">Gasto</th>
              </tr>
            </thead>
            <tbody className="text-ink-dim">
              {data.map((row) => (
                <tr key={row.date} className="border-t border-line-soft">
                  <td className="px-2 py-1">{row.date}</td>
                  <td className="numeric px-2 py-1 text-right">{full.format(row.confirmado)}</td>
                  <td className="numeric px-2 py-1 text-right">{full.format(row.proyectado)}</td>
                  <td className="numeric px-2 py-1 text-right">{full.format(row.gasto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
