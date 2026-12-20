/** URL safety rules shared by command results, deep links, opportunities and notification actions. */

/** In-app path only: must start with a single "/", no scheme, no protocol-relative or backslash tricks. */
export function isSafeInternalPath(path: string): boolean {
  if (typeof path !== "string" || path.length === 0 || path.length > 2048) return false;
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  // Reject control characters and whitespace that browsers may strip or normalise.
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return false;
  }
  try {
    const base = "https://tanin.invalid";
    return new URL(path, base).origin === base;
  } catch {
    return false;
  }
}

/** Outbound links must be plain https without embedded credentials. */
export function isSafeExternalUrl(url: string): boolean {
  if (typeof url !== "string" || url.length > 2048) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.username === "" && u.password === "" && u.hostname.length > 0;
  } catch {
    return false;
  }
}
