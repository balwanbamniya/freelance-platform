type ApiErrorBody = { error?: { code?: string; message?: string } };

type ApiResponse<T> = {
  json(): Promise<T>;
  ok: boolean;
  status: number;
};

/** An API failure that keeps the HTTP status and error code so callers can react precisely. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function apiErrorFromBody(body: unknown, status: number, fallback: string) {
  const error = (body as ApiErrorBody | null)?.error;
  return new ApiError(error?.message ?? fallback, status, error?.code);
}

export async function responseError(
  response: { json(): Promise<unknown>; status: number },
  fallback: string,
) {
  try {
    return apiErrorFromBody(await response.json(), response.status, fallback);
  } catch {
    return new ApiError(fallback, response.status);
  }
}

export async function expectJson<T>(
  responsePromise: Promise<ApiResponse<T>>,
  fallback: string,
): Promise<T> {
  const response = await responsePromise;
  if (response.ok) return response.json();
  throw await responseError(response, fallback);
}

export function isClientError(error: unknown) {
  return error instanceof ApiError && error.status >= 400 && error.status < 500;
}

/** The server's message for API failures; a fallback for network or unexpected errors. */
export function errorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.status < 500) return error.message;
  return fallback;
}
