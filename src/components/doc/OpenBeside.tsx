"use client";

// Linked documents open beside (1.37.0, STYLEGUIDE §A linked document opens
// beside). Mounted once on a document's page: a plain click on a link to
// another document, in the article or on anything with data-doc-link="12",
// slides that document in from the right (a sheet from the bottom on a phone).
// Ctrl, Cmd, Shift and the middle button do what they do to any link, and so
// does every click without JavaScript.
//
//   - The panel is one history entry, kept in the entry itself: Back closes
//     it, a reload and coming back from "Open in full" find it again. A link
//     inside it opens in the same panel, with an arrow back, and adds none.
//   - Beside, not over: on a wide screen the page under it can still be read
//     and scrolled. On a phone it is a sheet over the page (useModalOverlay).
//   - Its text is drawn by MarkdownView, as on the page, loaded the first
//     time a link is pointed at.

import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, ArrowRight, FileQuestion, FileText, ShieldCheck, X } from "lucide-react";
import { StatusBadge, TypeBadge } from "@/components/Badges";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import { EmptyState } from "@/components/form";
import { useModalOverlay } from "@/components/overlay/useModalOverlay";
import { RelativeTime } from "@/components/RelativeTime";
import { Skeleton } from "@/components/Skeleton";
import { DocFacts } from "./DocFacts";
import { docAddress, replacedFiles, type BesideDocument, type BesideStop } from "@/lib/beside";
import { idsOfHeadings, reveal } from "@/lib/open-heading";
import { bindEscapeDispatcher, pushOverlay } from "@/lib/overlay-stack";
import { entryPushed } from "@/lib/scroll-memory";
import { previewHref } from "@/lib/file-preview-shared";
import { TYPE_LABEL } from "@/lib/ui";

const loadText = () => import("@/components/MarkdownView").then((m) => ({ default: m.MarkdownView }));
const Text = lazy(loadText);

/** Where the history entry keeps what is open: the documents, the last one on top. */
const KEY = "compassBeside";
const PHONE = "(max-width: 767px)";

function kept(): BesideStop[] {
  const raw = (window.history.state as Record<string, unknown> | null)?.[KEY];
  return Array.isArray(raw) ? raw.filter((s): s is BesideStop => typeof s?.id === "number" && typeof s?.hash === "string") : [];
}

type Answer = BesideDocument | "missing" | "failed";

/** A click that a link answers by going there itself. */
const plain = (e: MouseEvent) => e.button === 0 && !e.defaultPrevented && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** The document a click is for, when this is where it opens. */
function stopAt(target: EventTarget | null, panel: HTMLElement | null): BesideStop | null {
  if (!(target instanceof Element)) return null;
  const marked = target.closest<HTMLElement>("[data-doc-link]");
  const a = target.closest<HTMLAnchorElement>("a[href]");
  if (a && ((a.target && a.target !== "_self") || a.hasAttribute("download"))) return null;
  const to = a ? docAddress(a.getAttribute("href")!, window.location.href) : null;
  if (marked) {
    const id = Number(marked.dataset.docLink);
    return Number.isInteger(id) && id > 0 ? { id, hash: to?.id === id ? to.hash : "" } : null;
  }
  return to && (a!.closest("#main article.doc-read") || (panel?.contains(a) && a!.closest("article"))) ? to : null;
}

