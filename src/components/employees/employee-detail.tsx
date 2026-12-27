'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  Play,
  Power,
  TrendingUp,
} from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { ActionMenu } from '@/components/ui/action-menu';
import { Badge, PRIORITY_TONE, TASK_STATUS_TONE } from '@/components/ui/badge';
import {
  Avatar,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/primitives';
import { sendPasswordResetAction, setUserActiveAction } from '@/actions/employees';
import { formatDate, formatDateTime, formatDuration, formatPercent, formatTime } from '@/lib/format';
import { displayStatusAsTaskStatus, displayTaskStatus } from '@/lib/task-status';
import type { AttendanceDaily, PerformanceRecord, Task, UserRole } from '@/lib/types';

export interface EmployeeDetailData {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  storeNames: string[];
  tasks: Array<Pick<Task, 'id' | 'title' | 'status' | 'priority' | 'deadline' | 'completed_at'>>;
  attendance: Array<
    Pick<
      AttendanceDaily,
      | 'id'
      | 'work_date'
      | 'store_name'
      | 'timezone'
      | 'check_in_time'
      | 'check_out_time'
      | 'worked_minutes'
      | 'is_late'
      | 'is_early_leave'
    >
  >;
  performance: Array<
    Pick<
      PerformanceRecord,
      | 'id'
      | 'period_start'
      | 'period_end'
      | 'performance_score'
      | 'completed_tasks'
      | 'overdue_tasks'
      | 'attendance_days'
      | 'late_days'
    >
  >;
}

export function EmployeeDetailView({ employee }: { employee: EmployeeDetailData }) {
  const { t, locale } = useI18n();

  return (
    <div>
      <Link
        href="/employees"
        className="mb-2 inline-flex h-11 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        {t('employees.backToList')}
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={employee.fullName} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-[1.7rem]">
              {employee.fullName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Badge tone={employee.role === 'store_admin' ? 'primary' : 'neutral'}>
                {t(`roles.${employee.role}`)}
              </Badge>
              <Badge tone={employee.isActive ? 'success' : 'neutral'}>
                {employee.isActive ? t('common.active') : t('common.inactive')}
              </Badge>
            </div>
          </div>
        </div>
        <ActionMenu
          label={t('common.moreActions')}
          items={[
            {
              key: 'reset-password',
              label: t('employees.sendPasswordReset'),
              icon: KeyRound,
              action: () => sendPasswordResetAction({ userId: employee.id }),
              successMessage: t('employees.passwordResetSent'),
            },
            {
              key: 'status',
              label: employee.isActive ? t('employees.deactivate') : t('employees.activate'),
              icon: Power,
              tone: employee.isActive ? 'danger' : 'success',
              action: () =>
                setUserActiveAction({ userId: employee.id, isActive: !employee.isActive }),
              confirmTitle: employee.isActive
                ? t('employees.deactivate')
                : t('employees.activate'),
              confirmMessage: employee.isActive
                ? t('employees.deactivateConfirm')
                : t('employees.activateConfirm'),
              confirmLabel: employee.isActive
                ? t('employees.deactivate')
                : t('employees.activate'),
              confirmVariant: employee.isActive ? 'danger' : 'success',
              successMessage: employee.isActive
                ? t('employees.deactivated')
                : t('employees.activated'),
            },
          ]}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('employees.taskHistory')}</CardTitle>
                <CardDescription>{t('tasks.subtitle')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {employee.tasks.length === 0 ? (
                <p className="py-4 text-sm text-muted">{t('employees.noTasks')}</p>
              ) : (
                <>
                  <ul className="divide-y divide-border md:hidden">
                    {employee.tasks.map((task) => {
                      const status = displayTaskStatus(task);
                      return (
                        <li key={task.id} className="py-3 first:pt-0 last:pb-0">
                          <Link
                            href={`/tasks/${task.id}`}
                            className="font-medium break-words hover:text-primary"
                          >
                            {task.title}
                          </Link>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Badge tone={TASK_STATUS_TONE[displayStatusAsTaskStatus(status)]}>
                              {t(`statuses.${status}`)}
                            </Badge>
                            <Badge tone={PRIORITY_TONE[task.priority]}>
                              {t(`priorities.${task.priority}`)}
                            </Badge>
                          </div>
                          <p className="mt-1.5 text-[11px] text-muted">
                            {t('tasks.deadline')}: {formatDateTime(task.deadline, locale)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-muted">
                        <tr>
                          <th className="pb-2 pr-3 font-medium">{t('tasks.taskTitle')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('common.status')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('tasks.priority')}</th>
                          <th className="pb-2 font-medium">{t('tasks.deadline')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {employee.tasks.map((task) => {
                          const status = displayTaskStatus(task);
                          return (
                            <tr key={task.id}>
                              <td className="py-2.5 pr-3">
                                <Link
                                  href={`/tasks/${task.id}`}
                                  className="font-medium hover:text-primary"
                                >
                                  {task.title}
                                </Link>
                              </td>
                              <td className="py-2.5 pr-3">
                                <Badge tone={TASK_STATUS_TONE[displayStatusAsTaskStatus(status)]}>
                                  {t(`statuses.${status}`)}
                                </Badge>
                              </td>
                              <td className="py-2.5 pr-3">
                                <Badge tone={PRIORITY_TONE[task.priority]}>
                                  {t(`priorities.${task.priority}`)}
                                </Badge>
                              </td>
                              <td className="py-2.5 text-xs text-muted whitespace-nowrap">
                                {formatDateTime(task.deadline, locale)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('employees.attendanceHistory')}</CardTitle>
                <CardDescription>{t('attendance.subtitle')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {employee.attendance.length === 0 ? (
                <p className="py-4 text-sm text-muted">{t('employees.noAttendance')}</p>
              ) : (
                <>
                  <ul className="divide-y divide-border md:hidden">
                    {employee.attendance.map((row) => (
                      <li key={row.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold">
                            {formatDate(`${row.work_date}T12:00:00Z`, locale, row.timezone)}
                          </p>
                          <span className="text-xs text-muted">{row.store_name}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                          <span>
                            {t('attendance.checkIn')}:{' '}
                            <strong className="font-medium text-foreground">
                              {formatTime(row.check_in_time, locale, row.timezone)}
                            </strong>
                          </span>
                          <span>
                            {t('attendance.checkOut')}:{' '}
                            <strong className="font-medium text-foreground">
                              {row.check_out_time
                                ? formatTime(row.check_out_time, locale, row.timezone)
                                : t('attendance.notCheckedOut')}
                            </strong>
                          </span>
                          <span>
                            {t('attendance.worked')}: {formatDuration(row.worked_minutes)}
                          </span>
                        </div>
                        {(row.is_late || row.is_early_leave) && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {row.is_late && (
                              <Badge tone="warning">{t('attendance.late')}</Badge>
                            )}
                            {row.is_early_leave && (
                              <Badge tone="warning">{t('attendance.earlyLeave')}</Badge>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-muted">
                        <tr>
                          <th className="pb-2 pr-3 font-medium">{t('attendance.date')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('common.store')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('attendance.checkIn')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('attendance.checkOut')}</th>
                          <th className="pb-2 font-medium">{t('attendance.worked')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {employee.attendance.map((row) => (
                          <tr key={row.id}>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {formatDate(`${row.work_date}T12:00:00Z`, locale, row.timezone)}
                            </td>
                            <td className="py-2.5 pr-3 text-xs text-muted">{row.store_name}</td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {formatTime(row.check_in_time, locale, row.timezone)}
                              {row.is_late && (
                                <Badge tone="warning" className="ml-1.5">
                                  {t('attendance.late')}
                                </Badge>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {row.check_out_time
                                ? formatTime(row.check_out_time, locale, row.timezone)
                                : t('attendance.notCheckedOut')}
                              {row.is_early_leave && (
                                <Badge tone="warning" className="ml-1.5">
                                  {t('attendance.earlyLeave')}
                                </Badge>
                              )}
                            </td>
                            <td className="py-2.5 text-xs text-muted whitespace-nowrap">
                              {formatDuration(row.worked_minutes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('employees.performance')}</CardTitle>
                <CardDescription>{t('performance.formulaNote')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {employee.performance.length === 0 ? (
                <p className="py-4 text-sm text-muted">{t('employees.noPerformance')}</p>
              ) : (
                <>
                  <ul className="divide-y divide-border md:hidden">
                    {employee.performance.map((record) => (
                      <li key={record.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold">
                            {record.period_start} – {record.period_end}
                          </p>
                          <Badge tone="primary">
                            {formatPercent(Number(record.performance_score), locale, 1)}
                          </Badge>
                        </div>
                        <dl className="mt-2 grid grid-cols-4 gap-1.5 rounded-2xl border border-border bg-surface-2 px-2 py-2 text-center">
                          <div>
                            <dt className="text-[10px] leading-tight text-muted">
                              {t('performance.completedTasks')}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                              {record.completed_tasks}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[10px] leading-tight text-muted">
                              {t('performance.overdueTasks')}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                              {record.overdue_tasks}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[10px] leading-tight text-muted">
                              {t('performance.attendanceDays')}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                              {record.attendance_days}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[10px] leading-tight text-muted">
                              {t('performance.lateDays')}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                              {record.late_days}
                            </dd>
                          </div>
                        </dl>
                      </li>
                    ))}
                  </ul>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-muted">
                        <tr>
                          <th className="pb-2 pr-3 font-medium">{t('performance.period')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('performance.score')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('performance.completedTasks')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('performance.overdueTasks')}</th>
                          <th className="pb-2 pr-3 font-medium">{t('performance.attendanceDays')}</th>
                          <th className="pb-2 font-medium">{t('performance.lateDays')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {employee.performance.map((record) => (
                          <tr key={record.id}>
                            <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                              {record.period_start} – {record.period_end}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold tabular-nums">
                              {formatPercent(Number(record.performance_score), locale, 1)}
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums">{record.completed_tasks}</td>
                            <td className="py-2.5 pr-3 tabular-nums">{record.overdue_tasks}</td>
                            <td className="py-2.5 pr-3 tabular-nums">{record.attendance_days}</td>
                            <td className="py-2.5 tabular-nums">{record.late_days}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('employees.accountInfo')}</CardTitle>
                <CardDescription>{t('employees.memberSince')}: {formatDate(employee.createdAt, locale)}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <Mail className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div className="min-w-0">
                  <p className="text-xs text-muted">{t('employees.email')}</p>
                  <p className="break-all font-medium">{employee.email}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('employees.phone')}</p>
                  <p className="font-medium">{employee.phone ?? t('common.notAvailable')}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div>
                  <p className="text-xs text-muted">{t('employees.storeAccess')}</p>
                  <p className="font-medium">
                    {employee.storeNames.length > 0
                      ? employee.storeNames.join(', ')
                      : t('employees.notAssigned')}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('dashboard.storeSnapshot')}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted">
              <div className="flex items-center gap-2">
                <CalendarClock className="size-4" aria-hidden />
                <span>
                  {t('employees.activeTasks')}:{' '}
                  {employee.tasks.filter((task) =>
                    ['new', 'accepted', 'in_progress', 'rejected', 'overdue'].includes(task.status),
                  ).length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Play className="size-4" aria-hidden />
                <span>
                  {t('employees.completedTasks')}:{' '}
                  {employee.tasks.filter((task) => task.status === 'approved').length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-4" aria-hidden />
                <span>
                  {t('attendance.presentDays')}:{' '}
                  {employee.attendance.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <TrendingUp className="size-4" aria-hidden />
                <span>
                  {t('performance.score')}:{' '}
                  {employee.performance[0]
                    ? formatPercent(Number(employee.performance[0].performance_score), locale, 1)
                    : '—'}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
