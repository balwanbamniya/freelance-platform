type ApiErrorBody = { error?: { message?: string } };

type ApiResponse<T> = {
  json(): Promise<T>;
  ok: boolean;
  status: number;
};

/** An API failure that keeps the HTTP status so callers can tell 4xx from 5xx. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function expectJson<T>(
  responsePromise: Promise<ApiResponse<T>>,
  fallback: string,
): Promise<T> {
  const response = await responsePromise;
  if (response.ok) return response.json();
  let message = fallback;
  try {
    message = ((await response.json()) as ApiErrorBody).error?.message ?? fallback;
  } catch {}
  throw new ApiError(message, response.status);
}

export function isClientError(error: unknown) {
  return error instanceof ApiError && error.status >= 400 && error.status < 500;
}
