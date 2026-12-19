'use client';

import dynamic from 'next/dynamic';

function ChartSkeleton({ round = false }: { round?: boolean }) {
  return (
    <div className="flex h-64 w-full items-center justify-center" aria-hidden>
      <div
        className={
          round
            ? 'size-40 animate-pulse rounded-full bg-surface-3'
            : 'h-48 w-full animate-pulse rounded-2xl bg-surface-3/70'
        }
      />
    </div>
  );
}

// Recharts is heavy; load it only once the dashboard is interactive so the
// first paint and hydration stay fast on mobile devices.
export const TaskStatusDonut = dynamic(
  () => import('./dashboard-charts').then((mod) => mod.TaskStatusDonut),
  { ssr: false, loading: () => <ChartSkeleton round /> },
);

export const TaskTrendChart = dynamic(
  () => import('./dashboard-charts').then((mod) => mod.TaskTrendChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

export const AttendanceTrendChart = dynamic(
  () => import('./dashboard-charts').then((mod) => mod.AttendanceTrendChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

export const StoreComparisonChart = dynamic(
  () => import('./dashboard-charts').then((mod) => mod.StoreComparisonChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);
