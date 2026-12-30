"use client";

// The people in the directory: add one by hand, edit anyone (synced rows
// keep their provider's columns read-only and take manual values on top),
// pin, hide, link. One page of the directory settings.

import { useEffect, useMemo, useRef, useState } from "react";
import { buttonClass } from "@/components/Button";
import { MoreMenu } from "@/components/MoreMenu";
import { confirmDialog } from "@/components/Dialog";
import { useRouter } from "next/navigation";
import { Pin, PinOff, ArrowUp, ArrowDown, Camera, Trash2, Plus, Eye, EyeOff } from "lucide-react";
import { EntityPicker } from "@/components/EntityPicker";
import { Field, SectionEmpty, TextInput } from "@/components/form";
import { Table, Th, Td, TABLE_HEAD_ROW, TR } from "@/components/Table";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import Link from "next/link";
import type { DirectoryPerson, DirectoryField, LinkRow } from "@/lib/directory";
import type { HealthFinding } from "@/lib/directory-health";
import { rawValue } from "@/lib/directory-display";
import { jsonFetch } from "./shared";
import { Corrections } from "@/components/directory/Corrections";
import type { Correction } from "@/lib/directory-corrections-shared";
import { DirectoryHealthCard } from "./DirectoryHealthCard";
import { DirectoryImportPanel } from "./DirectoryImportPanel";

const EMPTY_FORM = { name: "", title: "", department: "", email: "", phone: "", mobile: "", office: "" };
const SOURCE_LABEL: Record<string, string> = { manual: "manual", graph: "Microsoft 365", google: "Google Workspace" };

