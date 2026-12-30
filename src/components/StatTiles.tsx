import type { ReactNode } from "react";
import Link from "next/link";

export interface Stat {
  icon: ReactNode;
  label: string;
  value: string | number;
  /** One more line under the label. */
  sub?: string;
  /** Above zero this one needs someone: the error ink. */
  alert?: boolean;
  /** The list behind the number, filtered to it. */
  href?: string;
}

/**
 * A section's numbers above its work (STYLEGUIDE §Number tiles): a
 * description list, so each number is the definition of its label. A tile
 * whose number has a list behind it is one link to that list, the whole tile
 * wide; the label is the link's name. In the markup the label comes first
 * and the column's order puts it back, so the tile still reads icon, number,
 * label. Two to a row at least, on a phone too.
 */
export function StatTiles({ stats, min = "9rem" }: { stats: Stat[]; min?: string }) {
  return (
    <dl className="card-grid gap-3" style={{ "--card-min": `min(${min}, calc(50% - 0.375rem))` } as React.CSSProperties}>
      {stats.map((c) => (
        <div
          key={c.label}
          className={`relative flex flex-col rounded-xl border border-slate-200 bg-surface p-4 shadow-xs ${
            c.href ? "transition hover:border-compass-300 hover:bg-slate-50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-compass-500" : ""
          }`}
        >
          <dt className="order-2 text-xs text-slate-500">
            {c.href ? (
              <Link href={c.href} className="outline-none after:absolute after:inset-0">
                {c.label}
              </Link>
            ) : (
              c.label
            )}
          </dt>
          <dd>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-compass-50 text-compass-600 [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
              {c.icon}
            </span>
            <span className={`mt-2 block text-2xl font-bold tracking-tight ${c.alert ? "text-red-600" : "text-slate-900"}`}>{c.value}</span>
          </dd>
          {c.sub && <dd className="order-3 text-xs text-slate-500">{c.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
