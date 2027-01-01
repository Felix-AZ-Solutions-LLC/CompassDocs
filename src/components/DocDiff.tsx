"use client";

// The rendered block diff as a component (A3, 1.10.0): what changed between
// two texts, through the real markdown pipeline. Removed blocks are tinted
// red, added blocks green, each with a label; long unchanged runs fold so the
// changes stay in view. The re-confirmation question shows it, and the version
// history shows its RenderedDiff, so both are the same evidence.

import { useMemo, useState } from "react";
import { UnfoldVertical } from "lucide-react";
import { diffBlocks, pairBlocks } from "@/lib/diff";
import type { BlockDiffRow } from "@/lib/diff";
import { wordMarksOf } from "@/lib/md-words";
import type { UrlRewrite } from "@/lib/md-url-rewrite";
import { Button } from "./Button";
import { SectionEmpty } from "./form";
import { MarkdownView } from "./MarkdownView";

const CELL: Record<string, string> = {
  del: "bg-red-50 dark:bg-red-950/40",
  add: "bg-emerald-50 dark:bg-emerald-950/40",
};

export function DocDiff({
  oldText,
  newText,
  oldTitle,
  newTitle,
  docKey,
  className = "",
}: {
  oldText: string;
  newText: string;
  /** When both titles are given and differ, the title change leads the diff. */
  oldTitle?: string;
  newTitle?: string;
  /** Namespaces checklist state inside rendered blocks (MarkdownView). */
  docKey: string;
  className?: string;
}) {
  const blocks = useMemo(() => diffBlocks(oldText, newText), [oldText, newText]);
  const [expanded, setExpanded] = useState(false);
  const titleChanged = oldTitle != null && newTitle != null && oldTitle.trim() !== newTitle.trim();
  const textChanged = blocks.some((b) => b.type !== "same");

  if (!textChanged && !titleChanged) {
    return <SectionEmpty className={`px-5 py-4 ${className}`.trim()}>No changes to the text.</SectionEmpty>;
  }

  return (
    <div className={className}>
      {titleChanged && (
        <div className="border-b border-slate-100 px-4 py-2 font-mono text-xs">
          <div className={`rounded-sm px-2 py-0.5 ${CELL.del}`}>
            <span className="mr-1 select-none text-red-400">−</span>
            {oldTitle}
          </div>
          <div className={`mt-0.5 rounded-sm px-2 py-0.5 ${CELL.add}`}>
            <span className="mr-1 select-none text-emerald-500">+</span>
            {newTitle}
          </div>
        </div>
      )}
      {textChanged && (
        <RenderedDiff blocks={blocks} docKey={docKey} expanded={expanded} onExpand={() => setExpanded(true)} />
      )}
    </div>
  );
}

/**
 * Doc-layout compare: blocks render through the real markdown pipeline. In a
 * passage that was rewritten the words that changed are marked as well
 * (1.36.0): struck through where they went, underlined where they came.
 * The version history's comparison is this component too.
 */
export function RenderedDiff({
  blocks,
  docKey,
  expanded,
  onExpand,
  oldFiles,
  newFiles,
}: {
  blocks: BlockDiffRow[];
  docKey: string;
  expanded: boolean;
  onExpand: () => void;
  /** Where each side's files are, when some were replaced in between. */
  oldFiles?: UrlRewrite;
  newFiles?: UrlRewrite;
}) {
  // A rewritten passage reads Removed then Added, not all-removed-then-all-added.
  const keyed = useMemo(
    () =>
      pairBlocks(blocks).map((b, key) => {
        const both = b.other === undefined ? null : b.type === "del" ? wordMarksOf(b.text, b.other) : wordMarksOf(b.other, b.text);
        return { ...b, key, marks: b.type === "del" ? both?.del : both?.ins };
      }),
    [blocks]
  );

  // Fold unchanged runs (keep one block of context around each change).
  type Row = (typeof keyed)[number];
  type Chunk = { fold?: number; rows?: Row[] };
  const chunks: Chunk[] = [];
  if (expanded) {
    chunks.push({ rows: keyed });
  } else {
    const keep = new Array<boolean>(keyed.length).fill(false);
    keyed.forEach((b, i) => {
      if (b.type !== "same") {
        for (let k = Math.max(0, i - 1); k <= Math.min(keyed.length - 1, i + 1); k++) keep[k] = true;
      }
    });
    let hidden = 0;
    let buf: Row[] = [];
    const flush = () => {
      if (buf.length) chunks.push({ rows: buf });
      buf = [];
    };
    keyed.forEach((b, i) => {
      if (keep[i]) {
        if (hidden > 0) {
          flush();
          chunks.push({ fold: hidden });
          hidden = 0;
        }
        buf.push(b);
      } else hidden++;
    });
    flush();
    if (hidden > 0) chunks.push({ fold: hidden });
  }

  const tint: Record<BlockDiffRow["type"], string> = {
    same: "",
    del: "rounded-lg border-l-2 border-red-300 bg-red-50/70 px-3 py-1 dark:border-red-800 dark:bg-red-950/30",
    add: "rounded-lg border-l-2 border-emerald-300 bg-emerald-50/70 px-3 py-1 dark:border-emerald-800 dark:bg-emerald-950/30",
  };
  const label: Record<"del" | "add", [string, string]> = {
    del: ["Removed", "text-red-700 dark:text-red-300"],
    add: ["Added", "text-emerald-700 dark:text-emerald-300"],
  };

  return (
    <article className="space-y-3 px-5 py-4">
      {chunks.map((c, ci) =>
        c.fold !== undefined ? (
          <div key={`f${ci}`} className="rounded-md bg-slate-50/80 py-1 text-center">
            <Button variant="ghost" size="sm" icon={<UnfoldVertical />} onClick={onExpand}>
              Show {c.fold} unchanged section{c.fold === 1 ? "" : "s"}
            </Button>
          </div>
        ) : (
          (c.rows ?? []).map((b) => (
            <div key={b.key} className={tint[b.type]}>
              {b.type !== "same" && <div className={`mb-1 text-3xs font-semibold uppercase tracking-wider ${label[b.type][1]}`}>{label[b.type][0]}</div>}
              <MarkdownView content={b.text} docKey={`${docKey}-${b.key}`} checklistProgress={false} rewriteUrl={b.type === "del" ? oldFiles : newFiles} wordMarks={b.marks} pageBreaks="mark" />
            </div>
          ))
        )
      )}
    </article>
  );
}
