"use client";

// Microsoft 365 (Entra) directory sync: the app registration, the junk
// filters, and the sync itself with its brake. One page of the directory
// settings, alongside the Google panel.

import { useState } from "react";
import { SaveRow } from "@/components/SaveRow";
import { SettingsLink } from "@/components/SettingsLink";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { confirmDialog } from "@/components/Dialog";
import { EnterpriseBadge } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { useRouter } from "next/navigation";
import { MsDeviceSetup } from "@/components/MsDeviceSetup";
import { Field, TextInput, Toggle } from "@/components/form";
import { toast } from "@/components/Toasts";
import type { SyncReport } from "@/lib/directory";
import { useFormatDate } from "@/components/SettingsProvider";
import { SyncPreview, type SyncPreviewData } from "./SyncPreview";
import { Check } from "lucide-react";

interface GraphState {
  enabled: boolean; // bundled AND licensed
  bundled: boolean;
  tenant: string;
  client_id: string;
  has_secret: boolean;
  secret_expires?: string;
  group: string;
  include_guests: boolean;
  require_title: boolean;
  require_phone: boolean;
  photos: boolean;
  presence?: boolean;
  last_sync: {
    at: string;
    ok: boolean;
    count?: number;
    error?: string;
    blocked?: { doomed: number; total: number };
  } | null;
}

