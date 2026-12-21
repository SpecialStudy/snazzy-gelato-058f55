import { z } from 'zod';

const tokenField = z
  .string()
  .trim()
  .min(10, 'Push token is too short')
  .max(4096, 'Push token is too long')
  .refine((value) => !/\s/.test(value), 'Push token must not contain whitespace');

export const pushTokenRegistrationSchema = z.object({
  token: tokenField,
  platform: z.literal('android'),
  deviceName: z
    .string()
    .trim()
    .max(100, 'Device name is too long')
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
});

export const pushTokenSchema = z.object({
  token: tokenField,
});

export type PushTokenRegistration = z.infer<typeof pushTokenRegistrationSchema>;
