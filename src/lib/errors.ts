export type DomainErrorCode =
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "ACCOUNT_HAS_TRANSACTIONS"
  | "CATEGORY_IN_USE"
  | "LAST_ACCOUNT"
  | "INVALID_BACKUP"
  | "IMPORT_FAILED"
  | "STORAGE_UNAVAILABLE"
  | "INVALID_STATE";

/** Error type carrying a stable code and a message that is safe to show to users. */
export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}

/** Converts any thrown value into a sentence suitable for a toast or inline alert. */
export function errorMessage(error: unknown): string {
  if (error instanceof DomainError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}
