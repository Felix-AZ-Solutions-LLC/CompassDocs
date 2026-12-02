"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/Button";
import { useRouter } from "next/navigation";
import { Brand } from "./Brand";
import {
  DATE_FORMATS,
  DATE_FORMAT_LABEL,
  SESSION_TIMEOUT_MIN,
  SESSION_TIMEOUT_MAX,
  TRASH_RETENTION_MIN,
  TRASH_RETENTION_MAX,
  ATTACHMENT_MB_MIN,
  ATTACHMENT_MB_MAX,
} from "@/lib/settings";
import type { AppSettings } from "@/lib/settings";
import { toast } from "@/components/Toasts";
import { Field, TextInput, Select, Textarea, Toggle, rangeError } from "@/components/form";
import { SaveRow } from "@/components/SaveRow";
import { SettingsLink } from "@/components/SettingsLink";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { contrastRatio, solidAccent } from "@/lib/theme";
import { DarkStylePicker } from "@/components/DarkStylePicker";
import { DARK_STYLES, DARK_STYLE_DESCRIPTION, DARK_STYLE_LABEL } from "@/lib/dark-style";
import { browserZone } from "@/lib/zone";

// IANA zones the runtime knows about, with a couple of common ones pinned first.
function timeZones(): string[] {
  const all =
    typeof (Intl as any).supportedValuesOf === "function"
      ? ((Intl as any).supportedValuesOf("timeZone") as string[])
      : ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London"];
  return all.includes("UTC") ? all : ["UTC", ...all];
}

export type WorkspaceScope = "branding" | "content";

/** The settings each page owns; a save sends only its own keys, so the
 *  other page's fields are never reset by a stale copy. */
const SCOPE_KEYS: Record<WorkspaceScope, (keyof AppSettings)[]> = {
  branding: ["company_name", "logo_url", "accent_color", "dark_style", "timezone", "date_format", "time_format"],
  content: [
    "trash_retention_days",
    "max_attachment_mb",
    "max_video_mb",
    "nested_pages_enabled",
    "backlinks_enabled",
    "comments_enabled",
    "comments_blocked_words",
    "session_timeout_minutes",
  ],
};

