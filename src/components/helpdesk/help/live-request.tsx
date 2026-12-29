"use client";

// An open request shows a reply when it comes (1.29.7), in Get help and in
// the customer portal. The desk listens to a stream (desk/live); a customer's
// tab, or a whole company's, must not hold a connection open on a small
// server, so this asks one small question (…/version: one indexed read)
// while the tab is on show: every 15 seconds at first, slower the longer
// nothing happens, a little random so tabs don't ask together, and at once
// when the tab is shown again. A hidden tab asks nothing. Only when the
// answer moved is the request itself loaded.
//
//   useRequestVersion   the asking.
//   NewReply            says it: to a screen reader always, and as a button
//                       that goes there when the reply is out of sight.
//   KeepReplyPlace      what is around the reply box: a message arriving
//                       above it never moves the box somebody is typing in.

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { Button } from "@/components/Button";

const FIRST_MS = 15_000;
const MOST_MS = 120_000;

/** How long until the next question, after `quiet` answers with nothing new: 15 s for the first few minutes, then longer in steps, two minutes at most. */
export function nextAsk(quiet: number, random = Math.random()): number {
  const step = Math.max(0, Math.floor((quiet - 10) / 5));
  return Math.min(MOST_MS, FIRST_MS * 2 ** Math.min(step, 4)) * (0.85 + random * 0.3);
}

/** Calls `onChange` when the request's mark is no longer `version` (what the page shows). */
export function useRequestVersion(url: string, version: string | undefined, onChange: () => void): void {
  const cb = useRef(onChange);
  cb.current = onChange;
  const shown = useRef(version);
  shown.current = version;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let quiet = 0;
    let asking = false;
    // The mark a refresh was already asked for, so a page that can't take it (offline) doesn't ask for ever.
    let told = "";
    const next = () => {
      if (timer) clearTimeout(timer);
      timer = stopped || document.visibilityState !== "visible" ? null : setTimeout(() => void ask(), nextAsk(quiet));
    };
    async function ask() {
      if (asking || stopped) return;
      asking = true;
      try {
        const res = await fetch(url, { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" });
        // Signed out, or no longer theirs: the next thing they do says so.
        if (res.status === 401 || res.status === 403 || res.status === 404) stopped = true;
        const v = res.ok ? ((await res.json().catch(() => null)) as { v?: string } | null)?.v : undefined;
        if (v && shown.current && v !== shown.current && v !== told) {
          told = v;
          quiet = 0;
          cb.current();
        } else quiet++;
      } catch {
        quiet++; // offline, or the server is restarting
      } finally {
        asking = false;
        next();
      }
    }
    const onShow = () => {
      if (document.visibilityState === "visible") {
        quiet = 0;
        told = "";
        void ask();
      } else if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
    next();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", onShow);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", onShow);
    };
  }, [url]);
}

export interface LiveMessage {
  id: number;
  mine: boolean;
  author: string;
}

export const messageAnchor = (id: number) => `message-${id}`;

/** A reply that came while the page was open. `messages`: the public ones, oldest first. */
export function NewReply({ messages }: { messages: LiveMessage[] }) {
  const last = messages.at(-1);
  const seen = useRef(last?.id ?? 0);
  const [fresh, setFresh] = useState<LiveMessage | null>(null);
  const [away, setAway] = useState(false);

  useEffect(() => {
    if (!last || last.id <= seen.current) return;
    seen.current = last.id;
    if (last.mine) return;
    setFresh(last);
    const el = document.getElementById(messageAnchor(last.id));
    if (!el || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(([e]) => {
      setAway(!e.isIntersecting);
      if (e.isIntersecting) io.disconnect(); // read, or at least passed by
    });
    io.observe(el);
    return () => io.disconnect();
  }, [last]);

  return (
    <>
      <p className="sr-only" role="status" data-testid="new-reply">
        {fresh ? `New reply from ${fresh.author}.` : ""}
      </p>
      {fresh && away && (
        <div className="pointer-events-none sticky bottom-4 z-10 flex justify-center print:hidden">
          <Button
            type="button"
            size="sm"
            icon={<ArrowDown />}
            className="pointer-events-auto rounded-full shadow-md"
            onClick={() => {
              setAway(false);
              document.getElementById(messageAnchor(fresh.id))?.scrollIntoView({ block: "center" });
            }}
          >
            New reply from {fresh.author}
          </Button>
        </div>
      )}
    </>
  );
}

/** The box that scrolls `el`: the app's <main>, or the page itself in the portal. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/**
 * Keeps its children where they are on screen when what is above them grows
 * (`watch` changed), if they are on screen at all. A class for
 * getSnapshotBeforeUpdate: the place just before the change is only known
 * there. The page around it turns the browser's own scroll anchoring off
 * (`[overflow-anchor:none]`), or both would move it.
 */
export class KeepReplyPlace extends Component<{ watch: unknown; children: ReactNode; className?: string }> {
  private box: HTMLDivElement | null = null;

  getSnapshotBeforeUpdate(prev: { watch: unknown }): number | null {
    if (prev.watch === this.props.watch || !this.box) return null;
    const { top, bottom } = this.box.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight ? top : null;
  }

  componentDidUpdate(_prev: unknown, _state: unknown, before: number | null) {
    if (before === null || !this.box) return;
    const moved = this.box.getBoundingClientRect().top - before;
    if (Math.abs(moved) >= 1) scrollerOf(this.box).scrollTop += moved;
  }

  render() {
    return (
      <div ref={(el) => void (this.box = el)} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
