import type {
  InquirySubmission,
  PublicInquiryConfirmation,
  PublicInquiryRequest,
} from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";

export async function submitInquiry(
  brief: InquirySubmission,
  turnstileToken: string,
): Promise<PublicInquiryConfirmation> {
  const request: PublicInquiryRequest = { brief, turnstileToken };
  return expectJson(
    apiClient.api.inquiries.$post({ json: request }),
    "Unable to submit your project brief.",
  );
}
