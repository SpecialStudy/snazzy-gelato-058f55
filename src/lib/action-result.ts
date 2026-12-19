import { z } from 'zod';
import { AppError, mapDbError } from '@/lib/errors';

export type ActionFailure = {
  ok: false;
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export type ActionSuccess<T> = {
  ok: true;
  data: T;
  message?: string;
};

export type ActionResult<T = undefined> = ActionSuccess<T> | ActionFailure;

export function ok<T>(data: T, message?: string): ActionSuccess<T> {
  return { ok: true, data, message };
}

export function failure(
  code: string,
  message = 'Unexpected error',
  fieldErrors?: Record<string, string[]>,
): ActionFailure {
  return { ok: false, code, message, ...(fieldErrors ? { fieldErrors } : {}) };
}

/** Flatten a ZodError into a serializable field -> messages map. */
export function fromZodError(error: z.ZodError): ActionFailure {
  const flattened = z.flattenError(error);
  const fieldErrors: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      fieldErrors[key] = messages.map(String);
    }
  }
  const formErrors = Array.isArray(flattened.formErrors) ? (flattened.formErrors as string[]) : [];
  if (formErrors.length > 0 && Object.keys(fieldErrors).length === 0) {
    fieldErrors._form = formErrors;
  }
  return failure('invalidInput', 'Validation failed', fieldErrors);
}

/**
 * Convert any thrown error into a safe action result. Unexpected errors are
 * logged server-side but never leaked to the client.
 */
export function toFailure(error: unknown): ActionFailure {
  if (error instanceof AppError) {
    return failure(error.code, error.message);
  }
  if (error instanceof z.ZodError) {
    return fromZodError(error);
  }
  const mapped = mapDbError(error);
  if (mapped.code === 'generic') {
    console.error('[androdex] unexpected action error:', error);
  }
  return failure(mapped.code, mapped.code === 'generic' ? 'Unexpected error' : mapped.message);
}