export function OpenBeside({ docId }: { /** The document on the page. */ docId: number }) {
  const [stack, setStack] = useState<BesideStop[]>([]);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const now = useRef(stack);
  now.current = stack;
  // The entry on screen is the panel's, also once a refresh of the page has rewritten what it keeps.
  const ours = useRef(false);

  // The entry says what is open: on arrival, after Back and after Forward.
  useEffect(() => {
    const read = () => {
      const was = kept();
      ours.current = was.length > 0;
      setStack(was);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const show = useCallback((next: BesideStop[]) => {
    const { history, location } = window;
    const state = { ...(history.state as object | null), [KEY]: next };
    if (ours.current) history.replaceState(state, "", location.href);
    else {
      history.pushState(state, "", location.href);
      entryPushed();
    }
    ours.current = true;
    setStack(next);
  }, []);
  const close = useCallback(() => {
    if (ours.current) window.history.back();
    ours.current = false;
    setStack([]);
  }, []);

  // Before React's own handlers, so a Next link sees the click is taken.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!plain(e)) return;
      const inside = panel.current?.contains(e.target as Node) ?? false;
      // A section of the document in the panel, not of the page.
      const own = inside ? (e.target as Element).closest?.("article a[href^='#']")?.getAttribute("href") : null;
      if (own) {
        e.preventDefault();
        return toHeading(panel.current!, docAddress(`/doc/1${own}`, window.location.href)?.hash ?? "");
      }
      const stop = stopAt(e.target, panel.current);
      if (!stop) return;
      if (stop.id === docId) {
        // The page under it: one of its headings is a place on this page already.
        if (stop.hash || !inside) return;
        e.preventDefault();
        return close();
      }
      e.preventDefault();
      if (inside) return show([...now.current, stop]);
      opener.current = (e.target as Element).closest<HTMLElement>("a[href], button, [tabindex]");
      show([stop]);
    };
    const onPoint = (e: Event) => {
      if (stopAt(e.target, panel.current)) void loadText();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerover", onPoint, { passive: true });
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerover", onPoint);
    };
  }, [docId, show, close]);

  // Closed: on from the link that opened it, with the page where it was.
  const open = stack.length > 0;
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !open) {
      const link = opener.current;
      opener.current = null;
      if (link?.isConnected) link.focus({ preventScroll: true });
    }
    was.current = open;
  }, [open]);

  if (!open) return null;
  return createPortal(<Panel ref={panel} stack={stack} onBack={() => show(stack.slice(0, -1))} onClose={close} />, document.body);
}

/** The panel has the title as its h2: the text's own headings are drawn a level lower. */
const LOWER = 1;
/** Clear of the panel's own bar. */
const PANEL_BAR_PX = 72;

function toHeading(panel: HTMLElement, id: string): void {
  const text = panel.querySelector("article");
  const h = text && [...idsOfHeadings(text, LOWER)].find(([, own]) => own === id)?.[0];
  if (!h) return;
  reveal(h);
  panel.scrollTop += h.getBoundingClientRect().top - panel.getBoundingClientRect().top - PANEL_BAR_PX;
}

