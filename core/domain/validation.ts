import type { z } from "zod";
import type { Result, ValidationError } from "./result";

/** Parse untrusted input with a canonical schema and map issues to structured, serialisable errors. */
export function parseWith<S extends z.ZodType>(schema: S, input: unknown): Result<z.output<S>, ValidationError> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      code: issue.code,
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  };
}
