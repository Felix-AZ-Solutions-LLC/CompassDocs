"use client";

// The Links page's cards (1.29.2): a filter over titles, descriptions and
// addresses, and a pin on every card. A pinned link is on the person's own
// dashboard (Quick links, /api/quick-links); the same pins, so a change here
// shows there.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Pin } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { BrokenLinkButton } from "@/components/helpdesk/help/triggers";
import { ListFilter } from "@/components/ListFilter";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { TrackedLink } from "@/components/TrackedLink";
import type { HdRequestType } from "@/lib/helpdesk/types";
import { text, useListParam } from "@/lib/use-list-state";

export interface BoardLink {
  id: number;
  title: string;
  url: string;
  description: string;
  /** Its picture's address; none shows the first letter. */
  image?: string;
}

/** One of the person's dashboard pins, in their order; `linkId` null for a link of their own. */
export interface BoardPin {
  pinId: number;
  linkId: number | null;
}

const send = (path: string, method: string, body?: unknown) =>
  fetch(path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });

/** The words typed, each somewhere in the card: title, description or address. */
export function matchesLink(l: BoardLink, q: string): boolean {
  const hay = `${l.title} ${l.description} ${l.url}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export function LinksBoard({
  sections,
  pins: drawnPins,
  broken,
}: {
  sections: { name: string; links: BoardLink[] }[];
  pins: BoardPin[];
  /** "This link is broken": set when the person may raise a request. */
  broken: { type: HdRequestType | null } | null;
}) {
  const router = useRouter();
  const [q, setQ] = useListParam("q", text());
  const [pins, setPins] = useState(drawnPins);
  const [drawn, setDrawn] = useState(drawnPins);
  if (drawn !== drawnPins) {
    setDrawn(drawnPins);
    setPins(drawnPins);
  }
  const [busy, setBusy] = useState<number | null>(null);

  const total = sections.reduce((n, s) => n + s.links.length, 0);
  const found = sections.map((s) => ({ ...s, links: s.links.filter((l) => matchesLink(l, q)) })).filter((s) => s.links.length > 0);

  async function pinIt(l: BoardLink): Promise<number | null> {
    const res = await send("/api/quick-links", "POST", { linkId: l.id }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; item?: { pinId: number } } | null;
    if (res?.ok && data?.item) return data.item.pinId;
    toast("error", data?.error || `Couldn't pin "${l.title}".`);
    return null;
  }

  async function turn(l: BoardLink) {
    if (busy !== null) return;
    setBusy(l.id);
    const pin = pins.find((p) => p.linkId === l.id);
    if (!pin) {
      const pinId = await pinIt(l);
      if (pinId !== null) {
        setPins((p) => [...p, { pinId, linkId: l.id }]);
        toast("ok", `"${l.title}" is on your dashboard.`);
      }
    } else {
      const order = pins.map((p) => p.pinId);
      const res = await send(`/api/quick-links/${pin.pinId}`, "DELETE").catch(() => null);
      if (!res?.ok) toast("error", `Couldn't unpin "${l.title}".`);
      else {
        setPins((p) => p.filter((x) => x.pinId !== pin.pinId));
        toastUndo(
          `"${l.title}" is off your dashboard.`,
          async () => {
            const back = await pinIt(l);
            if (back === null) return false;
            // Back where it was among the others.
            await send("/api/quick-links/order", "PATCH", { pinIds: order.map((id) => (id === pin.pinId ? back : id)) }).catch(() => null);
            return { ok: true, text: "Back on your dashboard." };
          },
          { fallback: `Couldn't put "${l.title}" back.` }
        );
      }
    }
    setBusy(null);
    router.refresh();
  }

  return (
    <>
      <ListFilter value={q} onChange={setQ} label="Filter links" noun="links" shown={found.reduce((n, s) => n + s.links.length, 0)} total={total} className="mb-5" />
      {found.length === 0 && <SectionEmpty>No links match your filter.</SectionEmpty>}
      {found.map((section) => (
        <section key={section.name} className="mb-8">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{section.name}</h2>
          <div className="card-grid gap-3 [--card-min:16rem]">
            {section.links.map((l) => {
              const pinned = pins.some((p) => p.linkId === l.id);
              return (
                // The pin and the report control sit beside the card's link, never inside it.
                <div key={l.id} className="group/card relative">
                  <TrackedLink
                    linkId={l.id}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex h-full items-start gap-3 rounded-xl border border-slate-200 bg-surface p-4 pr-11 shadow-xs transition hover:border-compass-300 hover:shadow-sm"
                  >
                    <LinkIcon link={l} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-800 group-hover:text-compass-700">
                        <span className="truncate">{l.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-compass-400" aria-hidden />
                      </span>
                      {l.description && <span className="mt-0.5 line-clamp-2 block text-sm text-slate-500">{l.description}</span>}
                    </span>
                  </TrackedLink>
                  {/* Placed by a span: an element with data-tt is position: relative itself (globals.css). */}
                  <span className="absolute right-2 top-2">
                    <button
                      type="button"
                      onClick={() => void turn(l)}
                      aria-pressed={pinned}
                      aria-label={`Pin ${l.title}`}
                      data-tt={pinned ? "Unpin from your dashboard" : "Pin to your dashboard"}
                      className={iconButtonClass("quiet")}
                    >
                      <Pin className={pinned ? "fill-compass-500 text-compass-600" : ""} aria-hidden />
                    </button>
                  </span>
                  {broken && (
                    <span className="absolute bottom-2 right-2">
                      <BrokenLinkButton
                        linkId={l.id}
                        title={l.title}
                        url={l.url}
                        type={broken.type}
                        className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover/card:opacity-100 [@media(hover:none)]:opacity-100"
                      />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

function LinkIcon({ link }: { link: BoardLink }) {
  if (link.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={link.image} alt="" className="h-10 w-10 shrink-0 rounded-lg object-contain bg-white ring-1 ring-slate-100" />;
  }
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-compass-100 text-lg font-bold text-compass-700" aria-hidden>
      {(link.title.trim()[0] || "?").toUpperCase()}
    </span>
  );
}
