'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TaskStatus } from '@/lib/types';

const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 14,
  fontSize: 12,
  color: 'var(--foreground)',
  boxShadow: '0 18px 40px -18px rgb(0 0 0 / 0.45)',
} as const;

const AXIS_TICK = { fill: 'var(--muted)', fontSize: 11 } as const;

export const STATUS_COLORS: Record<TaskStatus, string> = {
  new: 'var(--chart-6)',
  accepted: 'var(--chart-1)',
  in_progress: 'var(--chart-5)',
  submitted: 'var(--chart-3)',
  approved: 'var(--chart-2)',
  rejected: 'var(--chart-4)',
  overdue: '#ef4444',
  cancelled: 'var(--muted)',
};

function shortDate(date: string): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

export function TaskStatusDonut({
  counts,
  labels,
  emptyLabel,
  totalLabel,
}: {
  counts: Record<TaskStatus, number>;
  labels: Record<TaskStatus, string>;
  emptyLabel: string;
  totalLabel?: string;
}) {
  const data = (Object.keys(counts) as TaskStatus[])
    .filter((status) => counts[status] > 0)
    .map((status) => ({ status, name: labels[status], value: counts[status] }));
  const total = data.reduce((sum, entry) => sum + entry.value, 0);

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">{emptyLabel}</div>
    );
  }

  return (
    <div className="w-full">
      <div className="relative h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="64%"
              outerRadius="88%"
              paddingAngle={3}
              cornerRadius={6}
              stroke="none"
            >
              {data.map((entry) => (
                <Cell key={entry.status} fill={STATUS_COLORS[entry.status]} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl leading-none font-bold tracking-[-0.04em] tabular-nums">{total}</span>
          {totalLabel && <span className="mt-1 text-[11px] font-medium text-muted">{totalLabel}</span>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-x-3.5 gap-y-1.5 px-2">
        {data.map((entry) => (
          <span key={entry.status} className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <span
              className="size-2.5 rounded-full"
              style={{ background: STATUS_COLORS[entry.status] }}
              aria-hidden
            />
            {entry.name}
            <span className="font-semibold text-foreground">{entry.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function TaskTrendChart({
  data,
  labels,
}: {
  data: Array<{ date: string; completed: number; assigned: number }>;
  labels: { completed: string; assigned: string };
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="completedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="assignedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.24} />
              <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="4 6" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={36}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            cursor={{ stroke: 'var(--border-strong)', strokeDasharray: '4 4' }}
            labelFormatter={(value) => shortDate(String(value))}
          />
          <Area
            type="monotone"
            dataKey="assigned"
            name={labels.assigned}
            stroke="var(--chart-2)"
            strokeWidth={2.5}
            fill="url(#assignedFill)"
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="completed"
            name={labels.completed}
            stroke="var(--chart-1)"
            strokeWidth={2.5}
            fill="url(#completedFill)"
            activeDot={{ r: 4 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AttendanceTrendChart({
  data,
  labels,
}: {
  data: Array<{ date: string; present: number; late: number }>;
  labels: { present: string; late: string };
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
          barGap={4}
          barCategoryGap="28%"
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray="4 6" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={36}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            cursor={{ fill: 'var(--surface-3)', opacity: 0.5 }}
            labelFormatter={(value) => shortDate(String(value))}
          />
          <Bar dataKey="present" name={labels.present} fill="var(--chart-1)" radius={[8, 8, 8, 8]} maxBarSize={14} />
          <Bar dataKey="late" name={labels.late} fill="var(--chart-3)" radius={[8, 8, 8, 8]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StoreComparisonChart({
  data,
  labels,
}: {
  data: Array<{ name: string; score: number; completed: number; overdue: number }>;
  labels: { score: string; completed: string; overdue: string };
}) {
  if (data.length === 0) {
    return <div className="flex h-64 items-center justify-center text-sm text-muted">—</div>;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray="4 6" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 100]}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            cursor={{ fill: 'var(--surface-3)', opacity: 0.45 }}
          />
          <Bar
            dataKey="score"
            name={labels.score}
            fill="var(--chart-1)"
            radius={[8, 8, 8, 8]}
            barSize={16}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
