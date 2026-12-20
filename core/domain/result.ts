/** Discriminated result used at every entry point. Never return partial fabricated data on failure. */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly errors: readonly E[] };

/** Single-error variant used by adapters, where one failure reason is reported per call. */
export type AdapterResult<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export interface ValidationError {
  /** Stable machine code, e.g. "too_small", "invalid_type", "HORIZON_ENDED". */
  readonly code: string;
  /** Dot path to the offending field, "" for the root. */
  readonly path: string;
  readonly message: string;
}

export const ok = <T>(value: T) => ({ ok: true, value }) as const;
export const fail = <E>(...errors: E[]) => ({ ok: false, errors }) as const;
