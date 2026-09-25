import { apiClient } from "../../lib/api-client";
import { responseError } from "../../lib/api-response";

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

export async function updateProfile(name: string) {
  const response = await apiClient.api.auth.me.$patch({ json: { name } });

  if (!response.ok) {
    throw await responseError(response, "Unable to update your name.");
  }

  return response.json();
}