export function WorkspaceSettings({ initial, scope }: { initial: AppSettings; scope: WorkspaceScope }) {
  const router = useRouter();
  const [s, setS] = useState<AppSettings>(initial);
  // This browser's zone, for the one-click "Use …" under Timezone. Read after hydration.
  const [here, setHere] = useState("");
  useEffect(() => setHere(browserZone()), []);
  const [saving, setSaving] = useState(false);
  const [siteUrl, setSiteUrl] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoMsg, setLogoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(s));
  useLeaveGuard(dirty, hasUnsavedChanges);

  /** User edits only — the logo actions below persist on their own. */
  function set<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    markDirty();
    setS((prev) => ({ ...prev, [key]: value }));
  }

  // Logo fetch/upload/remove apply immediately (they store a file server-side),
  // unlike the text fields which wait for "Save changes".
  async function fetchSiteIcon() {
    if (!siteUrl.trim()) return;
    setLogoBusy(true);
    setLogoMsg(null);
    const res = await fetch("/api/admin/branding/logo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site_url: siteUrl }),
    });
    const data = await res.json().catch(() => ({}));
    setLogoBusy(false);
    if (res.ok) {
      setS((prev) => ({ ...prev, logo_url: data.logo_url }));
      setLogoMsg({ ok: true, text: "Icon fetched and set as your logo." });
      router.refresh();
    } else {
      setLogoMsg({ ok: false, text: data?.error || "Could not fetch an icon." });
    }
  }

  async function uploadLogo(file: File | undefined | null) {
    if (!file) return;
    setLogoBusy(true);
    setLogoMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/admin/branding/logo", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    setLogoBusy(false);
    if (res.ok) {
      setS((prev) => ({ ...prev, logo_url: data.logo_url }));
      setLogoMsg({ ok: true, text: "Logo uploaded." });
      router.refresh();
    } else {
      setLogoMsg({ ok: false, text: data?.error || "The upload failed." });
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    setLogoMsg(null);
    const res = await fetch("/api/admin/branding/logo", { method: "DELETE" });
    setLogoBusy(false);
    if (res.ok) {
      setS((prev) => ({ ...prev, logo_url: "" }));
      setLogoMsg({ ok: true, text: "Logo removed — back to the compass mark." });
      router.refresh();
    }
  }

  // Bounded numbers validate inline (STYLEGUIDE §Forms): the server used to
  // clamp 5000 days to 3650 and the toast still said "saved".
  const errors = {
    trash_retention_days: rangeError(s.trash_retention_days, TRASH_RETENTION_MIN, TRASH_RETENTION_MAX),
    max_attachment_mb: rangeError(s.max_attachment_mb, ATTACHMENT_MB_MIN, ATTACHMENT_MB_MAX),
    max_video_mb: rangeError(s.max_video_mb, 1, 2048),
    session_timeout_minutes: rangeError(s.session_timeout_minutes, SESSION_TIMEOUT_MIN, SESSION_TIMEOUT_MAX),
  };
  const invalid = Object.values(errors).some(Boolean);

  async function save() {
    if (invalid) {
      toast("error", "Fix the highlighted fields first.");
      return;
    }
    setSaving(true);
    const payload = Object.fromEntries(SCOPE_KEYS[scope].map((k) => [k, s[k]]));
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast("error", data?.error || "Could not save settings.");
      return;
    }
    const data = await res.json().catch(() => ({}));
    markClean();
    if (data?.settings) setS(data.settings);
    toast("ok", "Workspace settings saved.");
    router.refresh();
  }

  const zones = timeZones();

  return (
    <div className="space-y-6">
      {scope === "branding" && (
        <>
      {/* Branding */}
      <div id="branding" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-3 font-semibold text-slate-900">Branding</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company name">
            <TextInput
              value={s.company_name}
              onChange={(e) => set("company_name", e.target.value)}
              placeholder="CompassDocs"
              maxLength={80}
            />
          </Field>
          <Field
            label={
              <>
                Logo URL <span className="text-slate-500">(optional — or use the options below)</span>
              </>
            }
          >
            <TextInput
              value={s.logo_url}
              onChange={(e) => set("logo_url", e.target.value)}
              placeholder="https://…/logo.png or leave blank for the compass mark"
            />
          </Field>
        </div>

        {/* Logo from a website or an upload — these apply immediately. */}
        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-3 sm:grid-cols-2">
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500">
              Use a website&apos;s icon
            </span>
            <p className="mb-2 text-xs text-slate-500">
              Enter your company site — we&apos;ll fetch its favicon and use it as the logo.
            </p>
            <div className="flex gap-2">
              <TextInput
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchSiteIcon()}
                placeholder="yourcompany.com"
              />
              <button
                type="button"
                onClick={fetchSiteIcon}
                disabled={logoBusy || !siteUrl.trim()}
                className={buttonClass("secondary")}
              >
                {logoBusy ? "Working…" : "Fetch icon"}
              </button>
            </div>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500">Upload a logo</span>
            <p className="mb-2 text-xs text-slate-500">
              PNG, JPEG, GIF, WebP, or ICO up to 1 MB. Square images look best.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/x-icon,image/vnd.microsoft.icon"
                disabled={logoBusy}
                onChange={(e) => {
                  uploadLogo(e.target.files?.[0]);
                  e.target.value = "";
                }}
                className="text-xs"
              />
              {s.logo_url && (
                <button
                  type="button"
                  onClick={removeLogo}
                  disabled={logoBusy}
                  className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-600 hover-danger disabled:opacity-50"
                >
                  Remove logo
                </button>
              )}
            </div>
          </div>
        </div>
        {logoMsg && (
          <p className={`mt-2 text-xs ${logoMsg.ok ? "text-emerald-600" : "text-red-600"}`}>
            {logoMsg.text}
          </p>
        )}
        <div className="mt-4 border-t border-slate-100 pt-3">
          <span className="mb-1 block text-xs font-medium text-slate-500">Accent color</span>
          <p className="mb-2 text-xs text-slate-500">
            Re-tints buttons, links, highlights, and tinted surfaces across the whole app —
            light and dark theme, login page, and the public site.
          </p>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Accent color">
            {[
              ["#2e75bd", "Compass blue (default)"],
              ["#4f46e5", "Indigo"],
              ["#7c3aed", "Violet"],
              // Teal, Emerald and Amber are the 700 steps: the 600s put white
              // text at 3.2–3.8:1 on a primary button, below AA.
              ["#0f766e", "Teal"],
              ["#047857", "Emerald"],
              ["#b45309", "Amber"],
              ["#dc2626", "Red"],
              ["#db2777", "Pink"],
              ["#475569", "Graphite"],
            ].map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                data-tt={label}
                aria-label={label}
                aria-pressed={s.accent_color === hex}
                onClick={() => set("accent_color", hex)}
                className={`h-7 w-7 rounded-full border-2 transition ${
                  s.accent_color === hex ? "scale-110 border-slate-700" : "border-transparent hover:scale-105"
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <input
              type="color"
              value={s.accent_color}
              onChange={(e) => set("accent_color", e.target.value)}
              className="h-8 w-12 cursor-pointer rounded-md border border-slate-200"
              aria-label="Custom accent color"
            />
            <code className="text-xs text-slate-500">{s.accent_color}</code>
            <AccentContrast hex={s.accent_color} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Buttons, links and focus rings use a shade that keeps white text readable (4.5:1); a
            light accent is darkened for those, while tinted surfaces keep the color you chose.
          </p>
          <p className="mt-1 text-xs text-slate-500">Applies everywhere after saving (pages refresh with the new color).</p>
        </div>
        <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-3">
          <span className="text-xs font-medium text-slate-500">Preview</span>
          <Brand name={s.company_name || "CompassDocs"} logoUrl={s.logo_url || undefined} />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          The sign-in page has its own artwork and text:{" "}
          <SettingsLink href="/admin/workspace/sign-in">Sign-in page</SettingsLink>.
        </p>
      </div>

      {/* Default dark style (1.20.35, lib/dark-style) */}
      <div id="dark-style" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Default dark style</h3>
        <p id="workspace-dark-style-help" className="mb-3 text-xs text-slate-500">
          How dark mode looks for everyone who hasn&apos;t chosen their own style under Account → Preferences.
          The customer portal, the Help Center and the sign-in pages always use it. Light mode and the accent
          color don&apos;t change.
        </p>
        <DarkStylePicker
          label="Default dark style"
          name="workspace-dark-style"
          value={s.dark_style}
          onChange={(v) => set("dark_style", v)}
          options={DARK_STYLES.map((d) => ({ value: d, label: DARK_STYLE_LABEL[d], description: DARK_STYLE_DESCRIPTION[d], swatch: d }))}
          describedBy="workspace-dark-style-help"
        />
      </div>

      {/* Localization */}
      <div id="date-time" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-3 font-semibold text-slate-900">Date &amp; time</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <Field
              label="Timezone"
              help="Business hours, due dates and scheduled sends. People see times in their own browser's zone unless they choose another in Preferences."
            >
              <Select value={s.timezone} onChange={(e) => set("timezone", e.target.value)}>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </Select>
            </Field>
            {here && here !== s.timezone && (
              <button type="button" onClick={() => set("timezone", here)} className={buttonClass("ghost", "sm", "mt-1 print:hidden")}>
                Use {here.replaceAll("_", " ")}
              </button>
            )}
          </div>
          <div className="sm:col-span-1">
            <Field label="Date format">
              <Select
                value={s.date_format}
                onChange={(e) => set("date_format", e.target.value as AppSettings["date_format"])}
              >
                {DATE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {DATE_FORMAT_LABEL[f]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="sm:col-span-1">
            <Field label="Time format">
              <Select
                value={s.time_format}
                onChange={(e) => set("time_format", e.target.value as AppSettings["time_format"])}
              >
                <option value="24h">24-hour (14:05)</option>
                <option value="12h">12-hour (2:05 PM)</option>
              </Select>
            </Field>
          </div>
        </div>
      </div>

        </>
      )}
      {scope === "content" && (
        <>
      {/* Trash retention */}
      <div id="trash" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Trash retention</h3>
        <p className="mb-3 text-sm text-slate-500">
          Days to keep deleted documents in the Trash before they&rsquo;re permanently
          removed. Set to 0 to keep them until deleted by hand.
        </p>
        <div>
          <Field
            size="xs"
            error={errors.trash_retention_days}
            label={
              <>
                Days ({TRASH_RETENTION_MIN}–{TRASH_RETENTION_MAX})
              </>
            }
          >
            <TextInput
              type="number"
              min={TRASH_RETENTION_MIN}
              max={TRASH_RETENTION_MAX}
              value={s.trash_retention_days}
              onChange={(e) => set("trash_retention_days", Number(e.target.value))}
            />
          </Field>
        </div>
      </div>

      {/* Attachments */}
      <div id="attachments" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Attachments</h3>
        <p className="mb-3 text-sm text-slate-500">
          Maximum size for a single file attached to a document.
        </p>
        <div className="flex flex-wrap gap-4">
          <div>
            <Field
              size="sm"
              error={errors.max_attachment_mb}
              label={
                <>
                  Max size in MB ({ATTACHMENT_MB_MIN}–{ATTACHMENT_MB_MAX})
                </>
              }
            >
              <TextInput
                type="number"
                min={ATTACHMENT_MB_MIN}
                max={ATTACHMENT_MB_MAX}
                value={s.max_attachment_mb}
                onChange={(e) => set("max_attachment_mb", Number(e.target.value))}
              />
            </Field>
          </div>
          <div>
            <Field label="Max video size in MB (1–2048)" size="sm" error={errors.max_video_mb}>
              <TextInput
                type="number"
                min={1}
                max={2048}
                value={s.max_video_mb}
                onChange={(e) => set("max_video_mb", Number(e.target.value))}
              />
            </Field>
          </div>
        </div>
      </div>

      {/* Document organization */}
      <div id="organization" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Document organization</h3>
        <p className="mb-3 text-sm text-slate-500">
          Optional structure features, off by default. Turning them off later
          hides the UI but deletes nothing.
        </p>
        <div className="space-y-3">
          <Toggle
            label="Nested pages"
            help="Documents can have sub-pages (up to 3 levels): a sub-pages panel on each document, tree views on space pages and in the sidebar, and a parent selector in the editor."
            checked={s.nested_pages_enabled}
            onChange={(next) => set("nested_pages_enabled", next)}
          />
          <Toggle
            label={<>Backlinks &amp; link autocomplete</>}
            help={
              <>
                Type <code className="rounded-sm bg-slate-100 px-1">[[</code> in the
                editor to search and link documents inline, and every document
                shows a &ldquo;Linked from&rdquo; panel listing the documents that
                link to it. Existing content is indexed when you turn this on.
              </>
            }
            checked={s.backlinks_enabled}
            onChange={(next) => set("backlinks_enabled", next)}
          />
        </div>
      </div>

      {/* Comments */}
      <div id="comments" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Comments</h3>
        <p className="mb-3 text-sm text-slate-500">
          Discussion threads under every document, with @mentions that notify
          people by email and on their dashboard. Turning comments off hides
          all existing comments immediately (nothing is deleted).
        </p>
        <Toggle
          label="Allow comments on documents"
          checked={s.comments_enabled}
          onChange={(next) => set("comments_enabled", next)}
        />
        <div className="mt-4">
          <Field
            label="Restricted words (comments containing these are rejected — one per
            line or comma-separated, case-insensitive)"
          >
            <Textarea
              value={s.comments_blocked_words}
              onChange={(e) => set("comments_blocked_words", e.target.value)}
              rows={3}
              placeholder={"confidential\nproject blue"}
            />
          </Field>
        </div>
      </div>

      {/* Outlook add-in */}
      <div id="outlook" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Outlook add-in</h3>
        <p className="mb-3 text-sm text-slate-500">
          Give your team CompassDocs in the Outlook ribbon: search, AI answers,
          and one-click &ldquo;insert document link&rdquo; while writing email.
          Download the manifest (it&rsquo;s generated for this workspace&rsquo;s
          address) and deploy it in the Microsoft 365 admin center under
          <span className="font-medium"> Integrated apps → Upload custom app</span>,
          or individually via Outlook&rsquo;s <span className="font-medium">Get
          add-ins → My add-ins → Add a custom add-in</span>.
        </p>
        <a
          href="/api/addin/manifest"
          className={buttonClass("secondary", "md", "inline-block")}
        >
          Download Outlook manifest
        </a>
        <p className="mt-2 text-xs text-slate-500">
          Requires this workspace to be served over HTTPS.{" "}
          <a
            href="https://docs.compassdocs.io/guides/outlook-addin/"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Setup guide
          </a>
        </p>
      </div>

      {/* Security */}
      <div id="session" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h3 className="mb-1 font-semibold text-slate-900">Session timeout</h3>
        <p className="mb-3 text-sm text-slate-500">
          Signed-in users are logged out after this many minutes of inactivity.
        </p>
        <div>
          <Field
            size="xs"
            error={errors.session_timeout_minutes}
            label={
              <>
                Minutes ({SESSION_TIMEOUT_MIN}–{SESSION_TIMEOUT_MAX})
              </>
            }
          >
            <TextInput
              type="number"
              min={SESSION_TIMEOUT_MIN}
              max={SESSION_TIMEOUT_MAX}
              value={s.session_timeout_minutes}
              onChange={(e) => set("session_timeout_minutes", Number(e.target.value))}
            />
          </Field>
        </div>
      </div>

        </>
      )}
      <SaveRow dirty={dirty} busy={saving} onSave={save} disabled={invalid} />
    </div>
  );
}

/** Live AA check beside the accent picker: the ratio of white text on the
 * solid step, and what the step becomes when the chosen colour is too light.
 * Never silently rewrites what the admin typed — it says what will happen. */
function AccentContrast({ hex }: { hex: string }) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const solid = solidAccent(hex);
  const ratio = contrastRatio(solid, "#ffffff");
  const text = `${ratio.toFixed(1)}:1`;
  if (solid.toLowerCase() === hex.toLowerCase()) {
    return (
      <span className="text-xs text-slate-500" data-tt="White text on this accent meets WCAG AA">
        {text} AA
      </span>
    );
  }
  return (
    <span className="text-xs ink-warn" data-tt="White text on this accent would fall below 4.5:1">
      {contrastRatio(hex, "#ffffff").toFixed(1)}:1 → buttons use {solid} ({text})
    </span>
  );
}

