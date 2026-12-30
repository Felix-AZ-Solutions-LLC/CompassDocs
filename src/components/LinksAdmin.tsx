"use client";

// Admin manager for the Quick links launchpad: categories (rename/reorder/
// delete) and links (title, URL, description, category, icon source, and
// per-group visibility). Icon sources: auto-fetched site favicon, the
// workspace brand logo, or a custom uploaded image. Each link row also shows
// its clicks over 30 days and two placement toggles (1.17.0): Dashboard
// (featured on everyone's Quick links) and Sign-in page (unrestricted links
// only; the server refuses it on a restricted one too).

import { useRef, useState } from "react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { MoreMenu } from "@/components/MoreMenu";
import { SettingsLink } from "@/components/SettingsLink";
import {
  Plus,
  Pencil,
  Trash2,
  ArrowDown,
  ArrowUp,
  RefreshCw,
  ExternalLink,
  Star,
  LogIn,
} from "lucide-react";
import { Field, SectionEmpty, Select, TextInput } from "@/components/form";
import { EntityPicker } from "@/components/EntityPicker";
import { Tooltip } from "@/components/Tooltip";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { useAction } from "@/lib/use-action";

interface Category {
  id: number;
  name: string;
  position: number;
}

interface AdminLink {
  id: number;
  category_id: number | null;
  title: string;
  url: string;
  description: string;
  icon_type: "favicon" | "brand" | "custom";
  icon_file: string | null;
  icon_mime: string | null;
  position: number;
  group_ids: number[];
  /** 1 = featured on everyone's dashboard Quick links. */
  dashboard_featured: number;
  /** 1 = shown on the sign-in page (unrestricted links only). */
  signin: number;
  /** Clicks over the last 30 days. */
  clicks: number;
}

interface GroupLite {
  id: number;
  name: string;
}

const EMPTY_FORM = {
  title: "",
  url: "",
  description: "",
  category_id: null as number | null,
  icon_type: "favicon" as AdminLink["icon_type"],
  // `restrict` is the radio, `group_ids` the picker. Kept apart so removing
  // the last chip leaves the link restricted-to-nobody (and unsaveable)
  // instead of silently opening it to everyone. The payload is group_ids only.
  restrict: false,
  group_ids: [] as number[],
};

/** Restricted visibility with nobody picked: the one state Save refuses. */
function groupsError(form: typeof EMPTY_FORM): string | undefined {
  return form.restrict && form.group_ids.length === 0
    ? "Pick at least one group, or choose Everyone."
    : undefined;
}

