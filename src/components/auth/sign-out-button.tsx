'use client';

import { useTransition, type ReactNode } from 'react';
import { signOutAction } from '@/actions/auth';
import { unregisterPushTokenAction } from '@/actions/push';
import {
  clearStoredPushToken,
  readStoredPushToken,
} from '@/lib/push/client-storage';
import { unregisterNativePush } from '@/components/push/push-registration';

/**
 * Logout button. Deletes the device token on the server before clearing the
 * session so a shared phone stops receiving the previous user's notifications.
 */
export function SignOutButton({
  userId,
  className,
  role,
  children,
}: {
  userId: string;
  className?: string;
  role?: 'menuitem';
  children: ReactNode;
}) {
  const [pending, startTransition] = useTransition();

  const handleSignOut = () => {
    startTransition(async () => {
      const stored = readStoredPushToken();
      if (stored && stored.userId === userId) {
        try {
          await unregisterPushTokenAction({ token: stored.token });
        } catch {
          /* server logout still proceeds; FCM cleanup below invalidates the device token */
        }
      }
      clearStoredPushToken();
      await unregisterNativePush();
      await signOutAction();
    });
  };

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={pending}
      role={role}
      aria-busy={pending}
      className={className}
    >
      {children}
    </button>
  );
}