function Panel({ ref, stack, onBack, onClose }: { ref: React.RefObject<HTMLElement | null>; stack: BesideStop[]; onBack: () => void; onClose: () => void }) {
  const stop = stack[stack.length - 1];
  const title = useId();
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const apply = () => setPhone(mq.matches);
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // Escape reaches the top-most layer only, a picture opened from the panel first.
  useModalOverlay(phone, onClose, { panelRef: ref });
  const closing = useRef(onClose);
  useEffect(() => {
    closing.current = onClose;
  });
  useEffect(() => {
    if (phone) return;
    const pop = pushOverlay(() => closing.current());
    const unbind = bindEscapeDispatcher();
    return () => {
      unbind();
      pop();
    };
  }, [phone]);

  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [tries, setTries] = useState(0);
  const answer = answers[stop.id];
  const asked = answer !== undefined;
  useEffect(() => {
    if (asked) return;
    const stopAsking = new AbortController();
    fetch(`/api/documents/${stop.id}/beside`, { signal: stopAsking.signal })
      .then(async (r): Promise<Answer> => (r.ok ? ((await r.json()) as { doc: BesideDocument }).doc : r.status === 404 ? "missing" : "failed"))
      .catch((): Answer => "failed")
      .then((a) => {
        if (!stopAsking.signal.aborted) setAnswers((all) => ({ ...all, [stop.id]: a }));
      });
    return () => stopAsking.abort();
  }, [stop.id, asked, tries]);

  // Each document where it was left: the top, the heading asked for, or where Back found it.
  const places = useRef<number[]>([]);
  const depth = stack.length;
  const shownDepth = useRef(0);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [ref, depth, stop.id]);
  const drawn = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const back = depth < shownDepth.current;
    shownDepth.current = depth;
    el.scrollTop = back ? (places.current[depth] ?? 0) : 0;
    if (back || !stop.hash) return;
    toHeading(el, stop.hash);
    // And a frame later, when its tabs are listening: the heading may be in one that is closed.
    requestAnimationFrame(() => el.isConnected && toHeading(el, stop.hash));
  }, [ref, depth, stop.hash]);

  const doc = typeof answer === "object" ? answer : null;
  return (
    <>
      {phone && <div className="cmd-scrim fixed inset-0 z-40 print:hidden" aria-hidden onClick={onClose} />}
      <aside
        ref={ref}
        role="dialog"
        aria-modal={phone || undefined}
        aria-labelledby={title}
        tabIndex={-1}
        data-beside
        onScroll={(e) => {
          places.current[depth] = e.currentTarget.scrollTop;
        }}
        className="beside fixed z-40 overflow-y-auto overscroll-contain bg-surface shadow-modal outline-none print:hidden"
      >
        <div data-beside-bar className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-100 bg-surface px-5 py-3">
          {depth > 1 && (
            <button type="button" onClick={onBack} aria-label="Back to the document before" data-tt="Back" data-tt-pos="bottom" className={iconButtonClass("quiet", "md", "-ml-2 pointer-coarse:h-11 pointer-coarse:w-11")}>
              <ArrowLeft aria-hidden />
            </button>
          )}
          <span className="flex min-w-0 flex-1 items-center gap-2">
            {doc && <TypeBadge type={doc.type} />}
            {doc?.status === "draft" && <StatusBadge status="draft" />}
          </span>
          {answer !== "missing" && (
            <Link href={`/doc/${stop.id}${stop.hash ? `#${encodeURIComponent(stop.hash)}` : ""}`} data-full className={buttonClass("secondary", "sm", "pointer-coarse:h-11")}>
              Open in full <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
          <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" data-tt-pos="bottom" className={iconButtonClass("bordered", "sm", "pointer-coarse:h-11 pointer-coarse:w-11")}>
            <X aria-hidden />
          </button>
        </div>
        <div className="px-5 pb-12 pt-5">
          {doc ? (
            <Suspense fallback={<Waiting label={title} />}>
              <Drawn key={`${doc.id} ${depth}`} onDrawn={drawn}>
                <h2 id={title} className="text-2xl font-bold tracking-tight text-slate-900">
                  {doc.title}
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  {TYPE_LABEL[doc.type]} · Updated <RelativeTime value={doc.updated_at} /> by {doc.author} · {doc.minutes} min read
                </p>
                {doc.confirm && (
                  <p className="notice-info mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>You&rsquo;re asked to confirm that you have read this. Open it in full to do that.</span>
                  </p>
                )}
                {doc.summary && <p className="mt-4 leading-relaxed text-slate-600">{doc.summary}</p>}
                {doc.facts && (
                  <div className="mt-4 empty:hidden">
                    <DocFacts {...doc.facts} owner={doc.facts.owner ? { name: doc.facts.owner, href: null } : null} />
                  </div>
                )}
                <article className="doc-read mt-6">
                  <Text content={doc.content} docKey={`doc-${doc.id}`} dropTitle={doc.title} headingOffset={LOWER} reading={`/doc/${doc.id}`} slideBreaks={doc.deck ? "hidden" : undefined} rewriteUrl={replacedFiles(doc.replaced)} />
                </article>
                {doc.pdfs.map((f) => (
                  <p key={f.id} className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 py-2 pl-4 pr-2 text-sm">
                    <FileText className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                    <span className="min-w-0 flex-1 font-medium text-slate-800 [overflow-wrap:anywhere]">{f.filename}</span>
                    <a href={previewHref(`/api/attachments/${f.id}`)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.filename} in a new tab`} className={buttonClass("secondary", "sm", "pointer-coarse:h-11")}>
                      Open
                    </a>
                  </p>
                ))}
              </Drawn>
            </Suspense>
          ) : answer === "missing" ? (
            <EmptyState
              icon={<FileQuestion />}
              title={<span id={title}>Page not found</span>}
              body="It may have been deleted, moved to Trash, or it’s in a space you can’t see. If a colleague sent you the link, ask them to check it still exists and that you have access to its space."
            />
          ) : answer === "failed" ? (
            <div role="alert">
              <h2 id={title} className="font-semibold text-slate-900">
                Couldn&rsquo;t open this document here.
              </h2>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setAnswers(({ [stop.id]: _, ...rest }) => rest);
                  setTries((n) => n + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : (
            <Waiting label={title} />
          )}
        </div>
      </aside>
    </>
  );
}

/** Says when its text is on the page: a lazy part that is still arriving holds its effects back. */
function Drawn({ onDrawn, children }: { onDrawn: () => void; children: React.ReactNode }) {
  const once = useRef(onDrawn);
  useLayoutEffect(() => once.current(), []);
  return <>{children}</>;
}

function Waiting({ label }: { label: string }) {
  return (
    <div role="status">
      <span id={label} className="sr-only">
        Opening the document…
      </span>
      <Skeleton className="h-7 w-3/4" />
      <Skeleton className="mt-3 h-4 w-1/2" />
      <Skeleton className="mt-8 h-4 w-full" />
      <Skeleton className="mt-2 h-4 w-11/12" />
      <Skeleton className="mt-2 h-4 w-4/5" />
    </div>
  );
}
