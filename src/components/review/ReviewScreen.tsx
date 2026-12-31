"use client";

// The review queue (1.29.13, STYLEGUIDE §The review queue): what waits on
// the left, the open one on the right. On a phone the list is the page and
// one opens as a page of its own, so Back returns to the list.
//
// The server draws the rows from the address (`show`, `q`, `page`); the open
// one (`open`) is fetched, with everything its decision needs. /due-for-review
// is the same screen with `only="due"`.

import { useCallback, useEffect, useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, ClipboardList, House } from "lucide-react";
import { BackLink } from "@/components/BackLink";
import { BulkBar, BulkButton } from "@/components/BulkBar";
import { buttonClass } from "@/components/Button";
import { EmptyState, SectionEmpty } from "@/components/form";
import { ListFilter } from "@/components/ListFilter";
import { Pager } from "@/components/Pager";
import { ReconfirmHost } from "@/components/ReconfirmModal";
import { ScrollPane } from "@/components/ScrollPane";
import { Segmented } from "@/components/Segmented";
import { useFormatDate } from "@/components/SettingsProvider";
import { LoadingRow } from "@/components/Spinner";
import { toastUndo } from "@/components/toast-undo";
import { toast } from "@/components/Toasts";
import { matching, oneOf, text, useListParam, whole } from "@/lib/use-list-state";
import { withParams } from "@/lib/list-params";
import { REVIEW_KINDS, STILL_CORRECT_MAX, type ReviewDetail, type ReviewKind, type ReviewQueue, type ReviewRow } from "@/lib/review-shared";
import { timeAgo } from "@/lib/ui";
import { ChangePane } from "./ChangePane";
import { DuePane } from "./DuePane";
import { SuggestionPane } from "./SuggestionPane";

const GROUP: Record<ReviewKind, string> = { changes: "Changes", suggestions: "Suggestions", due: "Due for review" };
/** Beside the list from here on; below it, one at a time (Tailwind's lg). */
const WIDE = "(min-width: 1024px)";

type Open = { key: string; detail?: ReviewDetail; error?: string; again?: boolean };

