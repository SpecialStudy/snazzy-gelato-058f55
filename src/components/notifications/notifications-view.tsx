'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Bell, Check, CheckCheck, Trash2 } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { ActionButton } from '@/components/ui/action-button';
import { Badge } from '@/components/ui/badge';
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
} from '@/components/ui/primitives';
import {
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/actions/notifications';
import { createClient } from '@/lib/supabase/client';
import { formatDateTime, formatRelative } from '@/lib/format';
import type { Locale, NotificationType } from '@/lib/types';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  link: string | null;
  createdAt: string;
}

const TYPE_TONE: Record<
  NotificationType,
  'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info'
> = {
  task_assigned: 'primary',
  task_due_soon: 'warning',
  task_overdue: 'danger',
  task_submitted: 'warning',
  task_approved: 'success',
  task_rejected: 'danger',
  check_in: 'info',
  check_out: 'info',
  system: 'neutral',
};

function notifyShell() {
  window.dispatchEvent(new Event('androdex:notifications-changed'));
}

export function NotificationsView({
  initialItems,
  userId,
  locale,
}: {
  initialItems: NotificationItem[];
  userId: string;
  locale: Locale;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, startMarkingAll] = useTransition();

  // Server-rendered list is the source of truth after every refresh.
  const [previousInitialItems, setPreviousInitialItems] = useState(initialItems);
  if (initialItems !== previousInitialItems) {
    setPreviousInitialItems(initialItems);
    setItems(initialItems);
  }

  // Live updates for this user's notifications (requires the notifications
  // table to be part of the supabase_realtime publication — see migrations).
  useEffect(() => {
    let supabase: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;
    try {
      supabase = createClient();
      channel = supabase
        .channel(`notifications-page:${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userId}`,
          },
          () => {
            router.refresh();
            notifyShell();
          },
        )
        .subscribe();
    } catch {
      // Realtime is optional; manual refresh still works without it.
    }
    return () => {
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  const unreadCount = useMemo(() => items.filter((item) => !item.isRead).length, [items]);

  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((item) => !item.isRead) : items),
    [items, filter],
  );

  const markAllRead = () => {
    startMarkingAll(async () => {
      const result = await markAllNotificationsReadAction();
      if (!result.ok) {
        toast.push(t('errors.generic'), 'error');
        return;
      }
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      notifyShell();
      toast.push(t('notifications.empty'), 'success');
      router.refresh();
    });
  };

  const openNotification = (item: NotificationItem) => {
    if (item.isRead) return;
    void markNotificationReadAction({ id: item.id }).then((result) => {
      if (!result.ok) return;
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry)),
      );
      notifyShell();
      router.refresh();
    });
  };

  return (
    <div>
      <PageHeader
        title={t('notifications.title')}
        description={t('notifications.subtitle')}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={markAllRead}
            loading={markingAll}
            disabled={markingAll || unreadCount === 0}
          >
            {!markingAll && <CheckCheck className="size-4" aria-hidden />}
            {t('notifications.markAllRead')}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
            className={
              filter === 'all'
                ? 'rounded-lg bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary'
                : 'rounded-lg px-3.5 py-1.5 text-sm font-medium text-muted transition hover:text-foreground'
            }
          >
            {t('common.all')}
            <span className="ml-1.5 rounded-full bg-surface-3 px-1.5 text-[10px] font-semibold text-muted">
              {items.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'unread'}
            onClick={() => setFilter('unread')}
            className={
              filter === 'unread'
                ? 'rounded-lg bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary'
                : 'rounded-lg px-3.5 py-1.5 text-sm font-medium text-muted transition hover:text-foreground'
            }
          >
            {t('notifications.unread')}
            <span className="ml-1.5 rounded-full bg-surface-3 px-1.5 text-[10px] font-semibold text-muted">
              {unreadCount}
            </span>
          </button>
        </div>
        <span className="text-xs text-muted">
          {unreadCount > 0
            ? t('notifications.unreadCount', { count: unreadCount })
            : t('notifications.allCaughtUp')}
        </span>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="size-5" aria-hidden />}
          title={t('notifications.empty')}
          description={t('notifications.subtitle')}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<CheckCheck className="size-5" aria-hidden />}
          title={t('notifications.allCaughtUp')}
          description={t('notifications.empty')}
        />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {visible.map((item) => (
              <li
                key={item.id}
                className={
                  item.isRead
                    ? 'flex items-start gap-3 px-4 py-4 sm:px-5'
                    : 'flex items-start gap-3 bg-primary-soft/40 px-4 py-4 sm:px-5'
                }
              >
                <span
                  className={
                    item.isRead
                      ? 'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-muted'
                      : 'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary'
                  }
                >
                  <Bell className="size-4" aria-hidden />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {!item.isRead && (
                      <span
                        className="size-2 shrink-0 rounded-full bg-primary"
                        aria-label={t('notifications.unread')}
                      />
                    )}
                    <Badge tone={TYPE_TONE[item.type] ?? 'neutral'}>
                      {t(`notifications.types.${item.type}`)}
                    </Badge>
                    <span
                      className="text-[11px] text-muted"
                      title={formatDateTime(item.createdAt, locale)}
                    >
                      {formatRelative(item.createdAt, locale)}
                    </span>
                  </div>
                  <p
                    className={
                      item.isRead ? 'mt-1.5 text-sm font-medium' : 'mt-1.5 text-sm font-semibold'
                    }
                  >
                    {item.title}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed break-words text-muted">
                    {item.message}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {item.link && (
                      <Link
                        href={item.link}
                        onClick={() => openNotification(item)}
                        className="inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-medium text-primary-foreground transition hover:bg-primary-hover"
                      >
                        {t('notifications.open')}
                        <ArrowUpRight className="size-3.5" aria-hidden />
                      </Link>
                    )}
                    {!item.isRead && (
                      <ActionButton
                        size="sm"
                        variant="ghost"
                        action={() => markNotificationReadAction({ id: item.id })}
                        successMessage={t('notifications.markRead')}
                        onSuccess={notifyShell}
                      >
                        <Check className="size-3.5" aria-hidden />
                        {t('notifications.markRead')}
                      </ActionButton>
                    )}
                  </div>
                </div>

                <ActionButton
                  size="icon"
                  variant="ghost"
                  action={() => deleteNotificationAction({ id: item.id })}
                  successMessage={t('notifications.delete')}
                  onSuccess={notifyShell}
                  aria-label={t('notifications.delete')}
                  title={t('notifications.delete')}
                  className="shrink-0 text-muted hover:text-danger"
                >
                  <Trash2 className="size-4" aria-hidden />
                </ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
