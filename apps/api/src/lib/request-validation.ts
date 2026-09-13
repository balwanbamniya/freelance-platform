import { ValidationError } from "./errors";

type SafeParseResult<T> = { data: T; success: true } | { error: unknown; success: false };
type Schema<T> = { safeParse(input: unknown): SafeParseResult<T> };

export async function parseJson<T>(request: Request, schema: Schema<T>) {
  let input: unknown;

  try {
    input = await request.json();
  } catch (cause) {
    throw new ValidationError({ cause });
  }

  const result = schema.safeParse(input);

  if (!result.success) {
    throw new ValidationError({ cause: result.error });
  }

  return result.data;
}
