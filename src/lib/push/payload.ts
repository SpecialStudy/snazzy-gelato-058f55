import type { NotificationType } from '@/lib/types';

/** Must match the channel created by the Android client. */
export const PUSH_CHANNEL_ID = 'androdex_default';

export interface PushNotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  link: string | null;
  createdAt: string;
}

/**
 * Only same-origin app paths are accepted. `//evil.example` and backslashes are
 * rejected because Android/WebView navigation could otherwise leave the app.
 */
export function isSafeAppLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (!value.startsWith('/') || value.startsWith('//')) return false;
  if (value.includes('\\')) return false;
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  return true;
}

/**
 * Build an FCM HTTP v1 message for one Android device.
 *
 * `tag` uses the notification id so a retried webhook updates the existing
 * tray entry instead of creating a duplicate. The link is validated here as
 * well as on the client; an unsafe value falls back to /notifications.
 */
export function buildFcmMessage(record: PushNotificationRecord, token: string) {
  const link = isSafeAppLink(record.link) ? record.link : '/notifications';

  return {
    token,
    notification: {
      title: record.title,
      body: record.message,
    },
    data: {
      notification_id: record.id,
      type: record.type,
      link,
      created_at: record.createdAt,
    },
    android: {
      priority: 'HIGH',
      notification: {
        channel_id: PUSH_CHANNEL_ID,
        tag: record.id,
        visibility: 'PRIVATE',
        sound: 'default',
        default_vibrate_timings: true,
        notification_priority: 'PRIORITY_HIGH',
      },
    },
  };
}

export type FcmMessage = ReturnType<typeof buildFcmMessage>;
