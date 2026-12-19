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
  borderRadius: 10,
  fontSize: 12,
  color: 'var(--foreground)',
  boxShadow: '0 8px 24px -12px rgb(0 0 0 / 0.35)',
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
}: {
  counts: Record<TaskStatus, number>;
  labels: Record<TaskStatus, string>;
  emptyLabel: string;
}) {
  const data = (Object.keys(counts) as TaskStatus[])
    .filter((status) => counts[status] > 0)
    .map((status) => ({ status, name: labels[status], value: counts[status] }));

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">{emptyLabel}</div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="58%"
            outerRadius="82%"
            paddingAngle={2}
            stroke="var(--surface)"
            strokeWidth={2}
          >
            {data.map((entry) => (
              <Cell key={entry.status} fill={STATUS_COLORS[entry.status]} />
            ))}
          </Pie>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
        </PieChart>
      </ResponsiveContainer>
      <div className="-mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1.5 px-2">
        {data.map((entry) => (
          <span key={entry.status} className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <span
              className="size-2 rounded-full"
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
              <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="assignedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            labelFormatter={(value) => shortDate(String(value))}
          />
          <Area
            type="monotone"
            dataKey="assigned"
            name={labels.assigned}
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill="url(#assignedFill)"
          />
          <Area
            type="monotone"
            dataKey="completed"
            name={labels.completed}
            stroke="var(--chart-2)"
            strokeWidth={2}
            fill="url(#completedFill)"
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
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={2}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} width={36} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(value) => shortDate(String(value))} />
          <Bar dataKey="present" name={labels.present} fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="late" name={labels.late} fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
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
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" domain={[0, 100]} tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="score" name={labels.score} fill="var(--chart-1)" radius={[0, 4, 4, 0]} barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