export function LinksAdmin({
  initialCategories,
  initialLinks,
  groups,
  brandLogo,
}: {
  initialCategories: Category[];
  initialLinks: AdminLink[];
  groups: GroupLite[];
  brandLogo: string;
}) {
  const [categories, setCategories] = useState(initialCategories);
  const [links, setLinks] = useState(initialLinks);
  const [newCategory, setNewCategory] = useState("");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [iconBust, setIconBust] = useState(0); // cache-buster after refresh/upload
  const fileInput = useRef<HTMLInputElement>(null);
  // Row actions; keys are prefixed because category and link ids overlap.
  const { run, isBusy, busy: acting } = useAction();

  async function reload() {
    const res = await fetch("/api/admin/links");
    if (res.ok) {
      const data = await res.json();
      setCategories(data.categories);
      setLinks(data.links);
    }
  }

  // --- categories ---------------------------------------------------------

  async function addCategory() {
    const name = newCategory.trim();
    if (!name) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/admin/link-categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setBusy(false);
    if (res.ok) {
      setNewCategory("");
      await reload();
    } else {
      setError((await res.json().catch(() => ({}))).error || "Could not add the category.");
    }
  }

  async function renameCategory(c: Category) {
    const name = (
      await promptDialog({
        title: "Rename category",
        label: "Category name",
        initial: c.name,
        confirmLabel: "Rename",
      })
    )?.trim();
    if (!name || name === c.name) return;
    await fetch(`/api/admin/link-categories/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    await reload();
  }

  async function moveCategory(c: Category, dir: -1 | 1) {
    const idx = categories.findIndex((x) => x.id === c.id);
    const other = categories[idx + dir];
    if (!other) return;
    const ok = await run(
      `cat-${c.id}`,
      async () => {
        const [a, b] = await Promise.all([
          fetch(`/api/admin/link-categories/${c.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ position: other.position }),
          }),
          fetch(`/api/admin/link-categories/${other.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ position: c.position }),
          }),
        ]);
        return a.ok ? b : a;
      },
      { fallback: "Couldn't move the category.", refresh: false }
    );
    if (ok) await reload();
  }

  async function deleteCategory(c: Category) {
    if (
      !(await confirmDialog({
        title: `Delete "${c.name}"?`,
        body: "Its links move to General.",
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    const ok = await run(
      `cat-${c.id}`,
      () => fetch(`/api/admin/link-categories/${c.id}`, { method: "DELETE" }),
      { fallback: "Couldn't delete the category.", refresh: false }
    );
    if (ok) await reload();
  }

  // --- links ---------------------------------------------------------------

  function startNew() {
    setForm(EMPTY_FORM);
    setIconFile(null);
    setEditing("new");
    setError("");
  }

  function startEdit(l: AdminLink) {
    setForm({
      title: l.title,
      url: l.url,
      description: l.description,
      category_id: l.category_id,
      icon_type: l.icon_type,
      restrict: l.group_ids.length > 0,
      group_ids: l.group_ids,
    });
    setIconFile(null);
    setEditing(l.id);
    setError("");
  }

  async function saveLink() {
    if (!form.title.trim() || !form.url.trim()) {
      setError("A title and URL are required.");
      return;
    }
    if (groupsError(form)) {
      setError(groupsError(form)!);
      return;
    }
    setBusy(true);
    setError("");
    const payload = {
      title: form.title,
      url: form.url,
      description: form.description,
      category_id: form.category_id,
      icon_type: form.icon_type,
      group_ids: form.restrict ? form.group_ids : [],
    };
    const res =
      editing === "new"
        ? await fetch("/api/admin/links", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch(`/api/admin/links/${editing}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
    if (!res.ok) {
      setBusy(false);
      setError((await res.json().catch(() => ({}))).error || "Could not save the link.");
      return;
    }
    // A custom icon uploads after the row exists (create needs the id first).
    if (form.icon_type === "custom" && iconFile) {
      const { link } = await res.json();
      const fd = new FormData();
      fd.append("file", iconFile);
      const up = await fetch(`/api/admin/links/${link.id}/icon`, { method: "POST", body: fd });
      if (!up.ok) {
        setError((await up.json().catch(() => ({}))).error || "The icon upload failed.");
      }
    }
    setBusy(false);
    setEditing(null);
    setIconBust(Date.now());
    await reload();
  }

  async function refreshIcon(l: AdminLink) {
    const ok = await run(
      `link-${l.id}`,
      () =>
        fetch(`/api/admin/links/${l.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_icon: true }),
        }),
      { fallback: "Couldn't re-fetch the site icon.", refresh: false }
    );
    if (!ok) return;
    setIconBust(Date.now());
    await reload();
  }

  // Dashboard / Sign-in page: flipped in place, put back if the save fails.
  async function togglePlacement(l: AdminLink, field: "dashboard_featured" | "signin") {
    const next = l[field] ? 0 : 1;
    const put = (v: number) =>
      setLinks((ls) => ls.map((x) => (x.id === l.id ? { ...x, [field]: v } : x)));
    put(next);
    const ok = await run(
      `link-${l.id}`,
      () =>
        fetch(`/api/admin/links/${l.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [field]: next === 1 }),
        }),
      {
        fallback:
          field === "signin" ? "Couldn't change the sign-in page." : "Couldn't change the dashboard.",
        refresh: false,
      }
    );
    if (!ok) put(l[field]);
  }

  async function deleteLink(l: AdminLink) {
    if (!(await confirmDialog({ title: `Delete the "${l.title}" link?`, confirmLabel: "Delete", danger: true }))) return;
    const ok = await run(
      `link-${l.id}`,
      () => fetch(`/api/admin/links/${l.id}`, { method: "DELETE" }),
      { fallback: "Couldn't delete the link.", refresh: false }
    );
    if (ok) await reload();
  }

  const sections: { id: number | null; name: string; links: AdminLink[] }[] = [
    ...categories.map((c) => ({
      id: c.id as number | null,
      name: c.name,
      links: links.filter((l) => l.category_id === c.id),
    })),
    { id: null, name: "General", links: links.filter((l) => l.category_id === null) },
  ].filter((s) => s.links.length > 0 || s.id !== null);

  return (
    <div className="space-y-8">
      <div>
        <p className="mt-1 text-sm text-slate-500">
          Curate the shortcuts shown on the <a href="/links" className="text-compass-700 hover:underline">Links page</a> —
          your team&apos;s launchpad for external tools. Restrict any link to specific groups,
          organize with categories, and pick each link&apos;s icon.
        </p>
      </div>

      {error && !editing && (
        <div className="notice-error rounded-lg border px-3 py-2 text-sm">
          {error}
        </div>
      )}

      {/* Categories */}
      <div id="link-categories" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <h2 className="mb-3 font-semibold text-slate-900">Categories</h2>
        <ul className="mb-3 space-y-1.5">
          {categories.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1 font-medium text-slate-700">{c.name}</span>
              <span className="text-xs text-slate-500">
                {links.filter((l) => l.category_id === c.id).length} links
              </span>
              <button type="button" onClick={() => renameCategory(c)} disabled={busy || isBusy(`cat-${c.id}`)} data-tt="Rename" aria-label={`Rename ${c.name}`} className={iconButtonClass("quiet", "sm")}>
                <Pencil aria-hidden />
              </button>
              <MoreMenu
                name={c.name}
                width="w-48"
                disabled={busy || isBusy(`cat-${c.id}`)}
                items={[
                  { key: "up", label: "Move up", icon: <ArrowUp />, disabled: i === 0, onClick: () => moveCategory(c, -1) },
                  { key: "down", label: "Move down", icon: <ArrowDown />, disabled: i === categories.length - 1, onClick: () => moveCategory(c, 1) },
                  { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => deleteCategory(c) },
                ]}
              />
            </li>
          ))}
          {categories.length === 0 && (
            <li>
              <SectionEmpty>No categories yet — links appear under “General”.</SectionEmpty>
            </li>
          )}
        </ul>
        <div className="flex gap-2">
          <div className="w-64">
            <TextInput
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCategory()}
              placeholder="New category name"
            />
          </div>
          <button
            onClick={addCategory}
            disabled={busy || !newCategory.trim()}
            className={buttonClass("primary")}
          >
            Add
          </button>
        </div>
      </div>

      {/* Links */}
      <div id="all-links" className="@container scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <div className="mb-3 flex flex-col gap-3 @xl:flex-row @xl:items-start @xl:justify-between @xl:gap-4">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">All links</h2>
            <p className="mt-1 text-sm text-slate-500">
              Clicks are counted over the last 30 days. Dashboard puts a link in everyone&apos;s
              Quick links; Sign-in page shows it on the login screen (links for Everyone only).
            </p>
          </div>
          <button
            onClick={startNew}
            className={buttonClass("primary", "md", "shrink-0 self-start")}
          >
            <Plus className="h-4 w-4" /> Add link
          </button>
        </div>

        {editing !== null && (
          <LinkForm
            form={form}
            setForm={setForm}
            categories={categories}
            groups={groups}
            brandLogo={brandLogo}
            iconFile={iconFile}
            setIconFile={setIconFile}
            fileInput={fileInput}
            editingLink={editing === "new" ? null : links.find((l) => l.id === editing) ?? null}
            iconBust={iconBust}
            busy={busy}
            error={error}
            onSave={saveLink}
            onCancel={() => setEditing(null)}
          />
        )}

        {sections.map((s) => (
          <div key={s.name} className="mb-4">
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {s.name}
            </h3>
            <ul className="divide-y divide-slate-100">
              {s.links.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-sm">
                  <IconPreview link={l} brandLogo={brandLogo} bust={iconBust} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-medium text-slate-800">
                      <span className="truncate">{l.title}</span>
                      <a href={l.url} target="_blank" rel="noopener noreferrer" data-tt={l.url} aria-label={l.url}>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-300 hover:text-compass-500" />
                      </a>
                    </span>
                    <span className="block truncate text-xs text-slate-500">{l.url}</span>
                  </span>
                  <LinkPlacement
                    link={l}
                    // One action at a time (useAction): a second click while a
                    // toggle saves would otherwise be dropped silently.
                    disabled={busy || Boolean(acting) || isBusy(`link-${l.id}`)}
                    onToggle={(field) => togglePlacement(l, field)}
                  />
                  <span className="hidden shrink-0 text-xs text-slate-500 sm:block">
                    {l.group_ids.length === 0
                      ? "Everyone"
                      : l.group_ids
                          .map((id) => groups.find((g) => g.id === id)?.name || "?")
                          .join(", ")}
                  </span>
                  <button
                    type="button"
                    onClick={() => startEdit(l)}
                    disabled={busy || isBusy(`link-${l.id}`)}
                    aria-label={`Edit ${l.title}`}
                    className={buttonClass("secondary", "sm")}
                  >
                    Edit
                  </button>
                  <MoreMenu
                    name={l.title}
                    disabled={busy || isBusy(`link-${l.id}`)}
                    items={[
                      l.icon_type === "favicon" && { key: "icon", label: "Re-fetch site icon", icon: <RefreshCw />, onClick: () => refreshIcon(l) },
                      { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => deleteLink(l) },
                    ]}
                  />
                </li>
              ))}
              {s.links.length === 0 && (
                <li>
                  <SectionEmpty className="py-2">No links in this category.</SectionEmpty>
                </li>
              )}
            </ul>
          </div>
        ))}
        {links.length === 0 && editing === null && (
          <p className="text-sm text-slate-500">
            No links yet — add your first shortcut (an HR portal, status page, ticketing
            system…).
          </p>
        )}
      </div>
    </div>
  );
}

