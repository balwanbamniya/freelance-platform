type ApiErrorBody = { error?: { message?: string } };

type ApiResponse<T> = {
  json(): Promise<T>;
  ok: boolean;
  status: number;
};

/** An API failure that keeps the HTTP status so callers can tell 401/404 from 5xx. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function responseError(
  response: { json(): Promise<unknown>; status: number },
  fallback: string,
) {
  try {
    const body = (await response.json()) as ApiErrorBody;
    return new ApiError(body.error?.message ?? fallback, response.status);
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
