/** Trimmed form value, or undefined when blank. */
export function optional(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized || undefined;
}

/** A `YYYY-MM-DD` input value as a UTC-midnight timestamp. */
export function dateValue(value: FormDataEntryValue | null) {
  const normalized = optional(value);
  return normalized ? new Date(`${normalized}T00:00:00Z`).getTime() : undefined;
}

/** A timestamp as a `YYYY-MM-DD` input value. */
export function dateInput(value: number | null | undefined) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function ErrorMessage({ error }: { error: Error | null }) {
  return error ? <p role="alert">{error.message}</p> : null;
}
