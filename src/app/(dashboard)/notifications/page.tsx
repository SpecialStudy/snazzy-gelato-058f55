import type { Metadata } from 'next';
import { requireAuth } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { sanitizeNextPath } from '@/lib/redirect';
import {
  NotificationsView,
  type NotificationItem,
} from '@/components/notifications/notifications-view';
import type { Notification } from '@/lib/types';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const ctx = await requireAuth();
  const { locale } = await getServerI18n();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', ctx.userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) console.error('[androdex:notifications] list:', error.message);

  const items: NotificationItem[] = ((data ?? []) as Notification[]).map((row) => ({
    id: row.id,
    title: row.title,
    message: row.message,
    type: row.type,
    isRead: row.is_read,
    // Only same-origin paths may be opened from a notification.
    link: row.link ? sanitizeNextPath(row.link, '') || null : null,
    createdAt: row.created_at,
  }));

  return <NotificationsView initialItems={items} userId={ctx.userId} locale={locale} />;
}
