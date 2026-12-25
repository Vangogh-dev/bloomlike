/** Deterministic noise: the same inputs always give the same market. */

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Uniform in (0, 1), keyed by a seed and up to two indexes. */
export function uniform(seed: number, a: number, b = 0): number {
  let h = seed ^ Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h = (h ^ (h >>> 15)) >>> 0;
  return (h + 0.5) / 4294967296;
}

export function normal(seed: number, a: number, b = 0): number {
  const u = uniform(seed, a, b * 2 + 1);
  const v = uniform(seed ^ 0x5bd1e995, a, b * 2 + 2);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
