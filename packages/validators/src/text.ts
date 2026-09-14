import { z } from "zod";

export type BoundedTextOptions = {
  maxLength: number;
  minLength?: number;
};

export function requiredText({ maxLength, minLength = 1 }: BoundedTextOptions) {
  return z.string().trim().min(minLength).max(maxLength);
}

export function optionalText({ maxLength }: Pick<BoundedTextOptions, "maxLength">) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .transform((value) => (value === "" ? undefined : value));
}
