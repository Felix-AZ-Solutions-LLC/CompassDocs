// The facts box at the top of a policy or a procedure (1.38.0): who it applies
// to, who owns it, when somebody last reviewed it, and the "In short" points.
// It fills itself in from what the document already keeps: nothing to switch
// on, only what exists is shown, and with nothing to say there is no box.
// The same facts the handbook reader has (components/handbooks/reader).
// Server-safe.

import Link from "next/link";
import type { ReactNode } from "react";
import { boldRuns } from "@/components/handbooks/reader/InShort";
import type { DocType } from "@/lib/types";
import type { Byline } from "./DocTitle";

/** The types that have the box. */
export const hasFacts = (type: DocType): boolean => type === "policy" || type === "sop";

export function DocFacts({
  appliesTo,
  owner,
  lastReviewed,
  points,
}: {
  appliesTo: string;
  owner: Byline | null;
  /** The day, formatted for this reader; null when nobody has reviewed it. */
  lastReviewed: string | null;
  points: string[];
}) {
  const facts: [string, ReactNode][] = [];
  if (appliesTo.trim()) facts.push(["Applies to", appliesTo.trim()]);
  if (owner?.name)
    facts.push([
      "Owner",
      owner.href ? (
        <Link href={owner.href} className="hover:text-compass-700 hover:underline" data-tt={owner.about || undefined}>
          {owner.name}
        </Link>
      ) : (
        owner.name
      ),
    ]);
  if (lastReviewed) facts.push(["Last reviewed", lastReviewed]);
  const short = points.map((p) => p.trim()).filter(Boolean);
  if (!facts.length && !short.length) return null;
  return (
    <dl className="doc-facts" aria-label="Key facts" data-doc-facts>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      {short.length > 0 && (
        <div className="doc-facts-short">
          <dt>In short</dt>
          <dd>
            <ul>
              {short.map((p, i) => (
                <li key={i}>{boldRuns(p)}</li>
              ))}
            </ul>
          </dd>
        </div>
      )}
    </dl>
  );
}
