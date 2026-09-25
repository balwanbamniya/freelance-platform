import { z } from "zod";
import { normalizedEmail } from "./contact";
import { requiredText } from "./text";

export const magicLinkRequest = z.object({ email: normalizedEmail });

export const magicLinkToken = z
  .string()
  .length(43)
  .regex(/^[A-Za-z0-9_-]+$/, "The magic-link token is invalid.");

export const magicLinkVerification = z.object({ token: magicLinkToken });

export const profileUpdate = z.object({ name: requiredText({ maxLength: 100 }) }).strict();
export type ProfileUpdate = z.output<typeof profileUpdate>;
