/** Redacts secrets and member data from anything that might be logged. */
export function redact(input: unknown): string {
  let s = typeof input === "string" ? input : JSON.stringify(input);
  s = s.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]");
  s = s.replace(/("?(access_token|refresh_token|id_token|client_secret|code|code_verifier|password)"?\s*[:=]\s*"?)[^",&\s]+/gi, "$1[REDACTED]");
  s = s.replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, "[JWT]");
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]");
  s = s.replace(/\b\d{12,19}\b/g, "[NUMBER]");
  s = s.replace(/\$\s?\d[\d,]*(\.\d{2})?/g, "$[AMOUNT]");
  return s;
}
