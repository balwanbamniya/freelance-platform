import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../env";
import { AppError, InternalError, NotFound, ValidationError } from "../lib/errors";
import { logRequestFailed } from "../lib/operational-log";

export type ErrorResponse = {
  error: {
    code: string;
    message: string;
  };
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof HTTPException && error.status === 400) {
    return new ValidationError({ cause: error });
  }

  return new InternalError({ cause: error });
}

function createErrorResponse(context: Context<AppEnv>, error: unknown) {
  const appError = toAppError(error);
  const safeError = appError.isPublic ? appError : new InternalError();

  logRequestFailed(context, safeError.code, safeError.status);

  return context.json<ErrorResponse>(
    {
      error: {
        code: safeError.code,
        message: safeError.message,
      },
    },
    safeError.status,
  );
}

export const errorHandler: ErrorHandler<AppEnv> = (error, context) =>
  createErrorResponse(context, error);

export const notFoundHandler: NotFoundHandler<AppEnv> = (context) =>
  createErrorResponse(context, new NotFound());
