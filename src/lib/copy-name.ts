// The name of a copy (1.29.14): "Copy of VPN steps", "Copy of VPN steps (2)"
// when there is one already. Pure, client-safe.

export function copyName(name: string, taken: readonly string[] = [], max = 120): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  // A copy of a copy is still a copy of the first.
  const base = name.trim().replace(/^Copy of /i, "").replace(/ \(\d+\)$/, (m) => (/^Copy of /i.test(name.trim()) ? "" : m));
  for (let n = 1; ; n++) {
    const tail = n === 1 ? "" : ` (${n})`;
    const made = `Copy of ${base.slice(0, max - 8 - tail.length).trimEnd()}${tail}`;
    if (!used.has(made.toLowerCase())) return made;
  }
}
