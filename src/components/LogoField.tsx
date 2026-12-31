"use client";

// The workspace logo (1.29.14, STYLEGUIDE §Settings pages, "A logo"): one
// drop area showing the logo as it looks on light and on dark, with Upload,
// Remove (and its Undo) and what the picture may be. It acts at once, apart
// from the page's Save. A website's icon and a picture elsewhere are other
// ways, folded away. The full word logo (1.33.0) is a second, smaller area
// with the same rules; how both look in the bar is LogoLookPicker's.

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Globe, ImageUp, Trash2 } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, TextInput } from "@/components/form";
import { DropVeil } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { LOGO_TYPES, logoProblem } from "@/lib/logo-rules";
import { behindLogo, canBeSeen, type LogoLook } from "@/lib/logo-look";
import { Brand } from "./Brand";
import { readPixels } from "./logo-pixels";

const URL_ = "/api/admin/branding/logo";

type Busy = "" | "upload" | "remove" | "site";

/** One stored picture: send it, remove it, and Undo. It acts at once and says so. */
function useLogoFile({
  url,
  onStored,
  said,
  extra,
}: {
  url: string;
  /** The server's answer: the picture's address, and for the word logo the look now in use. */
  onStored: (logoUrl: string, look?: LogoLook) => void;
  said: { set: string; removed: string; back: string };
  /** Fields sent beside the file. */
  extra?: (file: File) => Promise<Record<string, string>>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Busy>("");
  const [error, setError] = useState("");

  async function send(what: Busy, init: RequestInit, fallback: string): Promise<Record<string, unknown> | null> {
    setBusy(what);
    setError("");
    const res = await fetch(url, init).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy("");
    if (res?.ok) return data;
    setError(data?.error || fallback);
    return null;
  }

  async function upload(files: File[]) {
    if (busy || !files.length) return;
    const problem = files.length > 1 ? "Drop one picture." : logoProblem(files[0]);
    if (problem) return setError(problem);
    const fd = new FormData();
    fd.append("file", files[0]);
    setBusy("upload");
    for (const [k, v] of Object.entries((await extra?.(files[0])) ?? {})) fd.append(k, v);
    const d = await send("upload", { method: "POST", body: fd }, "The upload failed.");
    if (!d) return;
    onStored(String(d.logo_url), d.logo_look as LogoLook | undefined);
    toast("ok", said.set);
    router.refresh();
  }

  async function remove() {
    const d = await send("remove", { method: "DELETE" }, "Couldn't remove the logo.");
    if (!d) return;
    onStored("");
    router.refresh();
    if (typeof d.undo !== "string") return void toast("ok", said.removed);
    toastUndo(
      said.removed,
      async () => {
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo: d.undo }) });
        if (res.ok) onStored(String((await res.clone().json()).logo_url));
        return res;
      },
      { done: said.back, fallback: "Couldn't put the logo back." }
    );
  }

  return { busy, error, setError, send, upload, remove };
}

