const STORAGE_KEY = 'androdex.push.registration.v1';

export interface StoredPushToken {
  token: string;
  userId: string;
}

function isStoredPushToken(value: unknown): value is StoredPushToken {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.token === 'string' && typeof record.userId === 'string';
}

export function readStoredPushToken(): StoredPushToken | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isStoredPushToken(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function storePushToken(token: string, userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, userId }));
  } catch {
    /* storage unavailable; token still works until logout/reinstall */
  }
}

export function clearStoredPushToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
