"use client";

// The workspace logo (1.29.14, STYLEGUIDE §Settings pages, "A logo"): one
// drop area showing the logo as it looks on light and on dark, with Upload,
// Remove (and its Undo) and what the picture may be. It acts at once, apart
// from the page's Save. A website's icon and a picture elsewhere are other
// ways, folded away.

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Globe, ImageUp, Trash2 } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, TextInput } from "@/components/form";
import { DropVeil } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { LOGO_TYPES, logoProblem } from "@/lib/logo-rules";
import { Brand } from "./Brand";

const URL_ = "/api/admin/branding/logo";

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
  const [busy, setBusy] = useState<"" | "upload" | "remove" | "site">("");
  const [error, setError] = useState("");
  const [site, setSite] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const siteId = useId();

  async function send(what: typeof busy, init: RequestInit, fallback: string): Promise<Record<string, unknown> | null> {
    setBusy(what);
    setError("");
    const res = await fetch(URL_, init).catch(() => null);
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
    const d = await send("upload", { method: "POST", body: fd }, "The upload failed.");
    if (!d) return;
    onStored(String(d.logo_url));
    toast("ok", "The logo is set, for everyone.");
    router.refresh();
  }

  async function remove() {
    const d = await send("remove", { method: "DELETE" }, "Couldn't remove the logo.");
    if (!d) return;
    onStored("");
    const text = "The logo is removed. The compass mark shows instead.";
    if (typeof d.undo !== "string") {
      toast("ok", text);
      router.refresh();
      return;
    }
    router.refresh();
    toastUndo(
      text,
      async () => {
        const res = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo: d.undo }) });
        if (res.ok) onStored(String((await res.clone().json()).logo_url));
        return res;
      },
      { done: "The logo is back.", fallback: "Couldn't put the logo back." }
    );
  }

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
          <input
            ref={input}
            type="file"
            accept={Object.keys(LOGO_TYPES).join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void upload(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<ImageUp />} busy={busy === "upload"} disabled={busy !== ""} onClick={() => input.current?.click()}>
              {value ? "Replace logo…" : "Upload logo…"}
            </Button>
            {value && (
              <Button variant="ghost" size="sm" icon={<Trash2 />} className="hover-danger" busy={busy === "remove"} disabled={busy !== ""} onClick={() => void remove()}>
                Remove logo
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">Or drop or paste a picture here. PNG, JPEG, GIF, WebP or ICO, up to 1 MB. Square, 128 pixels or more, looks best.</p>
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
