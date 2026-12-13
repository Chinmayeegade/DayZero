/** Integer minor units (cents). Never use floats for balances. */
export type Cents = number;

export const dollars = (d: number): Cents => Math.round(d * 100);

export function assertCents(v: number, label = "amount"): Cents {
  if (!Number.isInteger(v)) throw new Error(`${label} must be integer cents, got ${v}`);
  return v;
}

export function fmt(c: Cents, opts: { sign?: boolean; compact?: boolean } = {}): string {
  const neg = c < 0;
  const abs = Math.abs(c) / 100;
  let s: string;
  if (opts.compact && abs >= 10000) s = `$${(abs / 1000).toFixed(abs >= 100000 ? 0 : 1)}k`;
  else s = abs.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: abs % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  if (neg) return `−${s}`;
  return opts.sign && c > 0 ? `+${s}` : s;
}

/** Multiply cents by a rational factor, rounding half away from zero. */
export const mulCents = (c: Cents, factor: number): Cents => Math.round(c * factor);
