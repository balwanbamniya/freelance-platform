type ApiErrorBody = { error?: { message?: string } };

type JsonResponse<T> = {
  json(): Promise<T>;
  ok: boolean;
};

export async function expectJson<T>(
  responsePromise: Promise<JsonResponse<T>>,
  fallback: string,
): Promise<T> {
  const response = await responsePromise;
  if (response.ok) return response.json();
  try {
    const body = (await response.json()) as ApiErrorBody;
    throw new Error(body.error?.message ?? fallback);
  } catch (error) {
    throw error instanceof Error ? error : new Error(fallback);
  }
}
