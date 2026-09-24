import { ValidationError } from "./errors";

/** Opaque base64url keyset cursor over `(created_at DESC, id DESC)`. */
export function encodeCursor(createdAt: number, id: string) {
  return btoa(JSON.stringify([createdAt, id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeCursor(cursor: string) {
  try {
    const normalized = cursor.replaceAll("-", "+").replaceAll("_", "/");
    const parsed: unknown = JSON.parse(
      atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")),
    );
    if (
      Array.isArray(parsed) &&
      Number.isSafeInteger(parsed[0]) &&
      typeof parsed[1] === "string" &&
      parsed[1].length > 0
    ) {
      return { createdAt: parsed[0] as number, id: parsed[1] };
    }
  } catch {}
  throw new ValidationError({
    code: "INVALID_CURSOR",
    message: "The pagination cursor is invalid.",
  });
}
