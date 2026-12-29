"use client";

// The Status page: every tracked SaaS tool with its live state, incident
// timelines, and (for approvers/admins) manual incident comms + service
// management. Data arrives server-rendered; mutations refresh the route, and
// the board reads itself again every minute while it is on screen (1.29.2).

import { buttonClass, iconButtonClass } from "@/components/Button";
import { confirmDialog, formDialog, promptDialog } from "@/components/Dialog";
import { Spinner } from "@/components/Spinner";
import { chipClass } from "@/components/Chip";
import { controlClass, SectionEmpty, SELECT_EXTRA } from "@/components/form";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Wrench,
  CircleHelp,
  ExternalLink,
  Megaphone,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useFormatDate } from "./SettingsProvider";
import type { StatusIncident, StatusService } from "@/lib/db";
import { statusProblems } from "@/lib/status-problems";

const BADGE: Record<string, { label: string; dot: string; chip: string; icon: typeof CheckCircle2 }> = {
  operational: { label: "Operational", dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", icon: CheckCircle2 },
  degraded: { label: "Degraded", dot: "bg-amber-500", chip: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300", icon: AlertTriangle },
  outage: { label: "Outage", dot: "bg-red-500", chip: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300", icon: XCircle },
  maintenance: { label: "Maintenance", dot: "bg-sky-500", chip: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300", icon: Wrench },
  unknown: { label: "Unknown", dot: "bg-slate-300", chip: "bg-slate-100 text-slate-500", icon: CircleHelp },
};

type CatalogEntry = { name: string; provider: string; source_url: string };

const PROVIDERS = [
  { value: "statuspage", label: "Statuspage JSON" },
  { value: "rss", label: "RSS / Atom feed" },
  { value: "manual", label: "Manual (internal system)" },
];

/** How often the board reads itself again, on screen. */
const REFRESH_MS = 60_000;

/** The services and incidents as they are: the page's own, then the newest answer. */
function useLive(services: StatusService[], incidents: StatusIncident[]) {
  const [live, setLive] = useState({ services, incidents, at: null as string | null });
  useEffect(() => setLive({ services, incidents, at: new Date().toISOString() }), [services, incidents]);
  useEffect(() => {
    let last = Date.now();
    let gone = false;
    async function read() {
      if (document.visibilityState !== "visible" || Date.now() - last < REFRESH_MS / 2) return;
      last = Date.now();
      try {
        const res = await fetch("/api/status");
        if (!res.ok || gone) return;
        const d = (await res.json()) as { services: StatusService[]; incidents: StatusIncident[] };
        if (!gone) setLive({ ...d, at: new Date().toISOString() });
      } catch {
        // Offline: what is on screen stays, with the time it was read.
      }
    }
    const every = setInterval(read, REFRESH_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      gone = true;
      clearInterval(every);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);
  return live;
}

export function StatusBoard({
  services: drawnServices,
  incidents: drawnIncidents,
  catalog,
  isAdmin,
  canManageIncidents,
}: {
  services: StatusService[];
  incidents: StatusIncident[];
  catalog: CatalogEntry[];
  isAdmin: boolean;
  /** Server-resolved `status.incident_manage`. */
  canManageIncidents: boolean;
}) {
  const router = useRouter();
  const fmt = useFormatDate();
  const { services, incidents, at } = useLive(drawnServices, drawnIncidents);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState("");
  const [customName, setCustomName] = useState("");
  const [customProvider, setCustomProvider] = useState<"statuspage" | "rss" | "manual">("statuspage");
  const [customUrl, setCustomUrl] = useState("");
  const [declaring, setDeclaring] = useState(false);
  const [incServiceId, setIncServiceId] = useState<number | "">("");
  const [incTitle, setIncTitle] = useState("");
  const [incSeverity, setIncSeverity] = useState("outage");
  const [incBody, setIncBody] = useState("");
  const [updateDrafts, setUpdateDrafts] = useState<Record<number, string>>({});

  const tracked = new Set(services.map((s) => s.name));
  const available = catalog.filter((c) => !tracked.has(c.name));
  const problems = statusProblems(services, incidents);
  const open = incidents.filter((i) => i.state === "open");
  const resolved = incidents.filter((i) => i.state === "resolved").slice(0, 10);
  const serviceName = (id: number) => services.find((s) => s.id === id)?.name ?? "Service";

  async function api(url: string, body?: object, method = "POST"): Promise<boolean> {
    setBusy(true);
    setError("");
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    setBusy(false);
    if (res.ok) {
      router.refresh();
      return true;
    }
    setError((await res.json().catch(() => null))?.error || "Something went wrong.");
    return false;
  }

  async function addService() {
    const entry = pick ? catalog.find((c) => c.name === pick) : null;
    const payload = entry ?? { name: customName.trim(), provider: customProvider, source_url: customUrl.trim() };
    if (!payload.name) return setError("Pick a service or give the custom one a name.");
    if (await api("/api/admin/status", payload)) {
      setAdding(false);
      setPick("");
      setCustomName("");
      setCustomUrl("");
    }
  }

  async function edit(s: StatusService) {
    const v = await formDialog({
      title: `Edit ${s.name}`,
      body: "Its incidents stay with it.",
      fields: [
        { key: "name", label: "Name", initial: s.name },
        { key: "provider", label: "Where its status comes from", initial: s.provider, options: PROVIDERS },
        {
          key: "source_url",
          label: "Status page or feed address",
          type: "url",
          initial: s.source_url,
          required: false,
          help: "Not needed for an internal system.",
          validate: (url, all) => (all.provider === "manual" || /^https:\/\/\S+$/.test(url.trim()) ? undefined : "Enter an address that starts with https://."),
        },
      ],
      confirmLabel: "Save",
    });
    if (v) await api("/api/admin/status", { id: s.id, name: v.name.trim(), provider: v.provider, source_url: v.provider === "manual" ? "" : v.source_url.trim() }, "PATCH");
  }

  async function resolve(inc: StatusIncident) {
    const note = await promptDialog({
      title: `Resolve "${inc.title}"`,
      body: "Everyone gets a notification that it's over.",
      label: "Closing note (optional)",
      type: "textarea",
      placeholder: "What was wrong, and what to do now, if anything…",
      required: false,
      validate: (v) => (v.trim().length > 2000 ? "Keep it under 2,000 characters." : undefined),
      confirmLabel: "Mark resolved",
    });
    if (note !== null) await api("/api/status/incidents", { action: "resolve", incident_id: inc.id, note: note.trim() });
  }

  async function declare() {
    if (incServiceId === "" || !incTitle.trim()) return setError("Pick a service and a title.");
    if (
      await api("/api/status/incidents", {
        action: "declare",
        service_id: incServiceId,
        title: incTitle.trim(),
        severity: incSeverity,
        body: incBody.trim(),
      })
    ) {
      setDeclaring(false);
      setIncTitle("");
      setIncBody("");
      setIncServiceId("");
    }
  }

  // w-auto: these sit in flex rows at their natural width; the textarea
  // below opts back into w-full.
  const input = controlClass(false, "w-auto px-3", true);
  const btn = buttonClass("primary", "md", "print:hidden");
  const chipBtn = buttonClass("secondary", "sm", "print:hidden");

  return (
    <div className="space-y-6">
      {/* Summary */}
      {/* Nothing tracked is not "all operational" — the banner stays neutral
          until there is a service to report on. */}
      <div
        className={`flex items-center gap-3 rounded-xl border p-4 ${
          services.length === 0
            ? "border-slate-200 bg-canvas"
            : open.length || problems.some((p) => p.status === "outage")
              ? "border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30"
              : problems.length
                ? "border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30"
                : "border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30"
        }`}
      >
        <Activity className="h-5 w-5 shrink-0 text-slate-500" />
        <div className="min-w-0">
          <div className="font-semibold text-slate-900" role="status">
            {services.length === 0
              ? "No services tracked yet"
              : problems.length
                ? `${problems.length} service issue${problems.length === 1 ? "" : "s"} right now`
                : "All tracked services are operational"}
          </div>
          <div className="text-xs text-slate-500">
            {services.length} service{services.length === 1 ? "" : "s"} tracked · checked about every 5 minutes
            {at && <> · updated {fmt.dateTime(at)}</>}
          </div>
        </div>
        {canManageIncidents && (
          <button onClick={() => setDeclaring((v) => !v)} className={`${chipBtn} ml-auto`}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> Declare incident
          </button>
        )}
      </div>

      {error && <div className="notice-error rounded-lg px-3 py-2 text-sm">{error}</div>}

      {/* Declare form */}
      {declaring && canManageIncidents && (
        <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Megaphone className="h-4 w-4 text-compass-600" /> Declare an incident
          </h3>
          <p className="mb-3 text-xs text-slate-500">
            For anything without a vendor status page — the phone system, an on-prem server. Everyone
            gets a notification now and again when you resolve it.
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              value={incServiceId}
              onChange={(e) => setIncServiceId(e.target.value === "" ? "" : Number(e.target.value))}
              className={`${input} ${SELECT_EXTRA}`}
              aria-label="Affected service"
            >
              <option value="">Affected service…</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select value={incSeverity} onChange={(e) => setIncSeverity(e.target.value)} className={`${input} ${SELECT_EXTRA}`} aria-label="Severity">
              <option value="outage">Outage</option>
              <option value="degraded">Degraded</option>
              <option value="maintenance">Maintenance</option>
            </select>
            <input
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
              placeholder="What's happening? (e.g. Phones are down)"
              className={`${input} min-w-56 flex-1`}
            />
          </div>
          <textarea
            value={incBody}
            onChange={(e) => setIncBody(e.target.value)}
            placeholder="First update (optional) — what you know, what to do meanwhile…"
            rows={2}
            className={controlClass(false, "mt-2 px-3", true)}
          />
          <div className="mt-2 flex gap-2">
            <button onClick={declare} disabled={busy} className={btn}>
              {busy ? <Spinner /> : "Declare"}
            </button>
            <button onClick={() => setDeclaring(false)} className="px-2 text-sm text-slate-500 hover:text-slate-700">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Open incidents */}
      {open.map((inc) => (
        <div key={inc.id} className="rounded-xl border border-red-200 bg-surface p-4 shadow-xs dark:border-red-900/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[inc.severity]?.chip ?? BADGE.outage.chip}`}>
              {BADGE[inc.severity]?.label ?? inc.severity}
            </span>
            <span className="font-semibold text-slate-900">
              {serviceName(inc.service_id)} — {inc.title}
            </span>
            <span className="text-xs text-slate-500">declared by {inc.created_by}</span>
            {canManageIncidents && (
              <button
                onClick={() => void resolve(inc)}
                disabled={busy}
                className={`${chipBtn} ml-auto`}
              >
                Mark resolved
              </button>
            )}
          </div>
          {inc.updates.length > 0 && (
            <ol className="mt-3 space-y-2 border-l-2 border-slate-100 pl-3">
              {inc.updates.map((u) => (
                <li key={u.id} className="text-sm">
                  <span className="text-slate-700">{u.body}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    {u.author} · {fmt.dateTime(u.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {canManageIncidents && (
            <div className="mt-3 flex gap-2">
              <input
                value={updateDrafts[inc.id] ?? ""}
                onChange={(e) => setUpdateDrafts((d) => ({ ...d, [inc.id]: e.target.value }))}
                placeholder="Post an update…"
                className={`${input} flex-1`}
              />
              <button
                onClick={async () => {
                  const text = (updateDrafts[inc.id] ?? "").trim();
                  if (!text) return;
                  if (await api("/api/status/incidents", { action: "update", incident_id: inc.id, body: text })) {
                    setUpdateDrafts((d) => ({ ...d, [inc.id]: "" }));
                  }
                }}
                disabled={busy}
                className={btn}
              >
                Post
              </button>
            </div>
          )}
        </div>
      ))}

      {/* Services */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tracked services</h2>
          {isAdmin && (
            <button onClick={() => setAdding((v) => !v)} className={chipBtn}>
              <Plus className="h-3.5 w-3.5" aria-hidden /> Track a service
            </button>
          )}
        </div>

        {adding && isAdmin && (
          <div className="space-y-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <select value={pick} onChange={(e) => setPick(e.target.value)} className={`${input} ${SELECT_EXTRA}`} aria-label="Catalog service">
                <option value="">From the catalog…</option>
                {available.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-500">or custom:</span>
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Name (e.g. Phone system)"
                className={input}
                disabled={!!pick}
              />
              <select
                value={customProvider}
                onChange={(e) => setCustomProvider(e.target.value as any)}
                className={`${input} ${SELECT_EXTRA}`}
                disabled={!!pick}
                aria-label="Provider"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              {customProvider !== "manual" && !pick && (
                <input
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://status.example.com"
                  className={`${input} min-w-56 flex-1`}
                />
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={addService} disabled={busy} className={btn}>
                Track
              </button>
              <button onClick={() => setAdding(false)} className="px-2 text-sm text-slate-500 hover:text-slate-700">
                Cancel
              </button>
            </div>
          </div>
        )}

        {services.length === 0 ? (
          <SectionEmpty
            className="px-4 py-6"
            action={isAdmin ? { onClick: () => setAdding(true), label: "Track a service" } : undefined}
          >
            Nothing tracked yet{isAdmin ? " — add the tools your organization relies on." : "."}
          </SectionEmpty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {services.map((s) => {
              const b = BADGE[s.status] ?? BADGE.unknown;
              return (
                <li key={s.id} className="group flex items-center gap-3 px-4 py-3">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${b.dot}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-800">{s.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${b.chip}`}>{b.label}</span>
                      {s.provider === "manual" && (
                        <span className={chipClass("neutral", "sm")}>
                          internal
                        </span>
                      )}
                    </div>
                    {s.status_detail && <div className="truncate text-xs text-slate-500">{s.status_detail}</div>}
                  </div>
                  {s.last_checked_at && (
                    <span className="hidden shrink-0 whitespace-nowrap text-xs text-slate-500 sm:block">
                      checked {fmt.dateTime(s.last_checked_at)}
                    </span>
                  )}
                  {s.status_url && (
                    <a
                      href={s.status_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      data-tt="Vendor status page" aria-label="Vendor status page"
                      className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                  {/* Hidden-until-hover, but only where hovering exists: Tailwind wraps
                      group-hover in `@media (hover:hover)`, so on a coarse pointer it
                      never fires and an ungated `opacity-0` hides this button forever on
                      phones and tablets. Keyboard users get it back via focus-visible —
                      the same shape VideoPlayer already uses. */}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void edit(s)}
                      data-tt="Edit"
                      aria-label={`Edit ${s.name}`}
                      className={iconButtonClass("quiet", "sm", "focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0")}
                    >
                      <Pencil aria-hidden />
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      onClick={async () => {
                        if (await confirmDialog({ title: `Stop tracking ${s.name}?`, confirmLabel: "Stop tracking", danger: true }))
                          void api(`/api/admin/status?id=${s.id}`, undefined, "DELETE");
                      }}
                      data-tt="Stop tracking"
                      aria-label={`Stop tracking ${s.name}`}
                      className="shrink-0 rounded-md p-1.5 text-slate-300 transition hover-danger focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Recent resolved incidents */}
      {resolved.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Recently resolved</h2>
          <ul className="space-y-1.5">
            {resolved.map((inc) => (
              <li key={inc.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                <span className="font-medium text-slate-700">
                  {serviceName(inc.service_id)} — {inc.title}
                </span>
                <span className="ml-auto text-xs text-slate-500">
                  {inc.resolved_at ? fmt.dateTime(inc.resolved_at) : ""}
                </span>
                {(inc.updates.at(-1)?.body ?? "Resolved.") !== "Resolved." && (
                  <p className="w-full whitespace-pre-line pl-6 text-slate-600">{inc.updates.at(-1)!.body}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
