/** Returns the lowest positive integer not contained in `used`, so freed numbers get reused. */
export function lowestFreeNumber(used: Iterable<number>): number {
  const taken = new Set(used);
  let candidate = 1;
  while (taken.has(candidate)) candidate++;
  return candidate;
}