export function MicrosoftSyncPanel({ graph, report }: { graph: GraphState; report: SyncReport | null }) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [g, setGRaw] = useState(graph);
  const [secret, setSecretRaw] = useState("");
  const [saving, setSaving] = useState(false);

  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify([g, secret]));
  useLeaveGuard(dirty, hasUnsavedChanges);
  const setG = (v: GraphState) => { markDirty(); setGRaw(v); };
  const setSecret = (v: string) => { markDirty(); setSecretRaw(v); };
  const [syncing, setSyncing] = useState(false);
  const [preview, setPreview] = useState<{ data: SyncPreviewData; blocked?: { doomed: number; total: number; message?: string } | null; dryRun: boolean } | null>(null);
  const [previewing, setPreviewing] = useState(false);

  async function previewSync() {
    setPreviewing(true);
    const res = await fetch("/api/ee/directory/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dry_run: true }),
    });
    const data = await res.json().catch(() => ({}));
    setPreviewing(false);
    if (!res.ok) {
      toast("error", data?.error || "Preview failed.");
      return;
    }
    if (data?.preview) setPreview({ data: data.preview, blocked: data.blocked ?? null, dryRun: true });
    else toast("error", "This enterprise build does not report a preview yet — update the image.");
  }

  if (!g.bundled) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
        <p className="font-semibold text-slate-800">Microsoft 365 directory sync</p>
        <p className="mt-1">
          Automatically fill this directory from your Microsoft Entra tenant — an{" "}
          <span className="font-medium">Enterprise</span> feature. See{" "}
          <a href="https://compassdocs.io/pricing" className="font-medium text-compass-600 hover:underline">
            pricing
          </a>{" "}
          or add people by hand under People.
        </p>
      </div>
    );
  }

  if (!g.enabled) {
    return (
      <div className="notice-warn rounded-xl border p-4 text-sm">
        <p className="font-semibold">Microsoft 365 directory sync isn&rsquo;t licensed.</p>
        <p className="mt-1">
          This Enterprise build supports it, but your license doesn&rsquo;t include the{" "}
          <code className="font-mono">directory_sync</code> entitlement — check{" "}
          <SettingsLink href="/admin/license" />.
        </p>
      </div>
    );
  }

  async function save() {
    setSaving(true);
    const res = await fetch("/api/admin/directory/graph", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant: g.tenant,
        client_id: g.client_id,
        ...(secret ? { client_secret: secret } : {}),
        group: g.group,
        include_guests: g.include_guests,
        require_title: g.require_title,
        require_phone: g.require_phone,
        photos: g.photos,
        presence: Boolean(g.presence),
      }),
    });
    setSaving(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("error", data?.error || "Could not save.");
      return;
    }
    markClean();
    if (data?.state) setGRaw(data.state);
    setSecretRaw("");
    toast("ok", "Microsoft 365 sync settings saved.");
  }

  async function syncNow(allowRemovals = false) {
    setSyncing(true);
    const res = await fetch("/api/ee/directory/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allow_removals: allowRemovals }),
    });
    const data = await res.json().catch(() => ({}));
    setSyncing(false);
    if (!res.ok) {
      toast("error", data?.error || "Sync failed.");
      return;
    }
    // The brake tripping is a success with a caveat — the upserts committed.
    if (data?.warning) toast("error", data.warning);
    else toast("ok", `Synced ${data?.count ?? "?"} people from Microsoft 365.`);
    if (data?.preview) setPreview({ data: data.preview, blocked: data.blocked ?? null, dryRun: false });
    const fresh = await fetch("/api/admin/directory/graph");
    if (fresh.ok) setGRaw(await fresh.json());
    router.refresh();
  }

  async function syncAllowingRemovals() {
    const b = g.last_sync?.blocked;
    if (!b) return;
    if (
      !(await confirmDialog({
        title: `Remove ${b.doomed} people who are no longer in the tenant?`,
        body: "They will be deleted from the directory. Manual entries are not affected.",
        confirmLabel: `Remove ${b.doomed}`,
        danger: true,
      }))
    )
      return;
    await syncNow(true);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <div className="mb-1 flex items-center gap-2">
        <h3 className="font-semibold text-slate-900">Microsoft 365 sync</h3>
        <EnterpriseBadge />
      </div>
      <p className="mb-3 text-sm text-slate-500">
        Register an app in Microsoft Entra with the <code className="font-mono">User.Read.All</code>{" "}
        application permission (admin-consented), then enter its details here.
      </p>

      <MsDeviceSetup
        manualTarget="ms-sync-fields"
        startUrl="/api/ee/directory/setup/start"
        pollUrl="/api/ee/directory/setup/poll"
        refreshUrl="/api/admin/directory/graph"
        blurb="Signs you in once as a tenant admin, creates the app registration with User.Read.All + GroupMember.Read.All, grants admin consent, and fills in the details below."
        doneMessage="Done — the Entra app was created, consented, and the settings below were filled in. Hit “Sync now” to run the first sync."
        onDone={(state) => {
          markClean();
          setGRaw(state);
          setSecretRaw("");
        }}
      />

      <div id="ms-sync-fields" className="grid scroll-mt-6 gap-3 sm:grid-cols-3">
        <Field label="Tenant ID">
          <TextInput value={g.tenant} onChange={(e) => setG({ ...g, tenant: e.target.value })} placeholder="00000000-0000-…" spellCheck={false} />
        </Field>
        <Field label="Client ID">
          <TextInput value={g.client_id} onChange={(e) => setG({ ...g, client_id: e.target.value })} placeholder="app registration id" spellCheck={false} />
        </Field>
        <Field
          label={
            <>
              Client secret {g.has_secret && !secret ? <span className="inline-flex items-center gap-1 text-emerald-600"><Check className="inline h-3.5 w-3.5" aria-hidden /> (stored — paste to replace)</span> : ""}
            </>
          }
          help={
            g.secret_expires && g.has_secret && !secret
              ? `Expires ${g.secret_expires} — set a reminder to rotate it.`
              : undefined
          }
        >
          <TextInput type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={g.has_secret ? "••••••••" : "secret value"} autoComplete="off" />
        </Field>
      </div>

      <div className="mt-3">
        <Field
          size="md"
          label={
            <>
              Limit to an Entra group <span className="text-slate-500">(optional — group object ID)</span>
            </>
          }
        >
          <TextInput value={g.group} onChange={(e) => setG({ ...g, group: e.target.value })} placeholder="leave blank to sync the whole tenant" spellCheck={false} />
        </Field>
      </div>

      <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600">
        <Toggle label="Exclude guest accounts" checked={!g.include_guests} onChange={(next) => setG({ ...g, include_guests: !next })} />
        <Toggle label="Require a job title" checked={g.require_title} onChange={(next) => setG({ ...g, require_title: next })} />
        <Toggle label="Require a phone number" checked={g.require_phone} onChange={(next) => setG({ ...g, require_phone: next })} />
        <Toggle label="Sync profile photos" checked={g.photos} onChange={(next) => setG({ ...g, photos: next })} />
        <Toggle
          label="Show Teams presence"
          help="A dot on cards and profiles — available, busy, in a meeting, away — read live from Microsoft 365 while the page is open. Needs the Presence.Read.All application permission on the app registration; the automatic setup grants it, a hand-made one adds it under API permissions."
          checked={Boolean(g.presence)}
          onChange={(next) => setG({ ...g, presence: next })}
        />
      </div>

      <SaveRow dirty={dirty} busy={saving} onSave={save} label="Save">
        <button onClick={() => syncNow()} disabled={syncing || !g.tenant || !g.client_id || !(g.has_secret || secret)} className={buttonClass("secondary")} data-tt={!g.tenant || !g.client_id ? "Save the tenant, client ID, and secret first" : ""} aria-label={!g.tenant || !g.client_id ? "Save the tenant, client ID, and secret first" : ""}>
          {syncing ? "Syncing…" : "Sync now"}
        </button>
        <button onClick={previewSync} disabled={previewing || syncing || !g.tenant || !g.client_id || !(g.has_secret || secret)} className={buttonClass("secondary")} data-tt="Fetch from the tenant and show what a sync would add, change and remove — without writing anything">
          {previewing ? "Previewing…" : "Preview"}
        </button>
      </SaveRow>
      {preview && <SyncPreview preview={preview.data} blocked={preview.blocked} dryRun={preview.dryRun} />}

      {g.last_sync?.blocked && (
        <div className="notice-warn mt-3 rounded-lg border p-3 text-sm">
          <p className="font-medium">
            {g.last_sync.blocked.doomed} of {g.last_sync.blocked.total} synced people are no
            longer in the tenant — more than half, so they were left in place.
          </p>
          <p className="mt-1.5">
            Usually a group filter pointing somewhere unexpected, or consent that lapsed. If
            the removals are right, allow them once — syncing again on its own will keep
            stopping here.
          </p>
          <button
            type="button"
            onClick={syncAllowingRemovals}
            disabled={syncing}
            className="mt-2 rounded-lg border border-current/40 px-3 py-1.5 font-medium hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/10"
          >
            {syncing ? "Syncing…" : `Sync and remove the ${g.last_sync.blocked.doomed}`}
          </button>
        </div>
      )}

      {g.last_sync && (
        <p className={`mt-3 text-xs ${g.last_sync.ok ? "text-slate-500" : "text-red-500"}`}>
          Last sync {fmt.dateTime(g.last_sync.at)} —{" "}
          {g.last_sync.ok ? `${g.last_sync.count} people` : `failed: ${g.last_sync.error}`}
          {report && g.last_sync.ok ? (
            <>
              {" · "}
              {report.records} with stored records
              {report.adopted ? ` · adopted ${report.adopted} hand-typed ${report.adopted === 1 ? "entry" : "entries"}` : ""}
            </>
          ) : null}
        </p>
      )}
      {report?.unresolved?.length ? (
        <div className="notice-warn mt-2 rounded-lg border p-3 text-xs">
          <p className="font-medium">Some people references didn&rsquo;t match anyone:</p>
          <ul className="mt-1 list-disc pl-4">
            {report.unresolved.map((u) => (
              <li key={u.field}>
                <span className="font-mono">{u.field}</span>: {u.count} unresolved — e.g. {u.samples.join(" · ")}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-slate-500">
            Usually someone the sync filters excluded, or an address that isn&rsquo;t the person&rsquo;s primary email. They are retried on every sync.
          </p>
        </div>
      ) : null}
    </div>
  );
}
