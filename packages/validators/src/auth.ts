import { z } from "zod";
import { normalizedEmail } from "./contact";

export const magicLinkRequest = z.object({ email: normalizedEmail });

export const magicLinkToken = z
  .string()
  .length(43)
  .regex(/^[A-Za-z0-9_-]+$/, "The magic-link token is invalid.");

export const magicLinkVerification = z.object({ token: magicLinkToken });