export function ReviewScreen({ queue, page, pageSize, only, header, empty }: { queue: ReviewQueue; /** The page of the one kind shown. */ page: number; pageSize: number; only?: "due"; header: ReactNode; /** What an empty queue says. */ empty: { title: string; body: string } }) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [loading, start] = useTransition();
  const go = useCallback((href: string) => start(() => router.replace(href, { scroll: false })), [router]);
  const [show, setShow] = useListParam("show", oneOf(["all", ...REVIEW_KINDS], "all"), { go, clears: ["page", "open"] });
  const [q, setQ] = useListParam("q", text(), { go, clears: ["page", "open"] });
  const [, setPage] = useListParam("page", whole(), { go, clears: ["open"] });
  const [open, setOpen] = useListParam("open", matching(/^(changes|suggestions|due)-\d+$/));

  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const read = () => setWide(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  // Decided here and still in the rows the server drew before.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const here = only ? "/due-for-review" : "/review";
  const kinds = only ? [only] : REVIEW_KINDS.filter((k) => show === "all" || show === k);
  const rows = (k: ReviewKind) => queue[k].rows.filter((r) => !gone.has(r.key));
  const left = (k: ReviewKind) => queue[k].total - (queue[k].rows.length - rows(k).length);
  const listed = kinds.flatMap(rows);
  const total = kinds.reduce((n, k) => n + left(k), 0);
  // Beside the list something is always open; on a phone only what was pressed.
  const current = open || (wide ? (listed[0]?.key ?? "") : "");

  // --- The open one -----------------------------------------------------------
  const [pane, setPane] = useState<Open | null>(null);
  const [turn, setTurn] = useState({ n: 0, again: false });
  const heading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  /** The heading takes the focus once the pane is there: after a decision, and when one opens as a page. */
  const focusNext = useRef(false);

  useEffect(() => {
    if (!current) return setPane(null);
    const stop = new AbortController();
    void (async () => {
      let next: Open;
      try {
        const res = await fetch(`/api/review/${current}`, { signal: stop.signal });
        const body = (await res.json().catch(() => null)) as { detail?: ReviewDetail; error?: string } | null;
        if (res.status === 404 || res.status === 409) {
          // Dealt with meanwhile: off the list, and what happened stays on the right.
          setGone((g) => new Set(g).add(current));
          setOpen(current);
        }
        next = res.ok && body?.detail ? { key: current, detail: body.detail, again: turn.again } : { key: current, error: res.status === 404 ? "This isn't in your queue any more." : body?.error || "Couldn't load this. Try again." };
      } catch {
        if (stop.signal.aborted) return;
        next = { key: current, error: "Couldn't reach the server. Try again." };
      }
      if (!stop.signal.aborted) setPane(next);
    })();
    return () => stop.abort();
  }, [current, turn, setOpen]);

  const shown = pane?.key === current ? pane : null;
  useEffect(() => {
    if (!shown?.detail || !focusNext.current) return;
    focusNext.current = false;
    heading.current?.focus();
  }, [shown]);

  const pushed = useRef(false);

  function openRow(e: MouseEvent, key: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setTurn((t) => ({ n: t.n + 1, again: false }));
    if (wide) return setOpen(key);
    // A page of its own on a phone: Back is the list, where it was.
    pushed.current = true;
    focusNext.current = true;
    window.history.pushState(null, "", window.location.pathname + withParams(window.location.search, { open: key }));
  }

  function backToList() {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else setOpen("");
    requestAnimationFrame(() => listHeading.current?.focus());
  }

  /** These left the queue: open the next one, or go back to the list. */
  function done(keys: string[]) {
    const after = new Set([...gone, ...keys]);
    const at = listed.findIndex((r) => r.key === current);
    const next = keys.includes(current) ? (listed.slice(at + 1).find((r) => !after.has(r.key)) ?? listed.find((r) => !after.has(r.key))) : undefined;
    setGone(after);
    if (keys.includes(current)) {
      setTurn((t) => ({ n: t.n + 1, again: false }));
      if (!wide) backToList();
      else {
        focusNext.current = !!next;
        setOpen(next?.key ?? "");
        if (!next) requestAnimationFrame(() => listHeading.current?.focus());
      }
    }
    router.refresh();
  }

  // --- Still correct ----------------------------------------------------------
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [checking, setChecking] = useState(false);
  const dueRows = kinds.includes("due") ? rows("due").filter((r) => r.can) : [];
  const chosen = dueRows.filter((r) => picked.has(r.id));

  async function stillCorrect(items: { id: number; due: string }[]) {
    if (checking) return;
    setChecking(true);
    try {
      const res = await fetch("/api/review/still-correct", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
      const body = (await res.json().catch(() => null)) as { done?: number[]; skipped?: { id: number; title: string; reason: string }[]; undo?: string; error?: string } | null;
      if (!res.ok || !body?.done) return toast("error", body?.error || "Couldn't save that. Try again.");
      const { done: checked, skipped = [], undo } = body;
      const keys = checked.map((id) => `due-${id}`);
      if (checked.length) {
        const what = checked.length === 1 ? "Marked as still correct." : `${checked.length} documents marked as still correct.`;
        if (undo) {
          toastUndo(what, () => fetch("/api/review/still-correct", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "undo", token: undo }) }), {
            done: "Due for review again.",
            after: (ok) => {
              if (ok) setGone((g) => new Set([...g].filter((k) => !keys.includes(k))));
            },
          });
        } else toast("ok", what);
      }
      if (skipped.length) toast("error", skipped.length === 1 ? `“${skipped[0].title}” was left alone: ${skipped[0].reason}.` : `${skipped.length} documents were left alone: ${skipped[0].reason}.`);
      setPicked(new Set());
      // One that somebody else dealt with has nothing to decide either.
      done([...keys, ...skipped.map((s) => `due-${s.id}`)]);
    } catch {
      toast("error", "Couldn't reach the server. Nothing was saved; try again.");
    } finally {
      setChecking(false);
    }
  }

  // --- Drawing ------------------------------------------------------------------
  const sub = (r: ReviewRow) =>
    r.kind === "due" ? [`Due ${fmt.due(r.at)}`, r.by && `Checked by ${r.by}`] : [r.by, r.what, timeAgo(r.at)];

  if (total === 0 && !q && show === "all" && !open) {
    return (
      <>
        {header}
        <EmptyState icon={<ClipboardList />} title={empty.title} body={empty.body} action={only ? undefined : { href: "/", label: "Back to dashboard", icon: <House /> }} />
      </>
    );
  }

  const all = REVIEW_KINDS.reduce((n, k) => n + left(k), 0);
  const one = only ?? (show === "all" ? null : show);
  const pager = one && left(one) > pageSize && <Pager page={page} limit={pageSize} total={left(one)} onPage={setPage} busy={loading} />;

  return (
    <>
      <ReconfirmHost />
      <div className={open ? "max-lg:hidden" : ""}>{header}</div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
        <ScrollPane name="review" className={`min-w-0 space-y-3 lg:sticky lg:top-0 lg:max-h-[calc(var(--pane-h,100vh)-3rem)] lg:overflow-y-auto lg:p-0.5 ${open ? "max-lg:hidden" : ""}`} aria-busy={loading}>
          <h2 ref={listHeading} tabIndex={-1} className="sr-only">
            {only ? "Documents due" : "Waiting for you"}
          </h2>
          {!only && (
            <Segmented
              size="sm"
              label="Show"
              value={show}
              onChange={setShow}
              options={[
                { value: "all", label: "All" },
                { value: "changes", label: "Changes" },
                { value: "suggestions", label: "Suggestions" },
                { value: "due", label: "Due" },
              ]}
            />
          )}
          {(only || all > 8 || q) && <ListFilter value={q} onChange={setQ} label={only ? "Filter documents due for review" : "Filter the review queue"} placeholder="Title, name or space…" noun={only ? "documents" : "items"} shown={total} total={total} />}
          {chosen.length > 0 && (
            <BulkBar label="Selected documents" count={chosen.length} busy={checking} onClear={() => setPicked(new Set())}>
              <BulkButton icon={<Check />} busy={checking} over={chosen.length > STILL_CORRECT_MAX ? `Up to ${STILL_CORRECT_MAX} documents at a time.` : undefined} onClick={() => void stillCorrect(chosen.map((r) => ({ id: r.id, due: r.at })))}>
                Still correct
              </BulkButton>
            </BulkBar>
          )}
          {listed.length === 0 && <SectionEmpty className="px-4 py-6">{q ? "Nothing matches your filter." : "Nothing of this kind is waiting."}</SectionEmpty>}
          {kinds
            .filter((k) => rows(k).length > 0)
            .map((k) => (
              <section key={k} aria-labelledby={`review-${k}`}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h3 id={`review-${k}`} className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {GROUP[k]} ({left(k)})
                  </h3>
                  {k === "due" && dueRows.length > 1 && (
                    <button type="button" className="link text-xs font-medium" onClick={() => setPicked(chosen.length === dueRows.length ? new Set() : new Set(dueRows.map((r) => r.id)))}>
                      {chosen.length === dueRows.length ? "Select none" : "Select all"}
                    </button>
                  )}
                </div>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
                  {rows(k).map((r) => {
                    const on = r.key === current;
                    return (
                      <li key={r.key} className={`flex items-start ${on ? "bg-compass-50" : "hover:bg-slate-50"}`}>
                        {k === "due" && r.can && (
                          <label className="flex shrink-0 cursor-pointer self-stretch py-3 pl-3 pr-1">
                            <input
                              type="checkbox"
                              className="mt-1"
                              aria-label={`Select ${r.title}`}
                              checked={picked.has(r.id)}
                              onChange={() =>
                                setPicked((p) => {
                                  const n = new Set(p);
                                  if (!n.delete(r.id)) n.add(r.id);
                                  return n;
                                })
                              }
                            />
                          </label>
                        )}
                        <Link
                          href={here + withParams("", { show: show === "all" ? null : show, q: q || null, page: page ? String(page) : null, open: r.key })}
                          prefetch={false}
                          onClick={(e) => openRow(e, r.key)}
                          aria-current={on ? "true" : undefined}
                          className="block min-w-0 flex-1 px-3 py-2.5"
                        >
                          <span className={`line-clamp-2 break-words text-sm font-medium ${on ? "text-compass-ink-strong" : "text-slate-900"}`}>{r.title}</span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500" suppressHydrationWarning>
                            {sub(r).filter(Boolean).join(" · ")}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {show === "all" && !only && left(k) > rows(k).length && (
                  <button type="button" className={buttonClass("ghost", "sm", "mt-1")} onClick={() => setShow(k)}>
                    Show all {left(k)}
                  </button>
                )}
              </section>
            ))}
          {pager}
        </ScrollPane>

        <div className={`min-w-0 ${open ? "" : "max-lg:hidden"}`}>
          {open && (
            <BackLink
              href={here}
              label={only ? "Due for review" : "Review queue"}
              className="mb-3 lg:hidden"
              onClick={(e) => {
                e.preventDefault();
                backToList();
              }}
            />
          )}
          {!current ? null : !shown ? (
            <LoadingRow className="py-16" />
          ) : shown.detail ? (
            <div key={shown.key}>
              {shown.detail.kind === "changes" ? (
                <ChangePane detail={shown.detail} shownAgain={!!shown.again} headingRef={heading} onDone={() => done([shown.key])} onChanged={() => setTurn((t) => ({ n: t.n + 1, again: true }))} />
              ) : shown.detail.kind === "suggestions" ? (
                <SuggestionPane detail={shown.detail} headingRef={heading} onDone={() => done([shown.key])} onChanged={() => setTurn((t) => ({ n: t.n + 1, again: false }))} />
              ) : (
                <DuePane
                  detail={shown.detail}
                  headingRef={heading}
                  busy={checking}
                  onStillCorrect={() => {
                    if (shown.detail?.kind === "due") void stillCorrect([{ id: shown.detail.id, due: shown.detail.due_at }]);
                  }}
                />
              )}
            </div>
          ) : (
            <div role="status" className="rounded-xl border border-slate-200 bg-surface p-4 text-sm text-slate-600 shadow-xs">
              {shown.error}{" "}
              <button type="button" className="link font-medium" onClick={() => (listed.some((r) => r.key === shown.key) ? setTurn((t) => ({ n: t.n + 1, again: false })) : wide ? setOpen("") : backToList())}>
                {listed.some((r) => r.key === shown.key) ? "Try again" : "Close"}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
