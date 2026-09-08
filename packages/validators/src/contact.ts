import { z } from "zod";

export const normalizedEmail = z.string().trim().toLowerCase().max(320).email();

export const normalizedHttpUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);

    return (
      (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password
    );
  }, "Enter an HTTP(S) URL without credentials.")
  .transform((value) => new URL(value).toString());
