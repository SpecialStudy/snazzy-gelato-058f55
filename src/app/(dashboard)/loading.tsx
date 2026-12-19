import { Skeleton } from '@/components/ui/primitives';

export default function DashboardLoading() {
  return (
    <div className="animate-fade" aria-busy="true" aria-label="Yuklanmoqda">
      {/* Greeting header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 sm:mb-6">
        <div className="space-y-2.5">
          <Skeleton className="h-3.5 w-28 rounded-full" />
          <Skeleton className="h-10 w-64 max-w-[70vw] rounded-xl" />
          <Skeleton className="h-4 w-72 max-w-[80vw] rounded-full" />
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Skeleton className="h-11 flex-1 rounded-xl sm:w-36" />
          <Skeleton className="h-11 flex-1 rounded-xl sm:w-36" />
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="rounded-2xl border border-border/80 bg-surface p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <Skeleton className="h-3.5 w-20 rounded-full" />
              <Skeleton className="size-10 rounded-2xl" />
            </div>
            <Skeleton className="mt-3 h-8 w-20 rounded-lg" />
            <Skeleton className="mt-2.5 h-3 w-24 rounded-full" />
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-2xl border border-border/80 bg-surface p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40 rounded-full" />
                <Skeleton className="h-3 w-24 rounded-full" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className="mt-5 h-56 w-full rounded-2xl" />
          </div>
        ))}
      </div>

      {/* Lists */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-border/80 bg-surface p-5 sm:p-6 lg:col-span-2">
          <Skeleton className="h-4 w-44 rounded-full" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="size-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-3/4 rounded-full" />
                  <Skeleton className="h-3 w-1/2 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-border/80 bg-surface p-5 sm:p-6">
          <Skeleton className="h-4 w-36 rounded-full" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
