// The facts box at the top of a policy or a procedure (1.38.0): who it applies
// to, who owns it, when somebody last reviewed it, and the "In short" points.
// It fills itself in from what the document already keeps: nothing to switch
// on, only what exists is shown, and with nothing to say there is no box.
// A handbook has the same box with what it adds of its own (1.39.0, `more`:
// the version, who approved it, from when it counts).
// Server-safe.

import Link from "next/link";
import type { ReactNode } from "react";
import { boldRuns } from "@/components/handbooks/reader/InShort";
import type { DocType } from "@/lib/types";
import type { Byline } from "./DocTitle";

/** The types that have the box. */
export const hasFacts = (type: DocType): boolean => type === "policy" || type === "sop";

export function DocFacts({
  appliesTo = "",
  owner = null,
  lastReviewed,
  points,
  more = [],
  shortId,
}: {
  appliesTo?: string;
  /** Left out for anybody who isn't signed in: nobody is named on a public page. */
  owner?: Byline | null;
  /** The day, formatted for this reader; null when nobody has reviewed it. */
  lastReviewed: string | null;
  points: string[];
  /** Facts as they are, before the others; an empty one is left out. */
  more?: { label: string; value: string }[];
  /** What a contents list calls "In short" by. */
  shortId?: string;
}) {
  const facts: [string, ReactNode][] = more.filter((f) => f.value.trim()).map((f) => [f.label, f.value]);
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
        <div className="doc-facts-short scroll-mt-20" id={shortId}>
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
