'use client';

import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import type { z } from 'zod';

/** Convert Zod issues into the flattened field -> messages shape used by actions. */
export function zodIssuesToFieldErrors(error: z.ZodError): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_form';
    const list = map[key] ?? [];
    list.push(issue.message);
    map[key] = list;
  }
  return map;
}

/**
 * Copy server/validation field errors onto react-hook-form fields. Unknown
 * paths are ignored (they are shown via the form-level banner instead).
 */
export function applyFieldErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fieldErrors: Record<string, string[]> | undefined,
  knownFields: readonly string[],
): string[] {
  const remaining: string[] = [];
  if (!fieldErrors) return remaining;
  for (const [key, messages] of Object.entries(fieldErrors)) {
    const message = messages[0] ?? 'Invalid value';
    if (knownFields.includes(key)) {
      setError(key as Path<T>, { type: 'server', message });
    } else {
      remaining.push(message);
    }
  }
  return remaining;
}
