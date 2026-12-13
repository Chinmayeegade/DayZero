/**
 * Bilt Member MCP is connected to a real production account. DAYZERO only ever calls read-only tools.
 * The six documented account-modifying tools are hard-blocked; unknown tools whose names suggest
 * mutation are blocked too (deny by default for anything that looks like a write).
 */
export const BILT_WRITE_TOOLS = new Set([
  "make_reservation",
  "cancel_dining_reservation",
  "book_fitness_class",
  "cancel_fitness_classes_booking",
  "freeze_bilt_card",
  "unfreeze_bilt_card",
]);

const MUTATING_PREFIX = /^(make|cancel|book|freeze|unfreeze|pay|transfer|update|set|create|delete|remove|redeem|submit|send|enroll|unenroll|schedule|modify|add|post|put|patch)_/i;

export function isReadOnlyTool(name: string, annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }): boolean {
  if (BILT_WRITE_TOOLS.has(name)) return false;
  if (MUTATING_PREFIX.test(name)) return false;
  if (annotations?.destructiveHint) return false;
  return true;
}

export class BiltPolicyError extends Error {
  constructor(tool: string) {
    super(`Blocked: "${tool}" can modify a live Bilt account and is never called by DAYZERO.`);
  }
}

export function assertReadOnly(name: string, annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }) {
  if (!isReadOnlyTool(name, annotations)) throw new BiltPolicyError(name);
}
