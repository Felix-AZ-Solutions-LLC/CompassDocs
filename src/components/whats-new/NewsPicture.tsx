// The small drawings beside a lead item (STYLEGUIDE §What's new): the part
// of the app the item is about, redrawn in a few lines with the app's own
// tokens, so they follow the accent and every dark style. Decorative: the
// words beside them say it all, so they are hidden from screen readers.
// The people, assets and tickets are made up.
//
// A new drawing is a new name here, in lib/whats-new/format.mjs PICTURES
// and on the website, which draws its own.

import type { ReactNode } from "react";
import type { Picture } from "@/lib/whats-new/select";

const PANEL = "rounded-lg border border-slate-200 bg-surface";

function Request() {
  const cells = ["LT-0412", "104", "2021", "LT-0418", "110", "2021"];
  return (
    <div className="space-y-2.5">
      <div className={`${PANEL} px-4 py-3.5`}>
        <p className="text-xs text-slate-500">
          <b className="font-semibold text-slate-900">You</b> by email
        </p>
        <p className="mt-1.5 text-sm text-slate-700">Three laptops need replacing:</p>
        <div className="mt-2 grid grid-cols-[2fr_1fr_1fr] border border-slate-300 text-xs text-slate-700">
          {["Asset", "Room", "Year"].map((h) => (
            <b key={h} className="bg-slate-100 px-2 py-1 font-semibold">
              {h}
            </b>
          ))}
          {cells.map((c, i) => (
            <span key={i} className="px-2 py-1">
              {c}
            </span>
          ))}
        </div>
      </div>
      <div className={`${PANEL} px-4 py-3.5`}>
        <p className="text-xs text-slate-500">
          <b className="font-semibold text-slate-900">Sam Lee</b> replied
        </p>
        <p className="mt-1.5 text-sm text-slate-700">
          They&apos;re ordered. <b className="font-semibold text-slate-900">Please back up your files by Thursday.</b>
        </p>
      </div>
    </div>
  );
}

function Group({ label, count, accent = false }: { label: string; count: number; accent?: boolean }) {
  return (
    <p className={`flex items-center gap-2 px-1 text-xs font-semibold ${accent ? "text-compass-700" : "text-slate-700"}`}>
      <span>{label}</span>
      <span className="font-normal text-slate-500">{count}</span>
    </p>
  );
}

function Ticket({ subject, who, line, when }: { subject: string; who: string; line?: string; when: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-surface px-3 py-2.5 shadow-xs">
      <div className="flex items-baseline gap-2.5">
        <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{subject}</p>
        <p className="whitespace-nowrap text-xs text-slate-500">{when}</p>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">{who}</p>
      {line && <p className="mt-2 rounded-lg bg-compass-50 px-2.5 py-1.5 text-xs text-slate-700">{line}</p>}
    </div>
  );
}

function Queue() {
  return (
    <div className="space-y-2.5">
      <Group label="Needs a reply" count={2} accent />
      <Ticket subject="VPN drops every ten minutes" who="Priya Shah" line="It happened again just now, right after I reconnected." when="Waiting 2h" />
      <Ticket subject="Second monitor for the front desk" who="Marcus Bell" line="Either size works. Friday would be great." when="Waiting 40m" />
      <Group label="Calendar events" count={1} />
      <Ticket subject="Board meeting setup" who="Conference room, ready by 8:00 AM" when="Jan 12" />
    </div>
  );
}

function Size() {
  return (
    <div className={`${PANEL} p-4`}>
      <p className="text-sm font-bold text-slate-900">Attachments</p>
      <p className="mt-3 text-sm font-semibold text-slate-700">Largest file</p>
      <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-700">
        <span className="w-22 rounded-lg border border-slate-400 px-3 py-2 text-slate-900">50</span> MB
      </p>
      <p className="mt-2 text-xs text-slate-500">From 1 to 500 MB, for uploads and for files that arrive by email.</p>
    </div>
  );
}

const DRAWING: Record<Picture, () => ReactNode> = { request: Request, queue: Queue, size: Size };

export function NewsPicture({ name }: { name: Picture }) {
  const Drawing = DRAWING[name];
  return (
    <div aria-hidden data-testid="whats-new-picture" className="min-w-0 rounded-xl bg-compass-50 p-4 sm:p-5 print:hidden">
      <Drawing />
    </div>
  );
}
