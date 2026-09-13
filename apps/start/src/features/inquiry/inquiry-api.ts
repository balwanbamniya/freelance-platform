import type {
  InquirySubmission,
  PublicInquiryConfirmation,
  PublicInquiryRequest,
} from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";

type ApiErrorBody = { error?: { message?: string } };

async function responseError(response: { json(): Promise<unknown> }) {
  try {
    const body = (await response.json()) as ApiErrorBody;
    return new Error(body.error?.message ?? "Unable to submit your project brief.");
  } catch {
    return new Error("Unable to submit your project brief.");
  }
}

export async function submitInquiry(
  brief: InquirySubmission,
  turnstileToken: string,
): Promise<PublicInquiryConfirmation> {
  const request: PublicInquiryRequest = { brief, turnstileToken };
  const response = await apiClient.api.inquiries.$post({ json: request });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json();
}
