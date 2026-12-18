import type { z } from "zod";
import { DomainError } from "@/lib/errors";

/**
 * Validates a value against a Zod schema and throws a DomainError with the
 * first human-readable issue so repositories never persist malformed data.
 */
export function assertValid<T>(schema: z.ZodType<T>, value: unknown, fallback = "The data is not valid."): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new DomainError("VALIDATION_FAILED", first?.message ?? fallback);
  }
  return result.data;
}
