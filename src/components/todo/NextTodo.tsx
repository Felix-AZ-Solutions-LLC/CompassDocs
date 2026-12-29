"use client";

// "3 left. Next: Remote work" (1.29.10): shown where someone just confirmed
// a policy or finished a training, so the next one is a click away instead
// of a trip back to the list. The handbook reader has its own Continue and
// doesn't use this. Nothing until the answer is here, and nothing at all when
// it can't be had: the confirmation above it stands on its own.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheckBig } from "lucide-react";
import { buttonClass } from "@/components/Button";
import type { NextUp, TodoKind } from "@/lib/todo-shared";

const VERB: Record<TodoKind, string> = { policy: "Read", training: "Take", approval: "Decide" };

export function NextTodo({ kind, id, className = "" }: { kind: TodoKind; id: number; className?: string }) {
  const [up, setUp] = useState<NextUp | null>(null);
  useEffect(() => {
    let on = true;
    fetch(`/api/todo?kind=${kind}&id=${id}`)
      .then((r) => (r.ok ? (r.json() as Promise<NextUp>) : null))
      .then((d) => on && setUp(d))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [kind, id]);
  // The box is there from the start, so the words are read out when they arrive.
  return (
    <div role="status" className={up ? `w-full max-w-md rounded-lg border border-slate-200 bg-canvas px-4 py-3 text-sm ${className}`.trim() : undefined}>
      {up &&
        (up.next ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-left">
            <p className="min-w-0 flex-1 text-slate-600">
              <span className="font-semibold text-slate-800">{up.left} left.</span> Next: <span className="break-words font-medium text-slate-800">{up.next.title}</span>
            </p>
            <Link href={up.next.href} aria-label={`${VERB[up.next.kind]} ${up.next.title}`} className={buttonClass("primary", "sm")}>
              {VERB[up.next.kind]} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        ) : (
          <p className="flex flex-wrap items-center justify-center gap-x-2 text-slate-600">
            <CircleCheckBig className="h-4 w-4 text-emerald-600" aria-hidden />
            That was the last one. You&apos;re up to date.
            <Link href="/todo/done" className="link font-medium">
              See what you&apos;ve done
            </Link>
          </p>
        ))}
    </div>
  );
}
