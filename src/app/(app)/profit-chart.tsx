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
 * Un solo eje: las tres series son pesos y comparten escala. (Dos escalas en la
 * misma gráfica es la forma más rápida de hacer que dos cosas incomparables
 * parezcan cruzarse.)
 *
 * La lectura que importa: la separación entre la línea de lo cobrado y la de lo
 * que Meta cree vendido ES tu problema de entregas.
 *
 * Los colores se toman de variables CSS, así que la gráfica sigue al tema sin
 * saber cuál está puesto. Cada paleta —clara y oscura— se validó por separado
 * contra su propia superficie.
 */

/**
 * Asignación de color con intención:
 *
 * · Confirmado — azul sólido y grueso. Es el dinero que existe.
 * · Proyectado — gris y punteado. Es una estimación de Meta, y el trazo
 *   discontinuo lo dice sin necesidad de leyenda. Darle verde sería peor que
 *   inútil: el verde se lee como «bueno» y esta es precisamente la cifra
 *   inflada. Además, el verde ya está reservado para el estado «positivo» del
 *   sistema, y reutilizarlo como serie rompe esa convención.
 * · Gasto — ámbar, como área de fondo.
 */
const SERIES = {
  confirmado: { color: 'var(--color-series-1)', label: 'Ingreso confirmado' },
  proyectado: { color: 'var(--color-ink-3)', label: 'Ingreso proyectado (Meta)' },
  gasto: { color: 'var(--color-series-3)', label: 'Gasto en anuncios' },
} as const

export interface ProfitPoint {
  date: string
  confirmado: number
  proyectado: number
  gasto: number
}

const compact = new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 })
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
    <div className="rounded-sm border border-rule bg-raised px-3 py-2 shadow-[0_4px_16px_rgba(20,20,20,0.08)]">
      <div className="eyebrow mb-1.5">{label}</div>
      <div className="space-y-1">
        {payload.map((entry) => {
          const key = String(entry.dataKey) as keyof typeof SERIES
          const series = SERIES[key]
          if (!series) return null
          return (
            <div key={key} className="flex items-center justify-between gap-5 text-[12px]">
              <span className="flex items-center gap-1.5 text-ink-2">
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: series.color }}
                  aria-hidden
                />
                {series.label}
              </span>
              <span className="figure font-medium text-ink">{full.format(entry.value ?? 0)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ProfitChart({ data }: { data: ProfitPoint[] }) {
  return (
    <div>
      {/* La gráfica es una imagen para tecnología asistiva: se le da un nombre y
          se remite a la tabla de datos que hay debajo, que es la versión
          navegable del mismo contenido (WCAG 1.1.1). */}
      <div
        role="img"
        aria-label="Gráfica de líneas: ingreso confirmado, ingreso proyectado por Meta y gasto en anuncios, día a día durante los últimos 30 días. Los mismos datos están en la tabla que sigue."
        className="h-[260px] w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -14 }}>
            <CartesianGrid stroke="var(--color-rule)" strokeDasharray="2 5" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: 'var(--color-ink-3)', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={{ stroke: 'var(--color-rule)' }}
              minTickGap={28}
            />
            <YAxis
              tick={{ fill: 'var(--color-ink-3)', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v: number) => compact.format(v)}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--color-ink-3)', strokeWidth: 1 }} />
            <Legend
              verticalAlign="top"
              align="left"
              height={26}
              iconType="circle"
              iconSize={7}
              formatter={(value: string) => (
                <span className="text-[11px] text-ink-2">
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
              strokeWidth={1.25}
              fill={SERIES.gasto.color}
              fillOpacity={0.07}
              isAnimationActive={false}
              activeDot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--color-paper)' }}
            />
            <Line
              type="monotone"
              dataKey="proyectado"
              stroke={SERIES.proyectado.color}
              strokeWidth={1.5}
              // Discontinua: es una estimación, no una medición. El trazo lo
              // comunica antes de que nadie lea la leyenda.
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
              activeDot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--color-paper)' }}
            />
            <Line
              type="monotone"
              dataKey="confirmado"
              stroke={SERIES.confirmado.color}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              activeDot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--color-paper)' }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Vista de tabla: identidad de serie sin depender del color, y lectura
          posible con lector de pantalla. */}
      <details className="mt-4 group">
        <summary className="cursor-pointer text-[12px] text-ink-3 transition-colors hover:text-ink-2">
          Ver los datos como tabla
        </summary>
        <div className="mt-3 max-h-60 overflow-auto">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-paper">
              <tr className="border-b border-rule">
                <th className="eyebrow px-2 pb-2 text-left font-normal">Día</th>
                <th className="eyebrow px-2 pb-2 text-right font-normal">Confirmado</th>
                <th className="eyebrow px-2 pb-2 text-right font-normal">Proyectado</th>
                <th className="eyebrow px-2 pb-2 text-right font-normal">Gasto</th>
              </tr>
            </thead>
            <tbody className="text-ink-2">
              {data.map((row) => (
                <tr key={row.date} className="border-b border-rule-soft">
                  <td className="figure px-2 py-1.5">{row.date}</td>
                  <td className="figure px-2 py-1.5 text-right">{full.format(row.confirmado)}</td>
                  <td className="figure px-2 py-1.5 text-right">{full.format(row.proyectado)}</td>
                  <td className="figure px-2 py-1.5 text-right">{full.format(row.gasto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
