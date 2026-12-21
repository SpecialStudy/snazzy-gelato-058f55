import { describe, expect, it } from 'vitest';
import { parseServiceAccountJson, resolveServiceAccount } from '@/lib/push/config';
import {
  buildFcmMessage,
  isSafeAppLink,
  PUSH_CHANNEL_ID,
  type PushNotificationRecord,
} from '@/lib/push/payload';
import {
  pushTokenRegistrationSchema,
  pushTokenSchema,
} from '@/lib/push/validation';

const RECORD: PushNotificationRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  title: 'New task assigned',
  message: 'Fill the shelves',
  type: 'task_assigned',
  link: '/tasks/33333333-3333-4333-8333-333333333333',
  createdAt: '2026-12-21T10:00:00.000Z',
};

describe('push app links', () => {
  it('accepts same-origin app paths', () => {
    expect(isSafeAppLink('/tasks/1')).toBe(true);
    expect(isSafeAppLink('/notifications')).toBe(true);
    expect(isSafeAppLink('/attendance?tab=today')).toBe(true);
  });

  it('rejects external, protocol-relative and control-character links', () => {
    expect(isSafeAppLink('https://evil.example')).toBe(false);
    expect(isSafeAppLink('//evil.example/path')).toBe(false);
    expect(isSafeAppLink('/\\evil.example')).toBe(false);
    expect(isSafeAppLink('javascript:alert(1)')).toBe(false);
    expect(isSafeAppLink('/tasks\n/evil')).toBe(false);
    expect(isSafeAppLink(null)).toBe(false);
    expect(isSafeAppLink('')).toBe(false);
  });
});

describe('buildFcmMessage', () => {
  it('builds an Android notification with a safe link and dedupe tag', () => {
    const message = buildFcmMessage(RECORD, 'device-token');
    expect(message.token).toBe('device-token');
    expect(message.notification).toEqual({
      title: 'New task assigned',
      body: 'Fill the shelves',
    });
    expect(message.data).toEqual({
      notification_id: RECORD.id,
      type: 'task_assigned',
      link: RECORD.link,
      created_at: RECORD.createdAt,
    });
    expect(message.android.priority).toBe('HIGH');
    expect(message.android.notification).toMatchObject({
      channel_id: PUSH_CHANNEL_ID,
      tag: RECORD.id,
      visibility: 'PRIVATE',
      notification_priority: 'PRIORITY_HIGH',
    });
  });

  it('falls back to /notifications when the stored link is unsafe', () => {
    const message = buildFcmMessage({ ...RECORD, link: 'https://evil.example' }, 'device-token');
    expect(message.data.link).toBe('/notifications');
  });

  it('supports every notification type emitted by the database', () => {
    const types = [
      'task_assigned',
      'task_due_soon',
      'task_overdue',
      'task_submitted',
      'task_approved',
      'task_rejected',
      'check_in',
      'check_out',
      'system',
    ] as const;
    for (const type of types) {
      const message = buildFcmMessage({ ...RECORD, type }, 'device-token');
      expect(message.data.type).toBe(type);
    }
  });
});

describe('push token validation', () => {
  it('accepts an Android FCM token', () => {
    const parsed = pushTokenRegistrationSchema.safeParse({
      token: 'dGVzdC10b2tlbjpBUElfMzQ',
      platform: 'android',
      deviceName: 'Android',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.platform).toBe('android');
      expect(parsed.data.deviceName).toBe('Android');
    }
  });

  it('rejects whitespace, short tokens and non-Android platforms', () => {
    expect(pushTokenSchema.safeParse({ token: 'short' }).success).toBe(false);
    expect(pushTokenSchema.safeParse({ token: 'has space inside' }).success).toBe(false);
    expect(
      pushTokenRegistrationSchema.safeParse({
        token: 'dGVzdC10b2tlbjpBUElfMzQ',
        platform: 'ios',
      }).success,
    ).toBe(false);
  });

  it('normalizes an empty device name to null', () => {
    const parsed = pushTokenRegistrationSchema.safeParse({
      token: 'dGVzdC10b2tlbjpBUElfMzQ',
      platform: 'android',
      deviceName: '   ',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.deviceName).toBeNull();
  });
});

describe('Firebase service-account configuration', () => {
  const account = {
    project_id: 'androdex-test',
    client_email: 'firebase-adminsdk@androdex-test.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
  };

  it('parses raw JSON and normalizes escaped newlines', () => {
    const parsed = parseServiceAccountJson(JSON.stringify(account));
    expect(parsed).toEqual({
      projectId: 'androdex-test',
      clientEmail: account.client_email,
      privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    });
  });

  it('parses base64-encoded JSON', () => {
    const encoded = Buffer.from(JSON.stringify(account), 'utf8').toString('base64');
    expect(parseServiceAccountJson(encoded)?.projectId).toBe('androdex-test');
  });

  it('returns null for missing or malformed configuration', () => {
    expect(parseServiceAccountJson(undefined)).toBeNull();
    expect(parseServiceAccountJson('not-json')).toBeNull();
    expect(parseServiceAccountJson(JSON.stringify({ ...account, private_key: 'nope' }))).toBeNull();
    expect(resolveServiceAccount({})).toBeNull();
  });

  it('supports split environment variables', () => {
    const parsed = resolveServiceAccount({
      FIREBASE_PROJECT_ID: 'androdex-test',
      FIREBASE_CLIENT_EMAIL: account.client_email,
      FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
    });
    expect(parsed?.projectId).toBe('androdex-test');
    expect(parsed?.privateKey).toContain('\nabc\n');
  });
});
