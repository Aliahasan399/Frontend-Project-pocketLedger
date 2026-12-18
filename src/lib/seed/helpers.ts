/** Rounds to the nearest multiple of `step` (default 10). */
export function roundTo(value: number, step = 10): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

/** Rounds up to the next multiple of `step`. */
export function roundUpTo(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.ceil(value / step) * step;
}
