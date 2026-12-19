import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import type { ReactNode } from 'react';

// Chart styling: recessive grid/axes, thin marks, text in text inks, tooltips on every chart.
export const AXIS = { stroke: 'rgb(var(--slate-600))', tick: { fill: 'rgb(var(--slate-400))', fontSize: 11 }, tickLine: false, axisLine: { stroke: 'rgb(var(--navy-700))' } };
export const GRID = <CartesianGrid stroke="rgb(var(--navy-700))" strokeDasharray="0" vertical={false} />;

function TipBox({ title, rows }: { title?: ReactNode; rows: { label: string; value: ReactNode; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-navy-600 bg-navy-850 px-3 py-2 text-xs shadow-xl">
      {title && <div className="mb-1 font-medium text-slate-200">{title}</div>}
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-slate-300">
          {r.color && <span className="h-2 w-2 rounded-sm" style={{ background: r.color }} />}{r.label}<span className="ml-auto pl-4 font-medium text-strong">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tip = (titleKey?: string) => ({ active, payload, label }: any) =>
  active && payload?.length ? <TipBox title={titleKey ? payload[0].payload[titleKey] : label} rows={payload.map((p: any) => ({ label: p.name, value: p.value, color: p.color || p.payload.fill }))} /> : null;

export function HBarChart({ data, color = 'rgb(var(--accent))', height = 220 }: { data: { label: string; value: number; color?: string }[]; color?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={6}>
        <XAxis type="number" allowDecimals={false} {...AXIS} />
        <YAxis type="category" dataKey="label" width={140} {...AXIS} axisLine={false} />
        <Tooltip cursor={{ fill: 'rgb(var(--slate-400) / 0.08)' }} content={tip()} />
        <Bar dataKey="value" name="Open findings" radius={[0, 4, 4, 0]} maxBarSize={18}>
          {data.map((d) => <Cell key={d.label} fill={d.color || color} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ScoreLine({ data, height = 220 }: { data: { label: string; score: number; name: string }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: -16, right: 12, top: 8, bottom: 0 }}>
        {GRID}
        <XAxis dataKey="label" {...AXIS} />
        <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} {...AXIS} />
        <Tooltip cursor={{ stroke: 'rgb(var(--slate-600))' }} content={tip('name')} />
        <Line type="monotone" dataKey="score" name="Score" stroke="rgb(var(--accent))" strokeWidth={2} dot={{ r: 4, fill: 'rgb(var(--accent))', stroke: 'rgb(var(--navy-900))', strokeWidth: 2 }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ActivityBars({ data, height = 220 }: { data: { label: string; completed: number; failed: number; other: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -16, right: 12, top: 8, bottom: 0 }}>
        {GRID}
        <XAxis dataKey="label" {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip cursor={{ fill: 'rgb(var(--slate-400) / 0.08)' }} content={tip()} />
        <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11, color: 'rgb(var(--slate-400))' }} />
        <Bar dataKey="completed" name="Completed" stackId="a" fill="rgb(var(--accent))" maxBarSize={22} stroke="rgb(var(--navy-900))" strokeWidth={2} />
        <Bar dataKey="failed" name="Failed" stackId="a" fill="rgb(var(--sev-critical))" maxBarSize={22} stroke="rgb(var(--navy-900))" strokeWidth={2} />
        <Bar dataKey="other" name="Cancelled / in progress" stackId="a" fill="rgb(var(--slate-500))" maxBarSize={22} radius={[4, 4, 0, 0]} stroke="rgb(var(--navy-900))" strokeWidth={2} />
      </BarChart>
    </ResponsiveContainer>
  );
}