const placementChip =
  "inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 print:hidden";
const placementOn = "border-compass-200 bg-compass-50 text-compass-700 hover:bg-compass-100";
const placementOff = "border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700";

/**
 * A link row's 30-day clicks and its two placement toggles. Below the
 * container's @3xl they drop to their own line under the title.
 */
function LinkPlacement({
  link,
  disabled,
  onToggle,
}: {
  link: AdminLink;
  disabled: boolean;
  onToggle: (field: "dashboard_featured" | "signin") => void;
}) {
  const featured = link.dashboard_featured === 1;
  const signin = link.signin === 1;
  const restricted = link.group_ids.length > 0;
  const signinChip = (
    <button
      type="button"
      onClick={() => onToggle("signin")}
      disabled={disabled || (restricted && !signin)}
      aria-pressed={signin}
      data-tt={restricted ? undefined : signin ? "On the sign-in page. Click to remove it." : "Show on the sign-in page, before anyone signs in"}
      data-tt-wrap=""
      className={`${placementChip} ${signin ? placementOn : placementOff}`}
    >
      <LogIn className="h-3.5 w-3.5" aria-hidden />
      Sign-in page
    </button>
  );
  return (
    <span className="order-last flex w-full flex-wrap items-center gap-1.5 @md:pl-11 @3xl:order-none @3xl:w-auto @3xl:pl-0">
      <span className="text-xs tabular-nums text-slate-500 @3xl:w-20 @3xl:text-right">
        {link.clicks === 1 ? "1 click" : `${link.clicks.toLocaleString()} clicks`}
      </span>
      <button
        type="button"
        onClick={() => onToggle("dashboard_featured")}
        disabled={disabled}
        aria-pressed={featured}
        data-tt={featured ? "On everyone's dashboard Quick links. Click to remove it." : "Show on everyone's dashboard Quick links"}
        data-tt-wrap=""
        className={`${placementChip} ${featured ? placementOn : placementOff}`}
      >
        <Star className="h-3.5 w-3.5" fill={featured ? "currentColor" : "none"} aria-hidden />
        Dashboard
      </button>
      {restricted && !signin ? (
        <Tooltip label="Only links for Everyone can go on the sign-in page.">
          {signinChip}
        </Tooltip>
      ) : (
        signinChip
      )}
    </span>
  );
}