/** Upload or Replace, Remove when there is one, and what the picture may be. */
function LogoButtons({ what, has, busy, onFiles, onRemove, children }: { what: string; has: boolean; busy: Busy; onFiles: (files: File[]) => void; onRemove: () => void; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={Object.keys(LOGO_TYPES).join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={<ImageUp />} busy={busy === "upload"} disabled={busy !== ""} onClick={() => input.current?.click()}>
          {has ? `Replace ${what}…` : `Upload ${what}…`}
        </Button>
        {has && (
          <Button variant="ghost" size="sm" icon={<Trash2 />} className="hover-danger" busy={busy === "remove"} disabled={busy !== ""} onClick={onRemove}>
            Remove {what}
          </Button>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">{children}</p>
    </>
  );
}

/**
 * The full word logo (1.33.0). Uploading one shows it in the bar at once:
 * by itself when it can be made out on the bar's color, else on a white box.
 */
export function WordLogoField({ value, accent, onStored }: { value: string; accent: string; onStored: (url: string, look?: LogoLook) => void }) {
  const { busy, error, setError, upload, remove } = useLogoFile({
    url: `${URL_}?which=word`,
    onStored,
    said: { set: "The word logo is in the bar, for everyone.", removed: "The word logo is removed. The company name shows instead.", back: "The word logo is back." },
    extra: async (file) => {
      const address = URL.createObjectURL(file);
      const px = await readPixels(address);
      URL.revokeObjectURL(address);
      return { look: px && !canBeSeen(px, behindLogo("word", accent)) ? "wordbox" : "word" };
    },
  });
  const intake = useFileIntake({ onFiles: (f) => void upload(f), onFolders: () => setError("Drop one picture, not a folder."), disabled: busy !== "" });
  return (
    <div>
      <h4 className="mb-1 text-xs font-medium text-slate-500">Word logo (optional)</h4>
      <div className="relative rounded-xl border border-dashed border-slate-300 p-3" data-testid="word-logo-drop" {...intake.zone}>
        <DropVeil over={intake.over} label="Drop to use as the word logo" />
        <LogoButtons what="word logo" has={!!value} busy={busy} onFiles={(f) => void upload(f)} onRemove={() => void remove()}>
          Your full logo with its lettering, shown in the bar in place of the company name. A wide PNG with a clear background, 80 pixels high or more, up to 1 MB.
        </LogoButtons>
      </div>
      <FormError>{error}</FormError>
    </div>
  );
}

export function LogoField({
  name,
  value,
  onStored,
  onType,
}: {
  name: string;
  /** logo_url: "" is the compass mark. */
  value: string;
  /** The server has it already: the page follows, with nothing to save. */
  onStored: (url: string) => void;
  /** The address typed by hand: saved with the page. */
  onType: (url: string) => void;
}) {
  const router = useRouter();
  const [site, setSite] = useState("");
  const siteId = useId();

  const { busy, error, setError, send, upload, remove } = useLogoFile({
    url: URL_,
    onStored: (url) => onStored(url),
    said: { set: "The logo is set, for everyone.", removed: "The logo is removed. The compass mark shows instead.", back: "The logo is back." },
  });

  async function fromSite() {
    if (!site.trim() || busy) return;
    const d = await send("site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ site_url: site }) }, "Couldn't fetch an icon.");
    if (!d) return;
    onStored(String(d.logo_url));
    toast("ok", "The website's icon is the logo now.");
    router.refresh();
  }

  const intake = useFileIntake({ onFiles: (f) => void upload(f), onFolders: () => setError("Drop one picture, not a folder."), disabled: busy !== "" });
  const shown = name.trim() || "CompassDocs";

  return (
    <div>
      <h4 className="mb-1 text-xs font-medium text-slate-500">Logo</h4>
      <div className="relative flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-dashed border-slate-300 p-3" data-testid="logo-drop" {...intake.zone}>
        <DropVeil over={intake.over} label="Drop to use as the logo" />
        <div className="grid min-w-0 flex-1 basis-64 grid-cols-2 gap-2">
          {(["light", "dark"] as const).map((on) => (
            <figure key={on} className="min-w-0">
              <div className={`logo-on-${on} flex h-16 items-center rounded-lg border border-slate-200 px-3`}>
                <Brand name={shown} logoUrl={value || undefined} inheritInk />
              </div>
              <figcaption className="mt-1 text-xs text-slate-500">On {on}</figcaption>
            </figure>
          ))}
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <LogoButtons what="logo" has={!!value} busy={busy} onFiles={(f) => void upload(f)} onRemove={() => void remove()}>
            Or drop or paste a picture here. PNG, JPEG, GIF, WebP or ICO, up to 1 MB. Square, 128 pixels or more, looks best.
          </LogoButtons>
        </div>
      </div>
      <FormError>{error}</FormError>
      <details className="group mt-2">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-slate-600 hover:text-slate-900 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          Use a website&apos;s icon, or a picture&apos;s address
        </summary>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={siteId} className="mb-1 block text-xs font-medium text-slate-500">
              Your website
            </label>
            <div className="flex gap-2">
              <TextInput
                id={siteId}
                aria-describedby={`${siteId}-help`}
                value={site}
                onChange={(e) => setSite(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  void fromSite();
                }}
                placeholder="yourcompany.com"
              />
              <Button variant="secondary" icon={<Globe />} busy={busy === "site"} disabled={busy !== "" || !site.trim()} onClick={() => void fromSite()}>
                Fetch icon
              </Button>
            </div>
            <p id={`${siteId}-help`} className="mt-1 text-xs text-slate-500">
              Its icon becomes the logo, at once.
            </p>
          </div>
          <Field label="Logo URL" help="A picture kept elsewhere. Used once you save.">
            <TextInput value={value} onChange={(e) => onType(e.target.value)} placeholder="https://…/logo.png" />
          </Field>
        </div>
      </details>
    </div>
  );
}
