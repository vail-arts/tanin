"use client";

import { useCallback, useState } from "react";
import type { AdapterResult } from "@/core/domain/result";
import type { AdapterError } from "@/data/adapter";
import { errorText } from "@/features/teams/TaskDialogs";

/** Runs one adapter call at a time and keeps its readable error. Returns the value, or null when the call failed. */
export function useMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(call: () => Promise<AdapterResult<T, AdapterError>>): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const res = await call();
      if (!res.ok) {
        setError(errorText(res.error));
        return null;
      }
      return res.value;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}
