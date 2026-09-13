import { z } from "zod";

export const normalizedEmail = z.string().trim().toLowerCase().max(320).email();

export const normalizedHttpUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    let url: URL;

    try {
      url = new URL(value);
    } catch {
      return false;
    }

    return (
      (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password
    );
  }, "Enter an HTTP(S) URL without credentials.")
  .transform((value) => new URL(value).toString());
