import { apiClient } from "../../lib/api-client";

type ApiErrorBody = { error?: { message?: string } };

async function responseError(response: { json(): Promise<unknown> }, fallback: string) {
  try {
    const body = (await response.json()) as ApiErrorBody;
    return new Error(body.error?.message ?? fallback);
  } catch {
    return new Error(fallback);
  }
}

export async function requestMagicLink(email: string) {
  const response = await apiClient.api.auth["magic-link"].$post({ json: { email } });

  if (!response.ok) {
    throw await responseError(response, "Unable to request a sign-in link.");
  }

  return response.json();
}

export async function verifyMagicLink(token: string) {
  const response = await apiClient.api.auth["magic-link"].verify.$post({ json: { token } });

  if (!response.ok) {
    throw await responseError(response, "This sign-in link is invalid or has expired.");
  }

  return response.json();
}

export async function getSession() {
  const response = await apiClient.api.auth.session.$get();

  if (!response.ok) {
    throw await responseError(response, "Unable to check your session.");
  }

  return response.json();
}

export async function logout() {
  const response = await apiClient.api.auth.logout.$post();

  if (!response.ok) {
    throw await responseError(response, "Unable to sign out.");
  }
}

export type SessionState = Awaited<ReturnType<typeof getSession>>;
