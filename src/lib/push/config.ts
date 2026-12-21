// Firebase service-account parsing (server-side only; no secrets are logged).
//
// Preferred configuration is a single `FIREBASE_SERVICE_ACCOUNT_JSON` value:
// the raw JSON downloaded from Firebase, or its base64 encoding. For hosts that
// prefer separate variables, FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL /
// FIREBASE_PRIVATE_KEY are also supported.

export interface FirebaseServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function normalizePrivateKey(value: string): string {
  return value.replace(/\\n/g, '\n');
}

function isPrivateKey(value: string): boolean {
  return (
    value.includes('BEGIN PRIVATE KEY') || value.includes('BEGIN RSA PRIVATE KEY')
  );
}

/** Parse a raw or base64-encoded service-account JSON document. */
export function parseServiceAccountJson(
  raw: string | null | undefined,
): FirebaseServiceAccount | null {
  if (!raw || raw.trim().length === 0) return null;

  let text = raw.trim();
  if (!text.startsWith('{')) {
    try {
      text = Buffer.from(text, 'base64').toString('utf8').trim();
    } catch {
      return null;
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  const record = asRecord(parsed);
  if (!record) return null;

  const projectId = asNonEmptyString(record.project_id);
  const clientEmail = asNonEmptyString(record.client_email);
  const privateKey = asNonEmptyString(record.private_key);

  if (!projectId || !clientEmail || !privateKey || !isPrivateKey(privateKey)) {
    return null;
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(privateKey),
  };
}

/**
 * Resolve the service account from the process environment. Returns null when
 * push delivery is not configured, so the route can fail closed without
 * exposing configuration details.
 */
export function resolveServiceAccount(
  env: Record<string, string | undefined> = process.env,
): FirebaseServiceAccount | null {
  const fromJson = parseServiceAccountJson(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (fromJson) return fromJson;

  const projectId = asNonEmptyString(env.FIREBASE_PROJECT_ID);
  const clientEmail = asNonEmptyString(env.FIREBASE_CLIENT_EMAIL);
  const privateKey = asNonEmptyString(env.FIREBASE_PRIVATE_KEY);

  if (!projectId || !clientEmail || !privateKey || !isPrivateKey(privateKey)) {
    return null;
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(privateKey),
  };
}
