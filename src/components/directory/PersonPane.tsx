"use client";

// The person beside the Directory's list, or over it on a phone (1.29.12). What the list's row knows is there at
// once; the rest comes from /api/directory/[id]/profile, which gives each viewer what /directory/[id] would.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, FileText, X } from "lucide-react";
import type { DirectoryField, DirectoryPerson } from "@/lib/directory";
import { displayValue } from "@/lib/directory-display";
import type { ProfileData, ProfileDocuments } from "@/lib/directory-profile-shared";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { Modal } from "@/components/Modal";
import { ProfileView } from "./ProfileView";

type Loaded = { id: number; profile: ProfileData; documents: ProfileDocuments };

/** What the row already says, in the profile's shape. */
function fromRow(p: DirectoryPerson, fields: DirectoryField[]): ProfileData {
  const office = fields.find((f) => f.key === "office");
  return {
    id: p.id, name: p.name, title: p.title, department: p.department, photo: p.photo, photoLarge: false,
    email: p.email, phone: p.phone, mobile: p.mobile, office: office ? displayValue(office, p.office) : p.office,
    microsoft: p.source === "graph", presence: false, people: [], details: [], qr: "", correctable: [], waiting: [],
  };
}

export function PersonPane({
  id,
  row,
  fields,
  wide,
  onClose,
  onChanged,
  className = "",
}: {
  id: number;
  /** Their row, when the list has them. */
  row?: DirectoryPerson;
  fields: DirectoryField[];
  /** Beside the list, or over it. null while the browser hasn't said. */
  wide: boolean | null;
  onClose: () => void;
  /** An editor changed something: the list is out of date too. */
  onChanged: () => void;
  className?: string;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<{ id: number; gone: boolean } | null>(null);
  const [again, setAgain] = useState(0);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    const stop = new AbortController();
    setFailed(null);
    fetch(`/api/directory/${id}/profile`, { signal: stop.signal })
      .then(async (res) => {
        if (stop.signal.aborted) return;
        if (!res.ok) return setFailed({ id, gone: res.status === 404 });
        const body = (await res.json()) as Omit<Loaded, "id">;
        if (!stop.signal.aborted) setLoaded({ id, ...body });
      })
      .catch(() => { if (!stop.signal.aborted) setFailed({ id, gone: false }); });
    return () => stop.abort();
  }, [id, again]);
  useEffect(() => { box.current?.scrollTo?.(0, 0); }, [id]);

  const here = loaded?.id === id ? loaded : null;
  const trouble = failed?.id === id ? failed : null;
  const profile = here?.profile ?? (row && !trouble?.gone ? fromRow(row, fields) : null);
  const name = profile?.name ?? "Person";

  const bar = (
    <div className="mb-3 flex items-center justify-between gap-2">
      {wide === false ? (
        <button type="button" data-autofocus onClick={onClose} className="inline-flex min-h-9 items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Directory
        </button>
      ) : (
        <Link href={`/directory/${id}`} data-open-page="" className="inline-flex items-center gap-1.5 text-xs font-medium text-compass-600 hover:underline">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open the full page
        </Link>
      )}
      {wide !== false && (
        <button type="button" onClick={onClose} aria-label={`Close ${name}`} data-tt="Close" className={iconButtonClass("quiet", "sm")}>
          <X aria-hidden />
        </button>
      )}
    </div>
  );

  const body = (
    <>
      {bar}
      {profile && (
        <ProfileView
          key={id}
          profile={profile}
          pane
          partial={!here}
          onChanged={() => { setAgain((n) => n + 1); onChanged(); }}
        />
      )}
      {trouble && (
        <div role="alert" className="mt-4 text-sm text-slate-600">
          {trouble.gone ? "This person isn't in the directory." : "Couldn't load the rest of the profile."}{" "}
          {!trouble.gone && (
            <button type="button" onClick={() => setAgain((n) => n + 1)} className="font-medium text-compass-600 hover:underline">Try again</button>
          )}
        </div>
      )}
      {!here && !trouble && <p role="status" className="mt-4 text-sm text-slate-500">Loading…</p>}
      {here && here.documents.total > 0 && (
        <section className="mt-5 border-t border-slate-100 pt-3">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Documents by {here.profile.name.split(" ")[0]} <span className="font-normal">({here.documents.total})</span>
          </h3>
          <ul className="text-sm">
            {here.documents.first.map((d) => (
              <li key={d.id}>
                <Link href={`/doc/${d.id}`} className="flex items-start gap-2 rounded-md py-1 text-slate-700 hover:text-compass-700">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden /> <span className="min-w-0 wrap-anywhere">{d.title}</span>
                </Link>
              </li>
            ))}
          </ul>
          {here.documents.total > here.documents.first.length && (
            <Link href={`/directory/${id}`} data-open-page="" className="text-xs font-medium text-compass-600 hover:underline">All {here.documents.total} documents</Link>
          )}
        </section>
      )}
      {here && wide === false && (
        <Link href={`/directory/${id}`} data-open-page="" className={buttonClass("secondary", "md", "mt-5")}>Open the full page</Link>
      )}
    </>
  );

  if (wide === false) {
    return (
      <Modal open onClose={onClose} label={name} layout="fill" scrim="bg-surface">
        <div className="h-full w-full overflow-y-auto bg-surface p-4">{body}</div>
      </Modal>
    );
  }
  return (
    <aside
      ref={box}
      data-person-pane=""
      tabIndex={-1}
      aria-label={name}
      className={`hidden rounded-xl border border-slate-200 bg-surface p-4 shadow-xs outline-none lg:sticky lg:top-6 lg:block lg:max-h-[calc(var(--pane-h,100vh)-3rem)] lg:self-start lg:overflow-y-auto print:hidden ${className}`}
    >
      {body}
    </aside>
  );
}

/** The List view's right side with nobody open. */
export function NobodyOpen({ children }: { children?: React.ReactNode }) {
  return (
    <div className="hidden space-y-3 lg:block">
      {children}
      <SectionEmpty className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">Choose someone to see their profile here.</SectionEmpty>
    </div>
  );
}
