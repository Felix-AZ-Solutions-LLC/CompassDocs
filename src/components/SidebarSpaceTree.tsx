"use client";

// The pages of one space in the sidebar, read a level at a time as levels
// are opened (GET /api/spaces/[id]/tree, at most 100 to a level), so a space
// with thousands of documents costs one short list. The document being read
// is always in it: its parents open, its row is marked and brought into view.
// What else was opened is kept (lib/nav-tree) and open again after a reload.

import { useEffect, useRef, useState } from "react";
import { LoadingRow } from "@/components/Spinner";
import { iconButtonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { SectionEmpty } from "@/components/form";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import type { PageRow } from "@/lib/doc-tree";
import type { TreeOpen } from "@/lib/nav-tree";
import { usePagesVersion, type Place } from "./nav/nav-place";

/** Which branches are open: turned by hand, being read (`here`), or kept from before. SidebarClient holds it. */
export interface TreeTurns {
  isOpen: (kind: keyof TreeOpen, id: number, here: boolean) => boolean;
  turn: (kind: keyof TreeOpen, id: number, open: boolean) => void;
}

const indent = (depth: number) => ({ paddingLeft: `${depth * 0.875}rem` });

/** The marked row, once, when it becomes the one: a long tree opens where you are. A row already in sight doesn't move. */
const intoView = (row: HTMLElement | null) => row?.scrollIntoView?.({ block: "nearest" });

/** The document an address is about: its page, its editor, its history. */
const docInPath = (path: string) => Number(/^\/doc\/(\d+)(?:\/|$)/.exec(path)?.[1] ?? 0);

export function SidebarSpaceTree({
  space,
  place,
  tree,
  parent = null,
  depth = 0,
}: {
  space: { id: number; name: string; slug: string };
  /** Where the document being read is, when it is in this space. */
  place: Place | null;
  tree: TreeTurns;
  parent?: number | null;
  depth?: number;
}) {
  const path = usePathname();
  const version = usePagesVersion();
  const [level, setLevel] = useState<{ pages: PageRow[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState(false);

  // The row of this level the page being read is, or is under.
  const chain = place ? [...place.trail, place.docId] : [];
  const here = parent === null ? chain[0] : chain[chain.indexOf(parent) + 1];
  const also = parent === null || chain.includes(parent) ? here : undefined;
  // Read again when that row isn't listed as it now is: created, renamed, published, moved here.
  const row = level?.pages.find((p) => p.id === also);
  const itself = also !== undefined && also === place?.docId;
  const stale = level !== null && also !== undefined && (!row || (itself && (row.title !== place!.title || row.status !== place!.status)));
  const key = stale ? `${also}:${itself ? `${place!.title}:${place!.status}` : ""}` : "";
  const read = useRef(-1);

  useEffect(() => {
    if (level !== null && !stale && read.current === version) return; // what is listed already answers it
    let cancelled = false;
    const q = new URLSearchParams();
    if (parent !== null) q.set("parent", String(parent));
    if (also !== undefined) q.set("also", String(also));
    fetch(`/api/spaces/${space.id}/tree?${q}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (cancelled) return;
        read.current = version;
        setLevel({ pages: d.pages, more: d.more });
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // `also` is part of `key` when it matters (it isn't listed yet); `level` is this effect's own answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space.id, parent, version, key]);

  if (level === null) {
    if (failed) return <SectionEmpty className="py-1 pl-8 text-xs">Couldn&apos;t load the pages.</SectionEmpty>;
    return <LoadingRow className="justify-start py-1 pl-8 text-xs" />;
  }
  if (level.pages.length === 0) {
    // text-xs wins over SectionEmpty's text-sm: Tailwind v4 emits .text-xs
    // after .text-sm (checked against the installed build).
    return parent === null ? <SectionEmpty className="py-1 pl-8 text-xs">No pages yet.</SectionEmpty> : null;
  }
  return (
    <ul className={depth === 0 ? "mb-1" : ""}>
      {level.pages.map((p) => {
        const active = docInPath(path) === p.id;
        const open = p.children && tree.isOpen("pages", p.id, place?.trail.includes(p.id) || false);
        return (
          <li key={p.id}>
            <span
              ref={active ? intoView : undefined}
              className={`flex items-center gap-1 rounded-md py-0.5 pr-2 ${active ? "bg-compass-50 text-compass-700" : "text-slate-600 hover:bg-slate-100"}`}
              style={indent(depth)}
            >
              {p.children ? (
                <button
                  type="button"
                  onClick={() => tree.turn("pages", p.id, !open)}
                  aria-expanded={open}
                  aria-label={`Pages under ${p.title}`}
                  data-tt={open ? "Hide pages" : "Show pages"}
                  className={iconButtonClass("quiet")}
                >
                  <ChevronRight className={`transition-transform ${open ? "rotate-90" : ""}`} />
                </button>
              ) : (
                <span className="w-7 shrink-0 pointer-coarse:w-9" aria-hidden />
              )}
              <Link
                href={`/doc/${p.id}`}
                prefetch={false}
                aria-current={active ? (path === `/doc/${p.id}` ? "page" : "true") : undefined}
                className="min-w-0 flex-1 py-1 text-sm leading-snug break-words"
              >
                {p.title}
              </Link>
              {p.status === "draft" && <span className={chipClass("neutral", "sm", "shrink-0")}>Draft</span>}
            </span>
            {open && <SidebarSpaceTree space={space} place={place} tree={tree} parent={p.id} depth={depth + 1} />}
          </li>
        );
      })}
      {level.more && (
        <li className="flex py-1 pr-2" style={indent(depth)}>
          <span className="w-8 shrink-0 pointer-coarse:w-10" aria-hidden />
          <Link href={`/spaces/${space.slug}`} className="text-xs font-medium text-compass-600 hover:text-compass-700">
            See all in {space.name}
          </Link>
        </li>
      )}
    </ul>
  );
}
