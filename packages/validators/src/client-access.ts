import { z } from "zod";
import { normalizedEmail } from "./contact";
import { requiredText } from "./text";

const identifier = z.string().trim().min(1).max(128);

export const clientAccessProvision = z.object({
  clientId: identifier,
  email: normalizedEmail,
  name: requiredText({ maxLength: 120, minLength: 2 }),
  projectId: identifier,
  workspaceId: identifier,
});

export type ClientAccessProvision = z.infer<typeof clientAccessProvision>;