export function DirectoryPeoplePanel({
  initialPeople,
  initialLinks,
  fields,
  missing = "",
  health = [],
  edit = 0,
  corrections = [],
}: {
  initialPeople: DirectoryPerson[];
  initialLinks: LinkRow[];
  fields: DirectoryField[];
  /** A field key: show only the people with no value for it. */
  missing?: string;
  /** What the data says needs a hand — computed on the server per render. */
  health?: HealthFinding[];
  /** ?edit= on the address: a profile's Edit link opens this person's form. */
  edit?: number;
  /** What people say is wrong, waiting for an answer (1.29.12). */
  corrections?: Correction[];
}) {
  const router = useRouter();
  const [people, setAllPeople] = useState(initialPeople);
  const missingField = missing ? fields.find((f) => f.key === missing) : undefined;
  const shown = useMemo(
    () => (missingField ? people.filter((p) => !rawValue(p, missingField.key).trim() && !(p.links[missingField.key] ?? []).length) : people),
    [people, missingField]
  );
  const setPeople = setAllPeople;
  const [links, setLinks] = useState(initialLinks);
  async function onChange() {
    const r = await jsonFetch("/api/admin/directory/people");
    if (r.ok) {
      setPeople(r.data.people);
      setLinks(r.data.links ?? []);
    }
    router.refresh();
  }
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [formCustom, setFormCustom] = useState<Record<string, string>>({});
  const [revert, setRevert] = useState<Set<string>>(new Set());
  const [formLinks, setFormLinks] = useState<Record<string, number[]>>({});
  const [formLinkedBy, setFormLinkedBy] = useState<Record<string, number[]>>({});
  const [editing, setEditing] = useState<DirectoryPerson | null>(null);
  // The form is behind "Add a person" (or a row's Edit): the list comes first.
  const [adding, setAdding] = useState(false);
  const formCard = useRef<HTMLDivElement>(null);
  const formKey = editing ? editing.id : adding ? "new" : null;
  useEffect(() => {
    if (formKey === null) return;
    formCard.current?.scrollIntoView({ block: "nearest" });
    formCard.current?.querySelector<HTMLElement>("input:not([disabled])")?.focus({ preventScroll: true });
  }, [formKey]);
  const [busy, setBusy] = useState(false);

  const jsonbFields = useMemo(() => fields.filter((f) => !f.builtin && f.kind !== "people"), [fields]);
  const peopleFields = useMemo(() => fields.filter((f) => f.kind === "people"), [fields]);
  const pinned = useMemo(
    () => people.filter((p) => p.pin_order != null).sort((a, b) => (a.pin_order ?? 0) - (b.pin_order ?? 0)),
    [people]
  );
  const pickerOptions = useMemo(
    () => people.map((p) => ({ id: p.id, label: p.name, sublabel: p.title || p.department || undefined })),
    [people]
  );
  const synced = editing ? editing.source !== "manual" : false;

  function reset() {
    setEditing(null);
    setAdding(false);
    setForm({ ...EMPTY_FORM });
    setFormCustom({});
    setRevert(new Set());
    setFormLinks({});
    setFormLinkedBy({});
    // Cancelled or saved: a reload doesn't open the form again.
    if (new URLSearchParams(window.location.search).has("edit")) window.history.replaceState(null, "", window.location.pathname);
  }

  function startEdit(p: DirectoryPerson) {
    setEditing(p);
    setForm({ name: p.name, title: p.title, department: p.department, email: p.email, phone: p.phone, mobile: p.mobile, office: p.office });
    setFormCustom({ ...(p.manual ?? {}) });
    setRevert(new Set());
    const out: Record<string, number[]> = {};
    const inn: Record<string, number[]> = {};
    for (const f of peopleFields) {
      out[f.key] = links.filter((l) => l.source === "manual" && l.field_key === f.key && l.person_id === p.id).map((l) => l.target_id);
      inn[f.key] = links.filter((l) => l.source === "manual" && l.field_key === f.key && l.target_id === p.id).map((l) => l.person_id);
    }
    setFormLinks(out);
    setFormLinkedBy(inn);
  }

  useEffect(() => {
    const p = edit ? people.find((x) => x.id === edit) : undefined;
    if (p) startEdit(p);
    // The one the link asked for, when it asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    // Send only what changed in the manual layer; a reverted key goes as null.
    const custom: Record<string, string | null> = {};
    const before = editing?.manual ?? {};
    for (const f of jsonbFields) {
      const v = formCustom[f.key] ?? "";
      if (revert.has(f.key)) custom[f.key] = null;
      else if ((before[f.key] ?? "") !== v && (v !== "" || before[f.key] !== undefined)) custom[f.key] = v;
    }
    const body: Record<string, unknown> = { custom, links: formLinks, linked_by: formLinkedBy };
    if (!synced) Object.assign(body, form);
    const r = editing
      ? await jsonFetch(`/api/admin/directory/people/${editing.id}`, { method: "PATCH", body: JSON.stringify(body) })
      : await jsonFetch("/api/admin/directory/people", { method: "POST", body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) {
      toast("error", r.data?.error || "Could not save.");
      return;
    }
    toast("ok", editing ? "Saved." : "Added.");
    reset();
    await onChange();
  }

  async function uploadPhoto(p: DirectoryPerson, file: File) {
    const form = new FormData();
    form.append("photo", file);
    const res = await fetch(`/api/admin/directory/people/${p.id}/photo`, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("error", data?.error || "Could not save the photo.");
      return;
    }
    toast("ok", "Photo saved.");
    setEditing({ ...p, photo: data.photo });
    await onChange();
  }
  async function clearPhoto(p: DirectoryPerson) {
    const res = await fetch(`/api/admin/directory/people/${p.id}/photo`, { method: "DELETE" });
    if (!res.ok) {
      toast("error", "Could not remove the photo.");
      return;
    }
    setEditing({ ...p, photo: "" });
    await onChange();
  }
  async function setPinned(p: DirectoryPerson, on: boolean) {
    const at = pinned.findIndex((x) => x.id === p.id);
    const r = await jsonFetch(`/api/admin/directory/people/${p.id}`, { method: "PATCH", body: JSON.stringify({ pinned: on }) });
    if (!r.ok) {
      toast("error", r.data?.error || "Could not save.");
      return;
    }
    if (!on) {
      toastUndo(
        `${p.name} is no longer pinned.`,
        async () => {
          // Back at their old place in the order, among the pins as they are now.
          const now = await jsonFetch("/api/admin/directory/people");
          if (!now.ok) return { ok: false };
          const ids = (now.data.people as DirectoryPerson[])
            .filter((x) => x.pin_order != null && x.id !== p.id)
            .sort((a, b) => (a.pin_order ?? 0) - (b.pin_order ?? 0))
            .map((x) => x.id);
          ids.splice(at, 0, p.id);
          return fetch("/api/admin/directory/pins", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids }),
          });
        },
        { done: `${p.name} is pinned again.`, refresh: false, after: onChange }
      );
    }
    await onChange();
  }
  async function setHidden(p: DirectoryPerson, hidden: boolean) {
    const send = (to: boolean) =>
      fetch(`/api/admin/directory/people/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: to }),
      });
    const res = await send(hidden).catch(() => null);
    if (!res?.ok) {
      toast("error", (await res?.json().catch(() => null))?.error || "Could not save.");
      return;
    }
    if (hidden) {
      toastUndo(`${p.name} is hidden from the directory.`, () => send(false), {
        done: `${p.name} is in the directory again.`,
        refresh: false,
        after: onChange,
      });
    } else toast("ok", `${p.name} is in the directory again.`);
    await onChange();
  }
  async function remove(p: DirectoryPerson) {
    if (!(await confirmDialog({ title: `Remove ${p.name} from the directory?`, confirmLabel: "Remove", danger: true }))) return;
    await jsonFetch(`/api/admin/directory/people/${p.id}`, { method: "DELETE" });
    await onChange();
  }
  async function movePin(p: DirectoryPerson, dir: -1 | 1) {
    const ids = pinned.map((x) => x.id);
    const i = ids.indexOf(p.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const r = await jsonFetch("/api/admin/directory/pins", { method: "PUT", body: JSON.stringify({ ids }) });
    if (!r.ok) toast("error", r.data?.error || "Could not reorder.");
    await onChange();
  }

  const syncedLinks = (p: DirectoryPerson, f: DirectoryField, direction: "out" | "in") =>
    links
      .filter((l) => l.source !== "manual" && l.field_key === f.key && (direction === "out" ? l.person_id === p.id : l.target_id === p.id))
      .map((l) => people.find((x) => x.id === (direction === "out" ? l.target_id : l.person_id))?.name)
      .filter(Boolean) as string[];

  return (
    <>
      {!missingField && (
        <Corrections
          list={corrections}
          named
          onEdit={(id) => {
            const p = people.find((x) => x.id === id);
            if (p) startEdit(p);
          }}
          onAnswered={onChange}
        />
      )}
      {!missingField && <DirectoryHealthCard findings={health} />}
      {!missingField && <DirectoryImportPanel fields={fields} onImported={onChange} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">People</h3>
        {formKey === null && (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass("primary")}>
            <Plus className="h-4 w-4" aria-hidden /> Add a person
          </button>
        )}
      </div>
      {formKey !== null && (
      <div ref={formCard} className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold text-slate-900">{editing ? `Edit ${editing.name}` : "Add a person"}</h3>
          {editing && !editing.hidden && <Link href={`/directory/${editing.id}`} className="text-sm font-medium text-compass-600 hover:underline">Open the profile</Link>}
        </div>
        {synced && editing && (
          <p className="mb-3 text-xs text-slate-500">
            Synced from {SOURCE_LABEL[editing.source]}. Name, title, contact details and office come from there; anything you
            enter below is yours and survives every sync. Clear a field to fall back to the synced value.
          </p>
        )}
        <form onSubmit={save} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(["name", "title", "department", "email", "phone", "mobile", "office"] as const).map((k) => (
              <TextInput
                key={k}
                placeholder={k === "name" ? "Name *" : k === "office" ? "Office / location" : k[0].toUpperCase() + k.slice(1)}
                type={k === "email" ? "email" : "text"}
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                required={k === "name"}
                disabled={synced}
                aria-label={k}
              />
            ))}
          </div>

          {jsonbFields.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {jsonbFields.map((f) => {
                const syncedValue = editing?.synced?.[f.key] ?? "";
                const reverted = revert.has(f.key);
                const listId = f.options.length ? `opts-${f.key}` : undefined;
                return (
                  <div key={f.key} className="min-w-0">
                    {f.kind === "date" && <span className="mb-1 block text-xs font-medium text-slate-500">{f.label}</span>}
                    <TextInput
                      placeholder={f.label}
                      type={f.kind === "date" ? "date" : "text"}
                      value={reverted ? "" : f.kind === "date" ? (formCustom[f.key] ?? "").slice(0, 10) : formCustom[f.key] ?? ""}
                      list={listId}
                      onChange={(e) => {
                        setFormCustom({ ...formCustom, [f.key]: e.target.value });
                        if (reverted) setRevert((s) => { const n = new Set(s); n.delete(f.key); return n; });
                      }}
                      aria-label={f.label}
                    />
                    {listId && (
                      <datalist id={listId}>
                        {f.options.map((o) => (
                          <option key={o.value} value={o.value}>{o.label ?? o.value}</option>
                        ))}
                      </datalist>
                    )}
                    {synced && syncedValue && (
                      <p className="mt-0.5 truncate text-2xs text-slate-500">
                        synced: {syncedValue}
                        {(formCustom[f.key] ?? "") !== "" && !reverted && (
                          <>
                            {" · "}
                            <button type="button" className="text-compass-600 hover:underline" onClick={() => setRevert((s) => new Set(s).add(f.key))}>
                              use synced value
                            </button>
                          </>
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {peopleFields.length > 0 && (
            <div className="grid gap-3 lg:grid-cols-2">
              {peopleFields.map((f) => (
                <div key={f.key} className="space-y-2">
                  <Field label={f.label} help={editing ? `${f.label}s of ${editing.name}` : undefined}>
                    {editing && syncedLinks(editing, f, "out").length > 0 && (
                      <p className="mb-1 text-2xs text-slate-500">synced: {syncedLinks(editing, f, "out").join(", ")}</p>
                    )}
                    <EntityPicker
                      options={pickerOptions.filter((o) => o.id !== editing?.id)}
                      value={formLinks[f.key] ?? []}
                      // A single-valued field (Reports to) keeps the latest pick only.
                      onChange={(ids) => setFormLinks({ ...formLinks, [f.key]: f.multi ? ids : ids.slice(-1) })}
                      placeholder={f.multi ? `Add ${f.label.toLowerCase()}…` : `Pick ${f.label.toLowerCase()}…`}
                      emptyText="No people match."
                    />
                  </Field>
                  <Field label={f.inverse_label || `${f.label} to`} help={editing ? `People ${editing.name} is ${f.label.toLowerCase()} to` : undefined}>
                    {editing && syncedLinks(editing, f, "in").length > 0 && (
                      <p className="mb-1 text-2xs text-slate-500">synced: {syncedLinks(editing, f, "in").join(", ")}</p>
                    )}
                    <EntityPicker
                      options={pickerOptions.filter((o) => o.id !== editing?.id)}
                      value={formLinkedBy[f.key] ?? []}
                      onChange={(ids) => setFormLinkedBy({ ...formLinkedBy, [f.key]: ids })}
                      placeholder="Add people…"
                      emptyText="No people match."
                    />
                  </Field>
                </div>
              ))}
            </div>
          )}

          {editing && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-100 px-3 py-2">
              {editing.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={editing.photo} alt="" className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <div className="grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-500">—</div>
              )}
              <label className={buttonClass("secondary", "md", "cursor-pointer")}>
                <Camera className="h-4 w-4" /> {editing.photo ? "Replace photo" : "Add a photo"}
                <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadPhoto(editing, e.target.files[0])} />
              </label>
              {editing.photo && (
                <button type="button" onClick={() => clearPhoto(editing)} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
              <span className="text-xs text-slate-500">
                Cropped square; stored at 48px for lists and 240px for the profile and contact card.
                {synced ? " A photo from the provider replaces it on the next sync." : ""}
              </span>
            </div>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={buttonClass("primary")}>
              {editing ? "Save" : "Add"}
            </button>
            <button type="button" disabled={busy} className={buttonClass("ghost")} onClick={reset}>
              Cancel
            </button>
          </div>
        </form>
      </div>
      )}

      {missingField && (
        <div className="notice-warn flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
          <span>
            Showing the {shown.length} {shown.length === 1 ? "person" : "people"} with no <span className="font-medium">{missingField.label.toLowerCase()}</span>.
          </span>
          <Link href="/admin/directory" className="font-medium underline">Show everyone</Link>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-surface shadow-xs">
        <Table scroll aria-busy={busy}>
          <thead className={TABLE_HEAD_ROW}>
            <tr>
              <Th>Name</Th>
              <Th>Title / department</Th>
              <Th>Contact</Th>
              <Th fit>Source</Th>
              <Th fit align="right" />
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center">
                  <SectionEmpty>
                    {missingField ? `Everyone has a ${missingField.label.toLowerCase()}.` : "No directory entries yet."}
                  </SectionEmpty>
                </td>
              </tr>
            )}
            {shown.map((p) => (
              <tr key={p.id} className={`${TR} ${p.hidden ? "opacity-45" : ""}`.trim()}>
                <Td className="font-medium text-slate-900">
                  {p.name}
                  {p.hidden ? <span className="ml-2 rounded-sm bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">hidden</span> : null}
                  {p.pin_order != null && (
                    <span className="ml-2 inline-flex items-center gap-1 rounded-sm bg-compass-50 px-1.5 py-0.5 text-xs text-compass-700">
                      <Pin className="h-3 w-3" /> pinned
                      <button type="button" onClick={() => movePin(p, -1)} className="text-compass-400 hover:text-compass-700" data-tt="Move up" aria-label={`Move ${p.name} up among pinned`}><ArrowUp className="h-3 w-3" /></button>
                      <button type="button" onClick={() => movePin(p, 1)} className="text-compass-400 hover:text-compass-700" data-tt="Move down" aria-label={`Move ${p.name} down among pinned`}><ArrowDown className="h-3 w-3" /></button>
                    </span>
                  )}
                </Td>
                <Td className="text-slate-500">
                  {p.title}
                  {p.title && p.department ? " · " : ""}
                  {p.department}
                </Td>
                <Td className="text-slate-500">{[p.email, p.phone || p.mobile].filter(Boolean).join(" · ")}</Td>
                <Td fit>
                  <span className={`rounded-sm px-1.5 py-0.5 text-xs ${p.source !== "manual" ? "bg-compass-50 text-compass-700" : "bg-slate-100 text-slate-500"}`}>
                    {SOURCE_LABEL[p.source] ?? p.source}
                  </span>
                  {Object.keys(p.manual ?? {}).length > 0 && p.source !== "manual" && (
                    <span className="ml-1 rounded-sm bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700" data-tt="Has manual overrides">+ manual</span>
                  )}
                </Td>
                <Td fit align="right">
                  <div className="flex items-center justify-end gap-1.5">
                    <button type="button" className={buttonClass("secondary", "sm")} onClick={() => startEdit(p)} aria-label={`Edit ${p.name}`}>
                      Edit
                    </button>
                    <MoreMenu
                      name={p.name}
                      width="w-48"
                      items={[
                        {
                          key: "pin",
                          label: p.pin_order == null ? "Pin" : "Unpin",
                          icon: p.pin_order == null ? <Pin /> : <PinOff />,
                          onClick: () => setPinned(p, p.pin_order == null),
                        },
                        {
                          key: "hide",
                          label: p.hidden ? "Show" : "Hide",
                          icon: p.hidden ? <Eye /> : <EyeOff />,
                          onClick: () => setHidden(p, p.hidden === 0),
                        },
                        p.source === "manual" && { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(p) },
                      ]}
                    />
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </>
  );
}
