import 'server-only';

import { createSign } from 'node:crypto';
import { resolveServiceAccount, type FirebaseServiceAccount } from '@/lib/push/config';
import type { FcmMessage } from '@/lib/push/payload';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_CACHE_SAFETY_MS = 5 * 60 * 1000;

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  cacheKey: string;
}

interface FcmErrorResponse {
  error?: {
    status?: unknown;
    details?: unknown;
  };
}

export interface FcmSendResult {
  ok: boolean;
  status: number;
  errorCode?: string;
  /** True when a later webhook retry may succeed. */
  retryable: boolean;
}

let cachedToken: CachedToken | null = null;

function base64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function cacheKey(account: FirebaseServiceAccount): string {
  return `${account.projectId}:${account.clientEmail}`;
}

function createAssertion(account: FirebaseServiceAccount): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      iss: account.clientEmail,
      scope: FCM_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;

  try {
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const signature = signer.sign(account.privateKey).toString('base64url');
    return `${unsigned}.${signature}`;
  } catch {
    throw new Error('FCM_OAUTH_CONFIG');
  }
}

async function exchangeAssertionForToken(account: FirebaseServiceAccount): Promise<string> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: createAssertion(account),
    }).toString(),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`FCM_OAUTH_${response.status}`);
  }

  const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof body.access_token !== 'string' || body.access_token.length === 0) {
    throw new Error('FCM_OAUTH_INVALID_RESPONSE');
  }

  const expiresInSeconds =
    typeof body.expires_in === 'number' && Number.isFinite(body.expires_in)
      ? body.expires_in
      : 3600;

  cachedToken = {
    accessToken: body.access_token,
    expiresAt: Date.now() + Math.max(60, expiresInSeconds) * 1000 - TOKEN_CACHE_SAFETY_MS,
    cacheKey: cacheKey(account),
  };

  return cachedToken.accessToken;
}

async function getAccessToken(
  account: FirebaseServiceAccount,
  forceRefresh = false,
): Promise<string> {
  const key = cacheKey(account);
  if (
    !forceRefresh &&
    cachedToken &&
    cachedToken.cacheKey === key &&
    cachedToken.expiresAt > Date.now()
  ) {
    return cachedToken.accessToken;
  }
  return exchangeAssertionForToken(account);
}

async function readErrorCode(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as FcmErrorResponse;
    const details = body.error?.details;
    if (Array.isArray(details)) {
      for (const detail of details) {
        if (
          typeof detail === 'object' &&
          detail !== null &&
          'errorCode' in detail &&
          typeof (detail as { errorCode?: unknown }).errorCode === 'string'
        ) {
          return (detail as { errorCode: string }).errorCode;
        }
      }
    }
    if (typeof body.error?.status === 'string') return body.error.status;
  } catch {
    /* non-JSON error; status code is enough */
  }
  return undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function isRetryableErrorCode(code: string): boolean {
  if (code.startsWith('FCM_OAUTH_')) {
    const status = Number(code.slice('FCM_OAUTH_'.length));
    return Number.isFinite(status) && isRetryableStatus(status);
  }
  return true;
}

async function postMessage(
  account: FirebaseServiceAccount,
  accessToken: string,
  message: FcmMessage,
): Promise<Response> {
  return fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.projectId)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message }),
      cache: 'no-store',
    },
  );
}

export function isFcmConfigured(): boolean {
  return resolveServiceAccount() !== null;
}

/**
 * Send one FCM HTTP v1 message. Never logs the token, notification content or
 * private key. A 401 triggers one forced token refresh; other errors are
 * reported by status/code so the caller can prune invalid tokens or let the
 * webhook retry transient failures.
 */
export async function sendFcmMessage(message: FcmMessage): Promise<FcmSendResult> {
  const account = resolveServiceAccount();
  if (!account) {
    return { ok: false, status: 0, errorCode: 'NOT_CONFIGURED', retryable: false };
  }

  try {
    let accessToken = await getAccessToken(account);
    let response = await postMessage(account, accessToken, message);

    if (response.status === 401) {
      accessToken = await getAccessToken(account, true);
      response = await postMessage(account, accessToken, message);
    }

    if (response.ok) return { ok: true, status: response.status, retryable: false };

    return {
      ok: false,
      status: response.status,
      errorCode: await readErrorCode(response),
      retryable: isRetryableStatus(response.status),
    };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : 'FCM_REQUEST_FAILED';
    const errorCode = messageText.startsWith('FCM_') ? messageText : 'FCM_REQUEST_FAILED';
    // OAuth 4xx / config failures will not be fixed by retrying the webhook;
    // network errors and 429/5xx responses can be retried.
    return {
      ok: false,
      status: 0,
      errorCode,
      retryable: isRetryableErrorCode(errorCode),
    };
  }
}

/** Test hook: clear the in-memory OAuth token cache. */
export function clearFcmTokenCacheForTests(): void {
  cachedToken = null;
}
