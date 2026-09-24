export type AppErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503;

type PublicErrorOptions = {
  code?: string;
  message?: string;
  cause?: unknown;
};

type InternalErrorOptions = {
  cause?: unknown;
};

export abstract class AppError extends Error {
  protected constructor(
    readonly status: AppErrorStatus,
    readonly code: string,
    message: string,
    readonly isPublic: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor({
    code = "VALIDATION_ERROR",
    message = "The request is invalid.",
    cause,
  }: PublicErrorOptions = {}) {
    super(400, code, message, true, { cause });
  }
}

export class AuthenticationRequired extends AppError {
  constructor({
    code = "AUTHENTICATION_REQUIRED",
    message = "Authentication is required.",
    cause,
  }: PublicErrorOptions = {}) {
    super(401, code, message, true, { cause });
  }
}

export class Forbidden extends AppError {
  constructor({
    code = "FORBIDDEN",
    message = "You do not have permission to perform this action.",
    cause,
  }: PublicErrorOptions = {}) {
    super(403, code, message, true, { cause });
  }
}

export class NotFound extends AppError {
  constructor({
    code = "NOT_FOUND",
    message = "The requested resource was not found.",
    cause,
  }: PublicErrorOptions = {}) {
    super(404, code, message, true, { cause });
  }
}

export class Conflict extends AppError {
  constructor({
    code = "CONFLICT",
    message = "The request conflicts with the current resource state.",
    cause,
  }: PublicErrorOptions = {}) {
    super(409, code, message, true, { cause });
  }
}

export class RateLimited extends AppError {
  constructor({
    code = "RATE_LIMITED",
    message = "Too many requests. Please try again later.",
    cause,
  }: PublicErrorOptions = {}) {
    super(429, code, message, true, { cause });
  }
}

export class PayloadTooLarge extends AppError {
  constructor({
    code = "PAYLOAD_TOO_LARGE",
    message = "The request body is too large.",
    cause,
  }: PublicErrorOptions = {}) {
    super(413, code, message, true, { cause });
  }
}

export class ServiceUnavailable extends AppError {
  constructor({
    code = "SERVICE_UNAVAILABLE",
    message = "The service is temporarily unavailable. Please try again.",
    cause,
  }: PublicErrorOptions = {}) {
    super(503, code, message, true, { cause });
  }
}

export class InternalError extends AppError {
  constructor({ cause }: InternalErrorOptions = {}) {
    super(500, "INTERNAL_ERROR", "An unexpected error occurred.", false, { cause });
  }
}

/** D1 surfaces SQLite constraint failures as plain errors; only the message identifies them. */
export function isUniqueConstraintError(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (current.message.includes("UNIQUE constraint failed")) return true;
  }
  return false;
}

/** Awaits a D1 write and reports a uniqueness violation as a public 409. */
export async function conflictOnDuplicate<T>(
  operation: Promise<T>,
  conflict: { code: string; message: string },
): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new Conflict({ ...conflict, cause: error });
    throw error;
  }
}