function IconPreview({
  link,
  brandLogo,
  bust,
  size = "md",
}: {
  link: { id: number; title: string; icon_type: string; icon_file: string | null };
  brandLogo: string;
  bust: number;
  size?: "sm" | "md";
}) {
  const cls =
    (size === "sm" ? "h-8 w-8" : "h-10 w-10") +
    " shrink-0 rounded-lg object-contain bg-white ring-1 ring-slate-100";
  if (link.icon_file) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/links/icon/${link.id}?v=${bust}`} alt="" className={cls} />;
  }
  if (link.icon_type === "brand" && brandLogo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={brandLogo} alt="" className={cls} />;
  }
  return (
    <span
      className={`${size === "sm" ? "h-8 w-8 text-sm" : "h-10 w-10 text-lg"} flex shrink-0 items-center justify-center rounded-lg bg-compass-100 font-bold text-compass-700`}
    >
      {(link.title.trim()[0] || "?").toUpperCase()}
    </span>
  );
}

function LinkForm({
  form,
  setForm,
  categories,
  groups,
  brandLogo,
  iconFile,
  setIconFile,
  fileInput,
  editingLink,
  iconBust,
  busy,
  error,
  onSave,
  onCancel,
}: {
  form: typeof EMPTY_FORM;
  setForm: (f: typeof EMPTY_FORM) => void;
  categories: Category[];
  groups: GroupLite[];
  brandLogo: string;
  iconFile: File | null;
  setIconFile: (f: File | null) => void;
  fileInput: React.RefObject<HTMLInputElement | null>;
  editingLink: AdminLink | null;
  iconBust: number;
  busy: boolean;
  error: string;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="mb-4 rounded-xl border border-compass-200 bg-compass-50/40 p-4">
      <h3 className="mb-3 font-semibold text-slate-900">
        {editingLink ? `Edit “${editingLink.title}”` : "New link"}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title">
          <TextInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Duo Central" />
        </Field>
        <Field label="URL">
          <TextInput value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description (optional)">
            <TextInput value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Shown under the title on the Links page" />
          </Field>
        </div>
        <Field label="Category">
          <Select
            value={form.category_id ?? ""}
            onChange={(e) => setForm({ ...form, category_id: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">General</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </Field>
      </div>

      {/* Icon source */}
      <fieldset className="mt-3 text-sm">
        <legend className="mb-1 font-medium text-slate-600">Icon</legend>
        <div className="flex flex-wrap items-center gap-4">
          {(
            [
              ["favicon", "Site icon (fetched automatically)"],
              ["brand", "Workspace logo"],
              ["custom", "Upload an image"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                name="icon_type"
                checked={form.icon_type === value}
                onChange={() => setForm({ ...form, icon_type: value })}
                className="accent-compass-600"
              />
              {label}
            </label>
          ))}
        </div>
        {form.icon_type === "brand" && !brandLogo && (
          <p className="mt-1 text-xs ink-warn">
            No workspace logo is set (<SettingsLink href="/admin/workspace" />) — the link will show a letter tile.
          </p>
        )}
        {form.icon_type === "custom" && (
          <div className="mt-2 flex items-center gap-3">
            {editingLink && (
              <IconPreview link={editingLink} brandLogo={brandLogo} bust={iconBust} size="sm" />
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp,image/x-icon,image/vnd.microsoft.icon"
              onChange={(e) => setIconFile(e.target.files?.[0] ?? null)}
              className="text-xs"
            />
            {iconFile && <span className="text-xs text-slate-500">{iconFile.name}</span>}
          </div>
        )}
      </fieldset>

      {/* Visibility */}
      <fieldset className="mt-3 text-sm">
        <legend className="mb-1 font-medium text-slate-600">Who can see it</legend>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="link_vis"
            checked={!form.restrict}
            onChange={() => setForm({ ...form, restrict: false, group_ids: [] })}
            className="accent-compass-600"
          />
          Everyone
        </label>
        <label className="mt-1 flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="link_vis"
            checked={form.restrict}
            onChange={() => groups.length && setForm({ ...form, restrict: true })}
            disabled={groups.length === 0}
            className="accent-compass-600"
          />
          Only these groups{groups.length === 0 && " (no groups exist yet)"}
        </label>
        {form.restrict && (
          <div className="ml-6 mt-1.5 max-w-xl">
            <EntityPicker
              label="Groups"
              options={groups.map((g) => ({ id: g.id, label: g.name }))}
              value={form.group_ids}
              onChange={(ids) => setForm({ ...form, group_ids: ids })}
              placeholder="Search groups…"
            />
            {groupsError(form) && (
              <span role="alert" className="mt-1 block text-xs text-red-600">
                {groupsError(form)}
              </span>
            )}
            {editingLink?.signin === 1 && (
              <span className="mt-1 block text-xs text-slate-500">
                Restricting this link takes it off the sign-in page.
              </span>
            )}
          </div>
        )}
      </fieldset>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      <div className="mt-4 flex gap-2">
        <button
          onClick={onSave}
          disabled={busy || !!groupsError(form)}
          className={buttonClass("primary")}
        >
          {busy ? "Saving…" : editingLink ? "Save changes" : "Add link"}
        </button>
        <button
          onClick={onCancel}
          disabled={busy}
          className={buttonClass("secondary")}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
