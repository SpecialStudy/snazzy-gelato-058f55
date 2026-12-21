'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { registerPushTokenAction } from '@/actions/push';
import {
  clearStoredPushToken,
  storePushToken,
} from '@/lib/push/client-storage';
import { isSafeAppLink, PUSH_CHANNEL_ID } from '@/lib/push/payload';

interface ListenerHandle {
  remove: () => Promise<void>;
}

const CHANNEL_NAME = 'AndroDex';
const CHANNEL_DESCRIPTION = 'Vazifalar, tasdiqlashlar va davomat bildirishnomalari';

/**
 * Native-only push bootstrap, mounted inside the authenticated shell.
 *
 * On Android it creates the notification channel, asks for Android 13+
 * notification permission (the user can deny it in system settings), registers
 * the FCM token with the server, and routes notification taps to the in-app
 * link. Web browsers and preview builds are unaffected.
 */
export function PushRegistration({ userId }: { userId: string }) {
  const router = useRouter();

  useEffect(() => {
    let disposed = false;
    const handles: ListenerHandle[] = [];

    const initialize = async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
      // Older installed APKs do not contain the native plugin yet; they keep
      // working with in-app notifications until the user updates the APK.
      if (!Capacitor.isPluginAvailable('PushNotifications')) return;

      const { PushNotifications } = await import('@capacitor/push-notifications');
      if (disposed) return;

      const keep = (handle: ListenerHandle) => {
        if (disposed) {
          void handle.remove();
        } else {
          handles.push(handle);
        }
      };

      keep(
        await PushNotifications.addListener('registration', (token) => {
          if (disposed || !token.value) return;
          storePushToken(token.value, userId);
          void registerPushTokenAction({
            token: token.value,
            platform: 'android',
            deviceName: 'Android',
          })
            .then((result) => {
              if (!result.ok) {
                console.warn('[androdex:push] token registration failed:', result.code);
              }
            })
            .catch(() => {
              console.warn('[androdex:push] token registration failed');
            });
        }),
      );

      keep(
        await PushNotifications.addListener('registrationError', () => {
          // Keep diagnostics generic: never log the device token.
          console.warn('[androdex:push] FCM registration failed');
        }),
      );

      keep(
        await PushNotifications.addListener('pushNotificationReceived', () => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('androdex:notifications-changed'));
          }
        }),
      );

      keep(
        await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('androdex:notifications-changed'));
          }
          const link = action.notification.data?.link;
          if (typeof link === 'string' && isSafeAppLink(link)) {
            router.push(link);
          }
        }),
      );

      if (disposed) return;

      try {
        await PushNotifications.createChannel({
          id: PUSH_CHANNEL_ID,
          name: CHANNEL_NAME,
          description: CHANNEL_DESCRIPTION,
          importance: 5,
          visibility: 1,
          vibration: true,
        });
      } catch {
        // The Firebase SDK still has its fallback channel; do not block login.
      }

      let permission = await PushNotifications.checkPermissions();
      if (permission.receive === 'prompt') {
        permission = await PushNotifications.requestPermissions();
      }
      if (permission.receive !== 'granted' || disposed) return;

      await PushNotifications.register();
    };

    void initialize().catch(() => {
      console.warn('[androdex:push] initialization skipped');
    });

    return () => {
      disposed = true;
      for (const handle of handles) {
        void handle.remove();
      }
    };
  }, [router, userId]);

  return null;
}

/** Exported for the logout flow; keeps the native token cleanup in one place. */
export async function unregisterNativePush(): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    clearStoredPushToken();
    if (!Capacitor.isPluginAvailable('PushNotifications')) return;
    const { PushNotifications } = await import('@capacitor/push-notifications');
    await PushNotifications.unregister();
  } catch {
    /* logout must not be blocked by push cleanup */
  }
}
